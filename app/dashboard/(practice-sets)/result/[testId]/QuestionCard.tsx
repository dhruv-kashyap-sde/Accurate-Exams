"use client"

import { CheckCircle2, XCircle } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import SmartText from "@/app/admin/exam/[examId]/[batchId]/[testId]/SmartText"

const OPTION_LABELS = ["A", "B", "C", "D"] as const

type QuestionCardProps = {
  q: {
    index: number
    question: string
    imageURL: string | null
    options: string[]
    correctIndex: number
    selectedIndex: number | null
    outcome: "correct" | "incorrect" | "unattempted"
  }
}

export default function QuestionCard({ q }: QuestionCardProps) {
  const outcomeConfig = {
    correct: {
      badge: "Correct",
      badgeClass:
        "bg-emerald-100 text-emerald-700 border-emerald-300 dark:bg-emerald-900/30 dark:text-emerald-400",
      dot: "bg-emerald-500",
    },
    incorrect: {
      badge: "Incorrect",
      badgeClass:
        "bg-red-100 text-red-700 border-red-300 dark:bg-red-900/30 dark:text-red-400",
      dot: "bg-red-500",
    },
    unattempted: {
      badge: "Unattempted",
      badgeClass:
        "bg-zinc-100 text-zinc-500 border-zinc-300 dark:bg-zinc-800/50 dark:text-zinc-400",
      dot: "bg-zinc-400",
    },
  }

  const cfg = outcomeConfig[q.outcome]

  return (
    <Card className="shadow-sm overflow-hidden">
      {/* Question header */}
      <CardHeader className="pb-3 border-b">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="shrink-0 flex items-center justify-center w-7 h-7 rounded-full bg-muted text-sm font-bold text-muted-foreground mt-0.5">
              {q.index}
            </span>
            <p className="text-sm font-medium leading-relaxed">
              <SmartText text={q.question} />
            </p>
          </div>
          <Badge
            variant="outline"
            className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 border ${cfg.badgeClass}`}
          >
            {cfg.badge}
          </Badge>
        </div>
        {q.imageURL && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={q.imageURL}
            alt={`Question ${q.index} image`}
            className="mt-3 rounded-md max-h-56 object-contain border bg-muted/30 ml-10"
          />
        )}
      </CardHeader>

      {/* Options */}
      <CardContent className="pt-3 pb-3 space-y-2">
        {q.options.map((opt, idx) => {
          const isCorrect = idx === q.correctIndex
          const isSelected = idx === q.selectedIndex

          let optionClass =
            "flex items-start gap-3 rounded-lg px-3 py-2.5 border text-sm transition-colors"

          if (isCorrect && isSelected) {
            optionClass +=
              " bg-emerald-50 border-emerald-400 dark:bg-emerald-900/20 dark:border-emerald-600"
          } else if (isCorrect) {
            optionClass +=
              " bg-emerald-50/60 border-emerald-300 dark:bg-emerald-900/10 dark:border-emerald-700"
          } else if (isSelected) {
            optionClass +=
              " bg-red-50 border-red-400 dark:bg-red-900/20 dark:border-red-600"
          } else {
            optionClass += " bg-card border-border"
          }

          return (
            <div key={idx} className={optionClass}>
              {/* Option label pill */}
              <span
                className={`shrink-0 flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold mt-0.5
                  ${
                    isCorrect
                      ? "bg-emerald-500 text-white"
                      : isSelected
                      ? "bg-red-500 text-white"
                      : "bg-muted text-muted-foreground"
                  }`}
              >
                {OPTION_LABELS[idx]}
              </span>

              <span className="flex-1 leading-snug">
                <SmartText text={opt} />
              </span>

              {/* Right-side indicator */}
              {isCorrect && isSelected && (
                <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
              )}
              {isCorrect && !isSelected && (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              )}
              {!isCorrect && isSelected && (
                <XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
              )}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
