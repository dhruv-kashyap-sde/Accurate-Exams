"use server"

/**
 * Attempt Server Actions
 *
 * All mutations to the Attempt model go through here.
 * Rules:
 *  - Always validate auth first.
 *  - Always validate access before touching any attempt data.
 *  - Never trust data from the client — re-fetch from DB.
 *  - Never expose correct answers.
 *  - Redirect is handled here (server-side) — never client-side.
 */

import { authOptions } from "@/app/api/auth/[...nextauth]/route"
import { getTestById } from "@/lib/models/test"
import { getBatchById } from "@/lib/models/batch"
import { hasActiveBatchAccess } from "@/server/batches/access.service"
import {
  findActiveAttempt,
  createAttempt,
  getAttemptById,
  submitAttempt,
  updateAnswer,
  saveCurrentQuestionIndex,
  type UpdateAnswerPayload,
  getSubmittedAttemptsForTest,
  type SubmittedAttemptSummary,
} from "@/server/attempts/attempt.repository"
import { getServerSession } from "next-auth"
import { redirect } from "next/navigation"

// ─── Server-side rate limiter ─────────────────────────────────────────────────
// Protects saveAnswerAction from DB flooding even if the client-side 300ms
// debounce is bypassed (e.g., a scripted client sending raw POST requests).
//
// Implementation: an in-process Map keyed by attemptId storing the last
// accepted timestamp. Requests arriving within MIN_SAVE_INTERVAL_MS of the
// previous accepted request for the same attempt are rejected with a 429-style
// error. The Map is cleaned up lazily on each access to prevent memory leaks.
//
// NOTE: This is a single-instance guard (works in Node.js / Next.js local dev
// and single-replica deployments). For multi-replica production, replace with
// a Redis-backed rate limiter (e.g. Upstash ratelimit).
const MIN_SAVE_INTERVAL_MS = 150
const saveRateLimitMap = new Map<string, number>()

// ─── startTestAttempt ─────────────────────────────────────────────────────────

/**
 * Start (or resume) a test attempt for the currently authenticated user.
 *
 * Called from the dashboard when the user clicks "Start Test".
 * Handles the full lifecycle:
 *  1. Authenticate the user.
 *  2. Fetch & validate the test.
 *  3. Validate the batch is of type "test".
 *  4. Confirm the user has active batch access (paid & not expired).
 *  5. Reuse an existing in_progress attempt, or create a new one.
 *  6. Redirect to the attempt page.
 *
 * @param testId - The MongoDB ObjectId string of the test to attempt.
 */
export async function startTestAttempt(testId: string): Promise<never> {
  // ── 1. Auth ────────────────────────────────────────────────────────────────
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    redirect("/login")
  }

  // Admins should never be attempting tests
  if (session.user.role === "admin") {
    redirect("/admin")
  }

  const userId = session.user.id

  // ── 2. Fetch & validate the test ───────────────────────────────────────────
  const test = await getTestById(testId)

  if (!test) {
    // Test doesn't exist — redirect to dashboard rather than exposing 404 details
    redirect("/dashboard")
  }

  // ── 3. Validate the batch ──────────────────────────────────────────────────
  const batchId = test.batch.toString()
  const batch = await getBatchById(batchId)

  if (!batch || batch.contentType !== "test") {
    // Batch doesn't exist or isn't a test batch
    redirect("/dashboard")
  }

  // ── 4. Access check ────────────────────────────────────────────────────────
  const hasAccess = await hasActiveBatchAccess(userId, batchId)

  if (!hasAccess) {
    // No active purchase — send user to the purchase page for this batch
    const { getExamById } = await import("@/lib/models/exam")
    const exam = await getExamById(batch.exam.toString())

    if (!exam) {
      redirect("/dashboard")
    }

    redirect(`/exam/${exam.slug}/${batch.slug}`)
  }

  // ── 5. Find or create attempt ──────────────────────────────────────────────
  // Check for an existing active attempt first.
  // This handles: page refresh, multiple tabs, re-clicking "Start".
  const existingAttempt = await findActiveAttempt(userId, testId)

  if (!existingAttempt) {
    // No active attempt — create a new one.
    // expiresAt is set server-side using test.duration (in minutes).
    await createAttempt(userId, testId, test.duration)
  }
  // If existingAttempt is found, we reuse it — no new attempt is created.
  // The attempt page will pick it up via findActiveAttempt on load.

  // ── 6. Redirect to attempt page ────────────────────────────────────────────
  // Redirect is always server-side. The client never decides the destination.
  redirect(`/dashboard/test/${testId}/attempt`)
}

// ─── submitAttemptAction ──────────────────────────────────────────────────────

