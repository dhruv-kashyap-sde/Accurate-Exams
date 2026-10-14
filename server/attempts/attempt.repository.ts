/**
 * Attempt Repository
 *
 * All database operations for the Attempt model.
 * Rules (strict — do NOT violate):
 *  - No auth logic here. Auth is the caller's responsibility (server actions).
 *  - No UI logic. No redirects. No revalidation.
 *  - No correct-answer data. Score calculation belongs in the action layer.
 *  - All queries go through this file — nothing else touches the Attempt model directly.
 */

import dbConnect from "@/lib/mongoose"
import { Attempt, IAttemptDocument } from "@/models/Attempt.model"
import { Types } from "mongoose"

// ─── Types (exported) ─────────────────────────────────────────────────────────

export type TestAttemptStatus = "new" | "in_progress" | "completed"

export interface TestAttemptStat {
  testId: string
  count: number
  status: TestAttemptStatus
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface UpdateAnswerPayload {
  selectedOption: number | null
  markedForReview: boolean
  visited: boolean
}

// ─── Read Operations ──────────────────────────────────────────────────────────

/**
 * Find the current active (in_progress + not yet expired) attempt
 * for a given user + test combination.
 *
 * Returns null if no such attempt exists.
 * Use this before createAttempt to enforce the one-active-attempt rule.
 */
export async function findActiveAttempt(
  userId: string,
  testId: string
): Promise<IAttemptDocument | null> {
  await dbConnect()
  const AttemptModel = Attempt()

  return AttemptModel.findOne({
    userId: new Types.ObjectId(userId),
    testId: new Types.ObjectId(testId),
    status: "in_progress",
    expiresAt: { $gt: new Date() }, // not yet expired on the clock
  })
}

/**
 * Fetch a single attempt by its ID.
 * Returns null if not found.
 */
export async function getAttemptById(
  attemptId: string
): Promise<IAttemptDocument | null> {
  await dbConnect()
  const AttemptModel = Attempt()

  return AttemptModel.findById(new Types.ObjectId(attemptId))
}

/**
 * Fetch attempt stats (count + status) for a list of tests for a given user.
 *
 * Returns one entry per testId that has at least one attempt.
 * Status priority: in_progress > submitted|expired (both map to "completed") > "new"
 */
export async function getAttemptStatsForTests(
  userId: string,
  testIds: string[]
): Promise<TestAttemptStat[]> {
  await dbConnect()
  const AttemptModel = Attempt()

  const userObjId = new Types.ObjectId(userId)
  const testObjIds = testIds.map((id) => new Types.ObjectId(id))

  // Fetch all attempts for this user across the given tests
  const attempts = await AttemptModel.find(
    { userId: userObjId, testId: { $in: testObjIds } },
    { testId: 1, status: 1, _id: 0 }
  ).lean()

  // Group by testId
  const map = new Map<string, { count: number; hasInProgress: boolean; hasCompleted: boolean }>()

  for (const a of attempts) {
    const tid = a.testId.toString()
    const entry = map.get(tid) ?? { count: 0, hasInProgress: false, hasCompleted: false }
    entry.count += 1
    if (a.status === "in_progress") entry.hasInProgress = true
    else entry.hasCompleted = true
    map.set(tid, entry)
  }

  return testIds.map((id) => {
    const entry = map.get(id)
    if (!entry) return { testId: id, count: 0, status: "new" as TestAttemptStatus }
    const status: TestAttemptStatus = entry.hasInProgress
      ? "in_progress"
      : "completed"
    return { testId: id, count: entry.count, status }
  })
}

// ─── Write Operations ─────────────────────────────────────────────────────────

/**
 * Create a brand-new attempt for a user + test.
 *
 * @param userId   - The user starting the attempt.
 * @param testId   - The test being attempted.
 * @param durationMinutes - Duration of the test (from test.duration).
 *
 * startedAt  = now
 * expiresAt  = now + durationMinutes  (server-set, never trusted from client)
 * status     = "in_progress"
 * answers    = [] (populated lazily as the user visits questions)
 */
export async function createAttempt(
  userId: string,
  testId: string,
  durationMinutes: number
): Promise<IAttemptDocument> {
  await dbConnect()
  const AttemptModel = Attempt()

  const now = new Date()
  const expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000)

  const attempt = new AttemptModel({
    userId: new Types.ObjectId(userId),
    testId: new Types.ObjectId(testId),
    startedAt: now,
    expiresAt,
    status: "in_progress",
    answers: [],
  })

  return attempt.save()
}

/**
 * Atomically upsert a single answer entry for a question inside an attempt.
 *
 * Uses MongoDB positional operator to update an existing entry if the
 * questionId already exists in the answers array, or $push to add a new one.
 *
 * This is safe to call on every option change — it never overwrites other answers.
 *
 * Returns the updated attempt, or null if the attemptId is invalid.
 */
