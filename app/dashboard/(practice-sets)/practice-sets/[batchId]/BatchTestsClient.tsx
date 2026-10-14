"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import type {
  TestAttemptStat,
  TestAttemptStatus,
  SubmittedAttemptSummary,
} from "@/server/attempts/attempt.repository"
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  Minus,
  RotateCcw,
  Star,
  XCircle,
} from "lucide-react"
import Link from "next/link"
import JEEInstructions from "@/components/instructions/JeeInstructions"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { useState, useTransition } from "react"
import { getAttemptHistoryAction } from "@/server/attempts/attempt.actions"

interface TestItem {
  id: string
  title: string
  slug: string
  duration: number
  questionCount: number
  marksPerQuestion: number
  negativeMarking: boolean
  negativeMarkValue: number
  totalMarks: number
}

interface BatchInfo {
  id: string
  title: string
  slug: string
  contentType: string
  totalCount: number
  examTitle: string
  examSlug: string
}

interface BatchTestsClientProps {
  batch: BatchInfo
  tests: TestItem[]
  attemptStats: TestAttemptStat[]
}

export default function BatchTestsClient({
  batch,
  tests,
  attemptStats,
}: BatchTestsClientProps) {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start gap-3">
        <Link href="/dashboard">
          <Button variant="ghost" size="icon" className="mt-0.5 shrink-0">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold">{batch.title}</h1>
          <p className="text-sm text-muted-foreground">{batch.examTitle}</p>
        </div>
      </div>

      {/* Summary */}
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <Badge variant="outline">{tests.length} Tests</Badge>
      </div>

      {/* Tests Grid */}
      {tests.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {tests.map((test) => {
            const stat = attemptStats.find((s) => s.testId === test.id)
            return (
              <TestCard
                key={test.id}
                test={test}
                attemptStat={stat ?? { testId: test.id, count: 0, status: "new" }}
              />
            )
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <HelpCircle className="h-12 w-12 text-muted-foreground mb-3" />
            <h3 className="text-lg font-semibold mb-1">No Tests Available</h3>
            <p className="text-sm text-muted-foreground text-center max-w-sm">
              Tests for this batch haven&apos;t been added yet. Check back
              later — new tests appear automatically.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ─── Status badge helpers ──────────────────────────────────────────────────────

const statusConfig: Record<
  TestAttemptStatus,
  { label: string; className: string }
> = {
  new: {
    label: "New",
    className:
      "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/40 dark:text-blue-300 dark:border-blue-700",
  },
  in_progress: {
    label: "In Progress",
    className:
      "bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900/40 dark:text-orange-300 dark:border-orange-700",
  },
  completed: {
    label: "Completed",
    className:
      "bg-green-100 text-green-700 border-green-200 dark:bg-green-900/40 dark:text-green-300 dark:border-green-700",
  },
}

// ─── Attempt History Dialog ────────────────────────────────────────────────────

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}m ${s.toString().padStart(2, "0")}s`
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  })
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
}

function AttemptsHistoryDialog({
  test,
  hasAttempts,
}: {
  test: TestItem
  hasAttempts: boolean
}) {
  const [open, setOpen] = useState(false)
  const [attempts, setAttempts] = useState<SubmittedAttemptSummary[]>([])
  const [isPending, startTransition] = useTransition()
  const [fetched, setFetched] = useState(false)

  const handleOpen = (isOpen: boolean) => {
    setOpen(isOpen)
    // Fetch on first open only
    if (isOpen && !fetched) {
      startTransition(async () => {
        const result = await getAttemptHistoryAction(test.id)
        setAttempts(result)
        setFetched(true)
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpen} >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={!hasAttempts}
          title={!hasAttempts ? "No completed attempts yet" : undefined}
        >
          View Report
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold leading-tight pr-6">
            {test.title}
          </DialogTitle>
          <DialogDescription>
            Your attempt history — click <strong>View Result</strong> to see
            the full report.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 space-y-3">
          {isPending ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-sm">Loading attempts…</span>
            </div>
          ) : attempts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-muted-foreground gap-2">
              <HelpCircle className="h-8 w-8" />
              <p className="text-sm">No completed attempts found.</p>
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-lg border overflow-hidden">
              {attempts.map((attempt) => (
                <li
                  key={attempt.attemptId}
                  className="flex items-center justify-between gap-3 px-4 py-3 bg-card hover:bg-muted/40 transition-colors"
                >
                  {/* Left: attempt meta */}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">
                        Attempt #{attempt.attemptNumber}
                      </span>
                      {attempt.status === "expired" ? (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 border-orange-300 text-orange-600 dark:text-orange-400"
                        >
                          Expired
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 border-green-300 text-green-600 dark:text-green-400"
                        >
                          Submitted
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDate(attempt.submittedAt)}{" "}
                        {formatTime(attempt.submittedAt)}
                      </span>
                      {attempt.score !== null && (
                        <span className="flex items-center gap-1 font-medium text-foreground">
                          <Star className="h-3 w-3" />
                          {attempt.score} / {test.totalMarks}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right: View Result redirect */}
                  <Link
                    href={`/dashboard/result/${test.id}`}
                    className="shrink-0"
                  >
                    <Button size="sm" variant="default" className="gap-1.5">
                      View Result
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── TestCard ──────────────────────────────────────────────────────────────────

function TestCard({
  test,
  attemptStat,
}: {
  test: TestItem
  attemptStat: TestAttemptStat
}) {
  const { label, className } = statusConfig[attemptStat.status]
  const hasAttempts = attemptStat.count > 0 && attemptStat.status === "completed"

  return (
    <>
      <Card className="transition-shadow hover:shadow-md flex flex-col">
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between gap-2">
            <CardTitle className="text-base font-semibold leading-tight flex-1">
              {test.title}
            </CardTitle>
            <Badge
              variant="outline"
              className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${className}`}
            >
              {label}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="flex-1 flex flex-col justify-between gap-4">
          {/* Details */}
          <div className="grid grid-cols-2 gap-y-2 text-sm">
            <div className="flex items-center gap-1.5 text-muted-foreground">
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Questions</span>
            </div>
            <span className="text-right font-medium">{test.questionCount}</span>

            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              <span>Duration</span>
            </div>
            <span className="text-right font-medium">{test.duration} min</span>

            <div className="flex items-center gap-1.5 text-muted-foreground">
              <Star className="h-3.5 w-3.5" />
              <span>Total Marks</span>
            </div>
            <span className="text-right font-medium">{test.totalMarks}</span>

            <div className="flex items-center gap-1.5 text-muted-foreground">
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Attempts</span>
            </div>
            <span className="text-right font-medium">
              {attemptStat.count === 0 ? (
                <span className="text-muted-foreground font-normal italic">Never Started</span>
              ) : (
                attemptStat.count
              )}
            </span>

            {test.negativeMarking && (
              <>
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Minus className="h-3.5 w-3.5" />
                  <span>Negative</span>
                </div>
                <span className="text-right font-medium text-destructive">
                  -{test.negativeMarkValue}
                </span>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <JEEInstructions test={test} />
            <AttemptsHistoryDialog test={test} hasAttempts={hasAttempts} />
          </div>
        </CardContent>
      </Card>
    </>
  )
}