/**
 * Submit an attempt — called by manual Submit button or auto-submit on timer expiry.
 *
 * Full lifecycle:
 *  1. Auth + ownership check.
 *  2. Validate attempt is still "in_progress" (prevents double submission).
 *  3. Fetch test marks config (server-side — never from client).
 *  4. Fetch correct answers for all questions in the test.
 *  5. Calculate score: +marksPerQuestion for correct, -negativeMarkValue for wrong,
 *     0 for unanswered. Score is floored at 0 (cannot go negative).
 *  6. Persist the final score and transition status to "submitted".
 *  7. Redirect to dashboard (result page to be added later).
 *
 * Security:
 *  - Correct answers are NEVER sent to the client — fetched server-side only.
 *  - Client-supplied selectedOption values are validated as 0–3 before use.
 *
 * @param attemptId - The MongoDB ObjectId string of the attempt to submit.
 */
export async function submitAttemptAction(attemptId: string): Promise<never> {
  // ── 1. Auth ────────────────────────────────────────────────────────────────
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    redirect("/login")
  }

  const userId = session.user.id

  // ── 2. Fetch attempt & validate ownership + status ─────────────────────────
  const attempt = await getAttemptById(attemptId)

  if (!attempt) {
    redirect("/dashboard")
  }

  if (attempt.userId.toString() !== userId) {
    // Ownership mismatch — could be a user guessing another user's attemptId.
    // Log for security audit; never expose the reason to the caller.
    console.warn(
      `[SECURITY] submitAttemptAction: ownership mismatch — ` +
      `attemptId=${attemptId} belongs to userId=${attempt.userId.toString()} ` +
      `but caller is userId=${userId}`
    )
    redirect("/dashboard")
  }

  if (attempt.status !== "in_progress") {
    // Already submitted or expired — idempotent
    redirect("/dashboard")
  }

  // ── 3. Fetch test for marks config ────────────────────────────────────────
  // Re-fetch from DB — never trust values from the client.
  const test = await getTestById(attempt.testId.toString())

  if (!test) {
    // Test was deleted after attempt started — submit with score 0
    await submitAttempt(attemptId, 0)
    redirect("/dashboard")
  }

  const {
    marksPerQuestion,
    negativeMarking,
    negativeMarkValue,
  } = test

  // ── 4. Fetch correct answers (server-side only — never sent to client) ─────
  const { getQuestionsByTest } = await import("@/lib/models/question")
  const questions = await getQuestionsByTest(attempt.testId.toString())

  // Build a lookup map: questionId → correctOption index (0=A, 1=B, 2=C, 3=D)
  const correctOptionMap = new Map<string, number>()
  for (const q of questions) {
    const indexMap: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 }
    const correctIndex = indexMap[q.correctOption]
    if (correctIndex !== undefined) {
      correctOptionMap.set(q._id.toString(), correctIndex)
    }
  }

  // ── 5. Calculate score ─────────────────────────────────────────────────────
  let rawScore = 0

  for (const answer of attempt.answers) {
    const questionId = answer.questionId.toString()
    const correctIndex = correctOptionMap.get(questionId)

    // Skip if question no longer exists in DB (edge case: question deleted mid-attempt)
    if (correctIndex === undefined) continue

    const selected = answer.selectedOption

    if (selected === null) {
      // Unanswered — no marks, no penalty
      continue
    }

    // Validate selectedOption is in range 0–3 (defensive — never trust stored client data)
    if (selected < 0 || selected > 3) continue

    if (selected === correctIndex) {
      rawScore += marksPerQuestion
    } else if (negativeMarking) {
      rawScore -= negativeMarkValue
    }
  }

  // Score is floored at 0 — cannot go below zero
  const finalScore = Math.max(0, rawScore)

  // ── 6. Persist: transition to "submitted" with final score ─────────────────
  await submitAttempt(attemptId, finalScore)

  // ── 7. Redirect ────────────────────────────────────────────────────────────
  // TODO: redirect to a dedicated result page once it's built.
  redirect("/dashboard")
}

// ─── saveAnswerAction ─────────────────────────────────────────────────────────

/**
 * Persist a single question's answer state to the database.
 *
 * Called automatically from TestContext on:
 *  - Option selection / deselection
 *  - Mark for review toggle
 *  - Question navigation (to persist the "visited" flag)
 *
 * Security checks (all server-side, never trusted from client):
 *  1. User is authenticated.
 *  2. Attempt exists and belongs to this user.
 *  3. Attempt status is "in_progress".
 *  4. Attempt has not expired (expiresAt > now).
 *
 * Does NOT redirect — returns a typed result so the client can silently
 * handle failures without breaking the UI.
 *
 * @param attemptId  - MongoDB ObjectId string of the active attempt.
 * @param questionId - MongoDB ObjectId string of the question being answered.
 * @param payload    - The answer state to persist.
 */