export async function updateAnswer(
  attemptId: string,
  questionId: string,
  data: UpdateAnswerPayload
): Promise<IAttemptDocument | null> {
  await dbConnect()
  const AttemptModel = Attempt()

  const attemptObjId = new Types.ObjectId(attemptId)
  const questionObjId = new Types.ObjectId(questionId)

  // Try to update existing answer entry for this question (positional match)
  const updated = await AttemptModel.findOneAndUpdate(
    {
      _id: attemptObjId,
      "answers.questionId": questionObjId,
    },
    {
      $set: {
        "answers.$.selectedOption": data.selectedOption,
        "answers.$.markedForReview": data.markedForReview,
        "answers.$.visited": data.visited,
      },
    },
    { new: true }
  )

  if (updated) {
    return updated
  }

  // No existing entry — push a new answer entry for this question
  return AttemptModel.findOneAndUpdate(
    { _id: attemptObjId },
    {
      $push: {
        answers: {
          questionId: questionObjId,
          selectedOption: data.selectedOption,
          markedForReview: data.markedForReview,
          visited: data.visited,
        },
      },
    },
    { new: true }
  )
}

/**
 * Persist the student's current question index to the database.
 *
 * Called on every question navigation so that on resume (page refresh,
 * crash, device switch) the student is returned to the exact question
 * they were on.
 *
 * Returns the updated attempt, or null if the attemptId is invalid.
 */
export async function saveCurrentQuestionIndex(
  attemptId: string,
  index: number
): Promise<IAttemptDocument | null> {
  await dbConnect()
  const AttemptModel = Attempt()

  return AttemptModel.findOneAndUpdate(
    {
      _id: new Types.ObjectId(attemptId),
      status: "in_progress",
    },
    { $set: { currentQuestionIndex: index } },
    { new: true }
  )
}


/**
 * Mark an attempt as submitted and record its final score + timestamp.
 *
 * Should only be called AFTER score has been calculated in the action layer.
 * Validates that the attempt is currently "in_progress" to prevent double submission.
 *
 * Returns the updated attempt, or null if not found / already submitted.
 */
export async function submitAttempt(
  attemptId: string,
  score: number
): Promise<IAttemptDocument | null> {
  await dbConnect()
  const AttemptModel = Attempt()

  return AttemptModel.findOneAndUpdate(
    {
      _id: new Types.ObjectId(attemptId),
      status: "in_progress", // guard: only transition from in_progress
    },
    {
      $set: {
        status: "submitted",
        score,
        submittedAt: new Date(),
      },
    },
    { new: true }
  )
}

/**
 * Mark an attempt as expired.
 *
 * Called when the server detects the clock has passed expiresAt
 * but the user hasn't submitted yet (e.g., page load after timer ran out).
 *
 * Returns the updated attempt, or null if not found / already in a terminal state.
 */
export async function expireAttempt(
  attemptId: string
): Promise<IAttemptDocument | null> {
  await dbConnect()
  const AttemptModel = Attempt()

  return AttemptModel.findOneAndUpdate(
    {
      _id: new Types.ObjectId(attemptId),
      status: "in_progress", // guard: only transition from in_progress
    },
    {
      $set: { status: "expired" },
    },
    { new: true }
  )
}

// ─── Result / History queries ──────────────────────────────────────────────────

export interface SubmittedAttemptSummary {
  attemptId: string
  /** 1-based attempt number (1 = first attempt, 2 = second, etc.) */
  attemptNumber: number
  /** ISO string of when the attempt was submitted / expired */
  submittedAt: string
  /** ISO string of when the attempt started */
  startedAt: string
  /** Final status — "submitted" or "expired" */
  status: "submitted" | "expired"
  /** Score (null if the attempt expired without a score being recorded) */
  score: number | null
}

/**
 * Fetch the full submission history for a user + test.
 *
 * Returns attempts with status "submitted" or "expired", sorted by
 * submittedAt descending (most recent first).
 *
 * Used to populate the "View Report" popup on the BatchTestsClient.
 */
export async function getSubmittedAttemptsForTest(
  userId: string,
  testId: string
): Promise<SubmittedAttemptSummary[]> {
  await dbConnect()
  const AttemptModel = Attempt()

  const attempts = await AttemptModel.find(
    {
      userId: new Types.ObjectId(userId),
      testId: new Types.ObjectId(testId),
      status: { $in: ["submitted", "expired"] },
    },
    // Projection — only what the popup needs; excludes the heavy answers array
    { _id: 1, startedAt: 1, submittedAt: 1, status: 1, score: 1 }
  )
    .sort({ submittedAt: -1 })
    .lean()

  // Assign attempt numbers: the oldest attempt = 1, newest = N
  const total = attempts.length
  return attempts.map((a, idx) => ({
    attemptId: a._id.toString(),
    attemptNumber: total - idx, // newest is last attempt number
    submittedAt: (a.submittedAt ?? a.startedAt).toISOString(),
    startedAt: a.startedAt.toISOString(),
    status: a.status as "submitted" | "expired",
    score: a.score ?? null,
  }))
}
