import { authOptions } from "@/app/api/auth/[...nextauth]/route"
import { getTestById } from "@/lib/models/test"
import { getQuestionsByTest } from "@/lib/models/question"
import { getSubmittedAttemptsForTest } from "@/server/attempts/attempt.repository"
import { getAttemptById } from "@/server/attempts/attempt.repository"
import { getServerSession } from "next-auth"
import { notFound, redirect } from "next/navigation"
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  MinusCircle,
  Clock,
  Trophy,
  Ban,
  FileText,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import Link from "next/link"
import QuestionReview from "./QuestionReview"

// ─── helpers ─────────────────────────────────────────────────────────────────

const CORRECT_OPTION_INDEX: Record<string, number> = { A: 0, B: 1, C: 2, D: 3 }

function formatSeconds(secs: number): string {
  const h = Math.floor(secs / 3600)
  const m = Math.floor((secs % 3600) / 60)
  const s = secs % 60
  if (h > 0) return `${h}h ${m}m ${s.toString().padStart(2, "0")}s`
  return `${m}m ${s.toString().padStart(2, "0")}s`
}

function computeGrade(pct: number): { grade: string; color: string } {
  if (pct >= 90) return { grade: "A", color: "text-emerald-600 dark:text-emerald-400" }
  if (pct >= 75) return { grade: "B", color: "text-blue-600 dark:text-blue-400" }
  if (pct >= 60) return { grade: "C", color: "text-indigo-600 dark:text-indigo-400" }
  if (pct >= 45) return { grade: "D", color: "text-yellow-600 dark:text-yellow-400" }
  if (pct >= 30) return { grade: "E", color: "text-orange-600 dark:text-orange-400" }
  return { grade: "F", color: "text-red-600 dark:text-red-400" }
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function ResultPage({
  params,
  searchParams,
}: {
  params: Promise<{ testId: string }>
  searchParams: Promise<{ attemptId?: string }>
}) {
  const { testId } = await params
  const { attemptId } = await searchParams

  const session = await getServerSession(authOptions)
  if (!session?.user?.id) redirect("/login")
  if (session.user.role === "admin") redirect("/admin")

  const userId = session.user.id

  // ── Fetch test ────────────────────────────────────────────────────────────
  const test = await getTestById(testId)
  if (!test) notFound()

  // ── Resolve which attempt to show ─────────────────────────────────────────
  // If ?attemptId=… is in the URL use that; otherwise fall back to latest submitted.
  let attempt = null

  if (attemptId) {
    attempt = await getAttemptById(attemptId)
    // Security: only show if it belongs to the current user
    if (!attempt || attempt.userId.toString() !== userId) {
      attempt = null
    }
  }

  if (!attempt) {
    // Fall back: get the most recent submitted/expired attempt for this test
    const history = await getSubmittedAttemptsForTest(userId, testId)
    const latest = history[0] // sorted newest-first
    if (!latest) notFound()
    attempt = await getAttemptById(latest.attemptId)
  }

  if (!attempt) notFound()

  // ── Fetch questions WITH correct answers (server-side only) ───────────────
  const questions = await getQuestionsByTest(testId)

  // ── Build answer lookup map: questionId → selectedOption index ────────────
  const answerMap = new Map<string, number | null>()
  for (const a of attempt.answers) {
    answerMap.set(a.questionId.toString(), a.selectedOption)
  }

  // ── Compute stats ─────────────────────────────────────────────────────────
  let correct = 0
  let incorrect = 0
  let unattempted = 0
  let rawScore = 0

  const questionResults = questions.map((q, i) => {
    const qid = q._id.toString()
    const selectedIndex = answerMap.has(qid) ? answerMap.get(qid)! : null
    const correctIndex = CORRECT_OPTION_INDEX[q.correctOption]
    const options = [q.optionA, q.optionB, q.optionC, q.optionD]

    let outcome: "correct" | "incorrect" | "unattempted"
    if (selectedIndex === null || selectedIndex === undefined) {
      outcome = "unattempted"
      unattempted++
    } else if (selectedIndex === correctIndex) {
      outcome = "correct"
      correct++
      rawScore += test.marksPerQuestion
    } else {
      outcome = "incorrect"
      incorrect++
      if (test.negativeMarking) rawScore -= test.negativeMarkValue
    }

    return {
      index: i + 1,
      question: q.question,
      imageURL: q.imageURL,
      options,
      correctIndex,
      selectedIndex: selectedIndex ?? null,
      outcome,
    }
  })

  const finalScore = Math.max(0, attempt.score ?? rawScore)
  const maxScore = test.questionCount * test.marksPerQuestion
  const percentage = maxScore > 0 ? Math.round((finalScore / maxScore) * 100) : 0
  const { grade, color: gradeColor } = computeGrade(percentage)

  const timeTakenSeconds =
    attempt.submittedAt && attempt.startedAt
      ? Math.round(
        (new Date(attempt.submittedAt).getTime() -
          new Date(attempt.startedAt).getTime()) /
        1000
      )
      : test.duration * 60

  const submittedAt = attempt.submittedAt ?? attempt.startedAt
  const submittedDateStr = new Date(submittedAt).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div className="max-w-8xl mx-auto space-y-8 pb-16">

      {/* ── Back header ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 pt-2">
        <Link href="/dashboard">
          <Button variant="ghost" size="icon" className="shrink-0">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <div className="min-w-0">
          <h1 className="text-xl font-bold leading-tight truncate">{test.title}</h1>
          <p className="text-sm text-muted-foreground">{submittedDateStr}</p>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 1 — Score summary
      ══════════════════════════════════════════════════════════════════ */}

      {/* ── Bento score summary ─────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr] gap-3">

        {/* ── Card 1: Score Hero ─────────────────────────────────────────── */}
        <Card className="overflow-hidden border border-border shadow-sm row-span-2">
          <CardContent className="flex flex-col justify-between h-full pt-6 pb-6 px-6 gap-4">
            {/* Header label */}
            <p className="text-[11px] font-bold tracking-widest uppercase text-muted-foreground">
              Total Score Evaluation
            </p>

            {/* Score + Donut ring */}
            {(() => {
              const total = test.questionCount
              const r = 50
              const cx = 70
              const cy = 70
              const circ = 2 * Math.PI * r
              const correctPct = total > 0 ? correct / total : 0
              const incorrectPct = total > 0 ? incorrect / total : 0
              const unattemptedPct = total > 0 ? unattempted / total : 0
              // gaps between segments (in svg units)
              const gap = total > 0 ? Math.min(3, (circ * 0.015)) : 0
              const correctLen = circ * correctPct - (correct > 0 ? gap : 0)
              const incorrectLen = circ * incorrectPct - (incorrect > 0 ? gap : 0)
              const unattemptedLen = circ * unattemptedPct - (unattempted > 0 ? gap : 0)
              // start offsets: ring starts at top (offset = circ/4 to rotate -90deg)
              const startCorrect = circ / 4
              const startIncorrect = startCorrect - correctLen - gap
              const startUnattempted = startIncorrect - incorrectLen - gap
              return (
                <div className="grid grid-cols-2 items-center gap-4 mt-1 place-items-center">
                  {/* Left: score numbers */}
                  <div className="flex items-end gap-3 min-w-0">
                    <span className="text-7xl font-black tracking-tight tabular-nums leading-none">
                      {finalScore}
                    </span>
                    <span className="text-3xl font-semibold text-muted-foreground mb-1">/ {maxScore}</span>
                    <span className={`text-4xl font-black ml-2 mb-1 ${gradeColor}`}>{grade}</span>
                  </div>

                  {/* Right: donut ring */}
                  <div className="shrink-0">
                    <svg width="150" height="150" viewBox="0 0 150 150">
                      {/* Track */}
                      <circle cx={cx} cy={cy} r={r} fill="none" stroke="currentColor" strokeWidth="9" className="text-muted/20" />
                      {/* Correct — green */}
                      {correct > 0 && (
                        <circle
                          cx={cx} cy={cy} r={r} fill="none"
                          stroke="oklch(0.723 0.191 149.579)"
                          strokeWidth="9"
                          strokeDasharray={`${Math.max(0, correctLen)} ${circ - Math.max(0, correctLen)}`}
                          strokeDashoffset={startCorrect}
                          strokeLinecap="round"
                        />
                      )}
                      {/* Incorrect — red */}
                      {incorrect > 0 && (
                        <circle
                          cx={cx} cy={cy} r={r} fill="none"
                          stroke="oklch(0.637 0.237 25.331)"
                          strokeWidth="9"
                          strokeDasharray={`${Math.max(0, incorrectLen)} ${circ - Math.max(0, incorrectLen)}`}
                          strokeDashoffset={startIncorrect}
                          strokeLinecap="round"
                        />
                      )}
                      {/* Unattempted — muted */}
                      {unattempted > 0 && (
                        <circle
                          cx={cx} cy={cy} r={r} fill="none"
                          stroke="currentColor"
                          strokeWidth="9"
                          strokeDasharray={`${Math.max(0, unattemptedLen)} ${circ - Math.max(0, unattemptedLen)}`}
                          strokeDashoffset={startUnattempted}
                          strokeLinecap="round"
                          className="text-muted-foreground/40"
                        />
                      )}
                      {/* Center label */}
                      <text x={cx} y={cy - 6} textAnchor="middle" dominantBaseline="middle" fontSize="15" fontWeight="800" fill="currentColor" className="font-black">{percentage}%</text>
                      <text x={cx} y={cy + 12} textAnchor="middle" dominantBaseline="middle" fontSize="9" fill="currentColor" opacity="0.5">Score</text>
                    </svg>
                  </div>
                </div>
              )
            })()}

            {/* Accuracy + Percentile row */}
            <div className="flex items-center gap-3 mt-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary text-xs font-semibold px-3 py-1">
                {percentage}% Accuracy
              </span>
            </div>

            {/* Scoring rubric grid */}
            <div className="mt-auto pt-3 border-t border-border">
              <div className="grid grid-cols-3 divide-x divide-border">
                {/* Marks per correct answer */}
                <div className="flex items-center gap-2 px-2 first:pl-0">
                  <Trophy className="h-7 w-7 text-muted-foreground" />
                  <div className="flex flex-col gap-1">
                    <span className="text-xl font-bold tabular-nums leading-none">
                      +{test.marksPerQuestion}
                    </span>
                    <span className="text-[10px] text-muted-foreground text-center leading-tight">
                      Marks per correct answer
                    </span>
                  </div>
                </div>

                {/* Negative marking */}
                <div className="flex items-center gap-2 px-2">
                  <Ban className="h-7 w-7 text-muted-foreground" />
                  <div className="flex flex-col gap-1">
                    <span className="text-xl font-bold tabular-nums leading-none">
                      {test.negativeMarking ? `−${test.negativeMarkValue}` : "0"}
                    </span>
                    <span className="text-[10px] text-muted-foreground text-center leading-tight">
                      Negative marking
                    </span>
                  </div>
                </div>

                {/* Total questions */}
                <div className="flex items-center gap-2 px-2 last:pr-0">
                  <FileText className="h-7 w-7 text-muted-foreground" />
                  <div className="flex flex-col gap-1">
                    <span className="text-xl font-bold tabular-nums leading-none">
                      {test.questionCount}
                    </span>
                    <span className="text-[10px] text-muted-foreground text-center leading-tight">
                      Total questions
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── Right 2×2 grid ───────────────────────────────────────────── */}
        <div className="grid grid-cols-2 gap-3">

          {/* Card 2: Time Taken */}
          <StatCard2
            icon={<Clock className="h-4 w-4" />}
            iconBg="bg-blue-500/10 text-blue-500"
            label="TIME TAKEN"
            value={formatSeconds(timeTakenSeconds)}
            meta={`Total Allocated: ${test.duration}m 00s`}
            highlight={`${Math.round(((test.duration * 60 - timeTakenSeconds) / (test.duration * 60)) * 100)}% unused`}
            highlightClass="text-primary"
            progress={Math.min(100, Math.round((timeTakenSeconds / (test.duration * 60)) * 100))}
            progressClass="bg-primary"
          />

          {/* Card 3: Correct Answers */}
          <StatCard2
            icon={<CheckCircle2 className="h-4 w-4" />}
            iconBg="bg-emerald-500/10 text-emerald-500"
            label="CORRECT ANSWERS"
            value={`${correct}`}
            questionCount={test.questionCount}
            meta={`+${correct * test.marksPerQuestion} Net Marks`}
            highlight={`${Math.round((correct / test.questionCount) * 100)}% of total`}
            highlightClass="text-muted-foreground"
            metaClass="text-emerald-500"
            progress={Math.round((correct / test.questionCount) * 100)}
            progressClass="bg-emerald-500"
          />

          {/* Card 4: Incorrect Answers */}
          <StatCard2
            icon={<XCircle className="h-4 w-4" />}
            iconBg="bg-destructive/10 text-destructive"
            label="INCORRECT ANSWERS"
            value={`${incorrect}`}
            questionCount={test.questionCount}
            meta={`${Math.round((incorrect / test.questionCount) * 100)}% error rate`}
            highlight={test.negativeMarking ? "Penalty applies" : "No mark penalty"}
            highlightClass="text-muted-foreground"
            metaClass="text-destructive"
            progress={Math.round((incorrect / test.questionCount) * 100)}
            progressClass="bg-destructive"
          />

          {/* Card 5: Unattempted */}
          <StatCard2
            icon={<MinusCircle className="h-4 w-4" />}
            iconBg="bg-muted text-muted-foreground"
            label="UNATTEMPTED"
            value={`${unattempted}`}
            questionCount={test.questionCount}
            meta={`${Math.round((unattempted / test.questionCount) * 100)}% skipped`}
            highlight="Left blank"
            highlightClass="text-muted-foreground"
            progress={Math.round((unattempted / test.questionCount) * 100)}
            progressClass="bg-muted-foreground"
          />
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════════════════
          SECTION 2 — Question review
      ══════════════════════════════════════════════════════════════════ */}

      <QuestionReview
        questions={questionResults}
        correct={correct}
        incorrect={incorrect}
        unattempted={unattempted}
      />
    </div>
  )
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function StatCard2({
  icon,
  iconBg,
  label,
  value,
  questionCount,
  meta,
  metaClass,
  highlight,
  highlightClass,
  progress,
  progressClass,
}: {
  icon: React.ReactNode
  iconBg: string
  label: string
  value: string
  questionCount?: number
  meta?: string
  metaClass?: string
  highlight?: string
  highlightClass?: string
  progress?: number
  progressClass?: string
}) {
  return (
    <Card className="shadow-sm overflow-hidden">
      <CardContent className="flex flex-col justify-between h-full pt-4 pb-4 px-4 gap-2">
        {/* Header: label + icon */}
        <div className="flex items-start justify-between">
          <p className="text-[10px] font-bold tracking-widest uppercase text-muted-foreground leading-tight">
            {label}
          </p>
          <span className={`flex items-center justify-center w-7 h-7 rounded-full shrink-0 ${iconBg}`}>
            {icon}
          </span>
        </div>

        {/* Main value */}
        <div className="flex gap-2 items-end">
          <div className="text-2xl font-black tabular-nums tracking-tight leading-none mt-1">
            {value}
          </div>
          <div className="text-muted-foreground font-semibold tabular-nums tracking-tight leading-none mt-1">
            {questionCount ? `of ${questionCount}` : ""}
          </div>
        </div>
        {/* Meta row */}
        {(meta || highlight) && (
          <div className="flex items-center justify-between mt-0.5">
            {meta && <span className={`text-[11px] font-semibold ${metaClass ?? "text-muted-foreground"}`}>{meta}</span>}
            {highlight && <span className={`text-[11px] ${highlightClass ?? "text-muted-foreground"}`}>{highlight}</span>}
          </div>
        )}

        {/* Progress bar */}
        {progress !== undefined && (
          <div className="w-full h-1 rounded-full bg-muted mt-1 overflow-hidden">
            <div
              className={`h-full rounded-full ${progressClass ?? "bg-primary"}`}
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>
        )}
      </CardContent>
    </Card>
  )
}