export async function saveAnswerAction(
  attemptId: string,
  questionId: string,
  payload: UpdateAnswerPayload
): Promise<{ success: boolean; error?: string }> {
  // ── 1. Auth ────────────────────────────────────────────────────────────────
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return { success: false, error: "unauthenticated" }
  }

  const userId = session.user.id

  // ── 2. Fetch attempt & validate ownership ──────────────────────────────────
  const attempt = await getAttemptById(attemptId)

  if (!attempt) {
    return { success: false, error: "attempt_not_found" }
  }

  if (attempt.userId.toString() !== userId) {
    // Ownership mismatch — could indicate an attempt to modify another user's attempt.
    // Log for security audit; return generic error to the caller.
    console.warn(
      `[SECURITY] saveAnswerAction: ownership mismatch — ` +
      `attemptId=${attemptId} belongs to userId=${attempt.userId.toString()} ` +
      `but caller is userId=${userId}`
    )
    return { success: false, error: "forbidden" }
  }

  // ── 3. Status check — must be active ──────────────────────────────────────
  if (attempt.status !== "in_progress") {
    return { success: false, error: "attempt_not_active" }
  }

  // ── 4. Expiry check — backend clock is the source of truth ────────────────
  if (attempt.expiresAt < new Date()) {
    console.warn(
      `[SECURITY] saveAnswerAction: save attempted on expired attempt — ` +
      `attemptId=${attemptId} userId=${userId} ` +
      `expiresAt=${attempt.expiresAt.toISOString()} now=${new Date().toISOString()}`
    )
    return { success: false, error: "attempt_expired" }
  }

  // ── 5. Server-side rate limit — prevent DB flooding ───────────────────────
  // Rejects saves arriving faster than MIN_SAVE_INTERVAL_MS for the same attempt,
  // even if the client-side 300ms debounce has been bypassed.
  const now = Date.now()
  const lastSave = saveRateLimitMap.get(attemptId)

  if (lastSave !== undefined && now - lastSave < MIN_SAVE_INTERVAL_MS) {
    // Too fast — silently drop. The client debounce means this should almost
    // never fire for legitimate users; it only fires for scripted requests.
    return { success: false, error: "rate_limited" }
  }

  saveRateLimitMap.set(attemptId, now)

  // Lazy cleanup: remove entries older than 10 seconds to prevent unbounded growth.
  // This runs O(n) but only when the map is large (>500 entries) to avoid overhead.
  if (saveRateLimitMap.size > 500) {
    const cutoff = now - 10_000
    for (const [key, ts] of saveRateLimitMap) {
      if (ts < cutoff) saveRateLimitMap.delete(key)
    }
  }

  // ── 6. Atomic answer update ────────────────────────────────────────────────
  await updateAnswer(attemptId, questionId, payload)

  return { success: true }
}

// ─── getAttemptHistoryAction ──────────────────────────────────────────────────

/**
 * Return the submission history for the currently authenticated user on a
 * given test.
 *
 * Called by the "View Report" dialog on the batch tests page when first opened.
 * Returns a lightweight list (no answers array) sorted newest-first.
 *
 * Does NOT redirect — returns an empty array on auth failure so the dialog
 * degrades gracefully without crashing the UI.
 *
 * @param testId - MongoDB ObjectId string of the test.
 */
export async function getAttemptHistoryAction(
  testId: string
): Promise<SubmittedAttemptSummary[]> {
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return []
  }

  return getSubmittedAttemptsForTest(session.user.id, testId)
}

// ─── saveCurrentQuestionIndexAction ──────────────────────────────────────────

/**
 * Persist the student's current question index to the attempt document.
 *
 * Called on every question navigation (Next, Previous, grid click).
 * Enables resuming the test at the exact question the student was on
 * after a page refresh, browser crash, or device switch.
 *
 * Does NOT redirect — returns a typed result so the client can silently
 * ignore failures without breaking the UI.
 *
 * @param attemptId - MongoDB ObjectId string of the active attempt.
 * @param index     - 0-based index of the question now being displayed.
 */
export async function saveCurrentQuestionIndexAction(
  attemptId: string,
  index: number
): Promise<{ success: boolean; error?: string }> {
  // ── 1. Auth ────────────────────────────────────────────────────────────────
  const session = await getServerSession(authOptions)

  if (!session?.user?.id) {
    return { success: false, error: "unauthenticated" }
  }

  const userId = session.user.id

  // ── 2. Fetch attempt & validate ownership ──────────────────────────────────
  const attempt = await getAttemptById(attemptId)

  if (!attempt) {
    return { success: false, error: "attempt_not_found" }
  }

  if (attempt.userId.toString() !== userId) {
    return { success: false, error: "forbidden" }
  }

  // ── 3. Status + expiry check ───────────────────────────────────────────────
  if (attempt.status !== "in_progress") {
    return { success: false, error: "attempt_not_active" }
  }

  if (attempt.expiresAt < new Date()) {
    return { success: false, error: "attempt_expired" }
  }

  // ── 4. Validate index range ────────────────────────────────────────────────
  if (!Number.isInteger(index) || index < 0) {
    return { success: false, error: "invalid_index" }
  }

  // ── 5. Persist ────────────────────────────────────────────────────────────
  await saveCurrentQuestionIndex(attemptId, index)

  return { success: true }
}
