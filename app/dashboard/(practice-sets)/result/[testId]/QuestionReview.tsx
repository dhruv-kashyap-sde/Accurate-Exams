"use client"

import { useState } from "react"
import { BookOpen, CheckCircle2, Circle, XCircle } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import SmartText from "@/app/admin/exam/[examId]/[batchId]/[testId]/SmartText"

// ─── Types ────────────────────────────────────────────────────────────────────

type QuestionResult = {
  index: number
  question: string
  imageURL: string | null
  options: string[]
  correctIndex: number
  selectedIndex: number | null
  outcome: "correct" | "incorrect" | "unattempted"
}

type Filter = "all" | "correct" | "incorrect" | "unattempted"

const OPTION_LABELS = ["A", "B", "C", "D"] as const

// ─── Component ────────────────────────────────────────────────────────────────

export default function QuestionReview({
  questions,
  correct,
  incorrect,
  unattempted,
}: {
  questions: QuestionResult[]
  correct: number
  incorrect: number
  unattempted: number
}) {
  const [activeFilter, setActiveFilter] = useState<Filter>("all")
  const [selectedIndex, setSelectedIndex] = useState(0)

  const filtered =
    activeFilter === "all"
      ? questions
      : questions.filter((q) => q.outcome === activeFilter)

  const activeQ = questions[selectedIndex]

  // ── Styles ──────────────────────────────────────────────────────────────

  const matrixCellClass: Record<QuestionResult["outcome"], string> = {
    correct: "border-emerald-500 text-emerald-400 bg-emerald-500/10",
    incorrect: "border-destructive text-destructive bg-destructive/10",
    unattempted: "border-border text-muted-foreground bg-muted/50",
  }

  const outcomeBadge: Record<
    QuestionResult["outcome"],
    { label: string; cls: string }
  > = {
    correct: {
      label: "Correct",
      cls: "bg-emerald-500/15 text-emerald-400 border border-emerald-500/40",
    },
    incorrect: {
      label: "Incorrect",
      cls: "bg-destructive/15 text-destructive border border-destructive/40",
    },
    unattempted: {
      label: "Skipped",
      cls: "bg-muted text-muted-foreground border border-border",
    },
  }

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: questions.length },
    { key: "incorrect", label: "Wrong", count: incorrect },
    { key: "correct", label: "Right", count: correct },
    { key: "unattempted", label: "Skip", count: unattempted },
  ]

  return (
    <div className="space-y-3">
      {/* Section header */}
      <div className="flex flex-wrap items-center gap-2">
        <BookOpen className="h-5 w-5 text-muted-foreground" />
        <h2 className="text-lg font-semibold">Detailed Question Review</h2>
        <div className="ml-auto hidden sm:flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            Correct Option
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-destructive inline-block" />
            Your Incorrect Choice
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-muted-foreground inline-block" />
            Skipped
          </span>
        </div>
      </div>

      {/* Split layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[272px_1fr] gap-3 items-start">

        {/* ── LEFT: Question Matrix ─────────────────────────────────────── */}
        <Card className="shadow-sm lg:sticky lg:top-4">
          <CardContent className="pt-4 pb-4 px-4 space-y-3">
            <p className="text-[10px] font-bold tracking-widest uppercase text-muted-foreground">
              Question Matrix ({questions.length})
            </p>

            {/* Filter tabs */}
            <div className="flex flex-wrap gap-1.5">
              {filters.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setActiveFilter(f.key)}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full transition-colors ${
                    activeFilter === f.key
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:bg-accent"
                  }`}
                >
                  {f.label} ({f.count})
                </button>
              ))}
            </div>

            {/* Number grid — 6 columns */}
            <div className="grid grid-cols-6 gap-1.5">
              {filtered.map((q) => (
                <button
                  key={q.index}
                  onClick={() => setSelectedIndex(q.index - 1)}
                  className={`aspect-square flex items-center justify-center text-[11px] font-bold rounded-md border transition-all ${matrixCellClass[q.outcome]} ${
                    selectedIndex === q.index - 1
                      ? "ring-2 ring-primary ring-offset-1 ring-offset-background scale-110"
                      : "hover:scale-105"
                  }`}
                >
                  {q.index}
                </button>
              ))}
            </div>

            {/* Legend */}
            <div className="space-y-1.5 pt-2 border-t border-border">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                  Correct
                </span>
                <span className="font-bold text-emerald-400">{correct}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <span className="w-2 h-2 rounded-full bg-destructive inline-block" />
                  Incorrect
                </span>
                <span className="font-bold text-destructive">{incorrect}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <span className="w-2 h-2 rounded-full bg-muted-foreground inline-block" />
                  Unattempted
                </span>
                <span className="font-bold text-muted-foreground">{unattempted}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── RIGHT: Detailed review card ───────────────────────────────── */}
        {activeQ && (
          <Card className="shadow-sm overflow-hidden">
            <CardContent className="pt-5 pb-5 px-5 space-y-4">

              {/* Question header */}
              <div className="flex items-start gap-3">
                <span className="shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-muted text-sm font-black text-foreground">
                  {activeQ.index}
                </span>
                <div className="flex-1 flex flex-col gap-2 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium leading-relaxed">
                      <SmartText text={activeQ.question} />
                    </p>
                    <span
                      className={`shrink-0 text-[11px] font-semibold px-3 py-1 rounded-full whitespace-nowrap ${outcomeBadge[activeQ.outcome].cls}`}
                    >
                      {activeQ.outcome === "correct" && "✓ "}
                      {activeQ.outcome === "incorrect" && "✕ "}
                      {outcomeBadge[activeQ.outcome].label}
                    </span>
                  </div>
                </div>
              </div>

              {/* Image */}
              {activeQ.imageURL && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeQ.imageURL}
                  alt={`Question ${activeQ.index}`}
                  className="rounded-lg max-h-56 object-contain border border-border bg-muted/30"
                />
              )}

              {/* Options */}
              <div className="space-y-2.5">
                {activeQ.options.map((opt, idx) => {
                  const isCorrect = idx === activeQ.correctIndex
                  const isSelected = idx === activeQ.selectedIndex
                  const isWrong = isSelected && !isCorrect

                  const rowCls = [
                    "flex items-center gap-3 rounded-xl px-4 py-3 border text-sm transition-all",
                    isCorrect && isSelected
                      ? "border-emerald-500 bg-emerald-500/10"
                      : isCorrect
                      ? "border-emerald-500/50 bg-emerald-500/8"
                      : isWrong
                      ? "border-destructive bg-destructive/10"
                      : "border-border bg-card",
                  ].join(" ")

                  const pillCls = [
                    "shrink-0 flex items-center justify-center w-7 h-7 rounded-lg text-xs font-black",
                    isCorrect
                      ? "bg-emerald-500 text-white"
                      : isWrong
                      ? "bg-destructive text-white"
                      : "bg-muted text-muted-foreground",
                  ].join(" ")

                  return (
                    <div key={idx} className={rowCls}>
                      <span className={pillCls}>{OPTION_LABELS[idx]}</span>

                      <span className="flex-1 leading-snug">
                        <SmartText text={opt} />
                      </span>

                      <span className="shrink-0 flex items-center gap-1.5 text-[11px] font-semibold">
                        {isCorrect && (
                          <>
                            <span className="text-emerald-400">Correct Answer</span>
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          </>
                        )}
                        {isWrong && (
                          <>
                            <span className="text-destructive">Your Selection (Incorrect)</span>
                            <XCircle className="h-4 w-4 text-destructive" />
                          </>
                        )}
                        {!isCorrect && !isSelected && (
                          <Circle className="h-4 w-4 text-border" />
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>

              {/* Prev / Next */}
              <div className="flex items-center justify-between pt-2 border-t border-border">
                <button
                  disabled={selectedIndex === 0}
                  onClick={() => setSelectedIndex((i) => Math.max(0, i - 1))}
                  className="text-xs font-semibold px-4 py-1.5 rounded-full bg-muted text-muted-foreground disabled:opacity-40 hover:bg-accent transition-colors"
                >
                  ← Previous
                </button>
                <span className="text-xs text-muted-foreground">
                  {selectedIndex + 1} / {questions.length}
                </span>
                <button
                  disabled={selectedIndex === questions.length - 1}
                  onClick={() =>
                    setSelectedIndex((i) => Math.min(questions.length - 1, i + 1))
                  }
                  className="text-xs font-semibold px-4 py-1.5 rounded-full bg-muted text-muted-foreground disabled:opacity-40 hover:bg-accent transition-colors"
                >
                  Next →
                </button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}
