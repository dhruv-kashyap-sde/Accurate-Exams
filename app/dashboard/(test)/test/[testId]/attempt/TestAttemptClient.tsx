"use client";

import {
  AlarmClock,
  ArrowLeft,
  ArrowRight,
  CircleDot,
  Grid,
  Loader2,
  X,
} from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { ModeToggle } from "@/components/dark mode/toggle-theme";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import SmartText from "@/components/SmartText";
import { useTest } from "@/context/TestContext";
import { submitAttemptAction } from "@/server/attempts/attempt.actions";

// ─── Constants ────────────────────────────────────────────────────────────────

const legendItems = [
  { label: "Not Visited", color: "bg-slate-500" },
  { label: "Unanswered", color: "bg-amber-400" },
  { label: "Answered", color: "bg-blue-600" },
  { label: "Review", color: "bg-cyan-500" },
  { label: "Review with Answer", color: "bg-emerald-500" },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTimer(seconds: number) {
  const safeSeconds = Math.max(seconds, 0);
  const totalMinutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${totalMinutes}:${remainingSeconds.toString().padStart(2, "0")} MIN`;
}

function getInitials(name: string): string {
  return name
    .split(" ")
    .map((word) => word[0]?.toUpperCase())
    .filter(Boolean)
    .slice(0, 2)
    .join("");
}

function getQuestionStateClass(
  status: "not_visited" | "unanswered" | "answered" | "review" | "review_with_answer",
  isCurrent: boolean
) {
  const base = isCurrent ? "ring-2 ring-ring ring-offset-2" : "";

  switch (status) {
    case "review_with_answer":
      return `${base} bg-emerald-500 hover:bg-emerald-500 text-white`;
    case "review":
      return `${base} bg-cyan-500 hover:bg-cyan-500 text-white`;
    case "answered":
      return `${base} bg-blue-600 hover:bg-blue-500 text-white`;
    case "unanswered":
      return `${base} bg-amber-400 hover:bg-amber-500 text-white`;
    default:
      return `${base} bg-slate-700 hover:bg-slate-500 text-white`;
  }
}

// ─── QuestionNavigator ────────────────────────────────────────────────────────

const QuestionNavigator = ({
  showThemeToggle,
}: {
  showThemeToggle?: boolean;
}) => {
  const {
    questions,
    currentQuestionIndex,
    goToQuestion,
    getQuestionState,
    user,
  } = useTest();

  const userInitials = getInitials(user.name);

  return (
    <Card className="rounded-2xl border bg-card shadow-sm gap-1">
      <CardHeader className="space-y-2 pb-3">
        <div className="relative flex items-center gap-3">
          <Avatar className="h-14 w-14 ring-2 ring-foreground">
            <AvatarImage
              src="https://images.unsplash.com/photo-1462331940025-496dfbfc7564?w=200&q=80"
              alt={user.name || "Student"}
            />
            <AvatarFallback>{userInitials || "ST"}</AvatarFallback>
          </Avatar>
          <div>
            <CardTitle className="gradient-text text-lg font-bold lg:text-2xl">
              {user.name || "Student"}
            </CardTitle>
            <p className="mt-0.5 text-sm text-foreground">{user.email}</p>
          </div>
          {showThemeToggle ? (
            <div className="absolute right-0 top-0">
              <ModeToggle />
            </div>
          ) : null}
        </div>

        <Separator />

        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm lg:grid-cols-3">
          {legendItems.map((item, index) => (
            <div
              key={item.label}
              className={`flex items-center gap-2 text-foreground ${index === 4 ? "w-fit text-nowrap" : ""}`}
            >
              <span className={`h-2.5 w-2.5 rounded-full ${item.color}`} />
              <span>{item.label}</span>
            </div>
          ))}
        </div>
        <Separator />
      </CardHeader>

      <CardContent>
        <div className="grid grid-cols-5 gap-3">
          {questions.map((question, index) => {
            const status = getQuestionState(question.id);
            const isCurrent = index === currentQuestionIndex;

            return (
              <Button
                key={question.id}
                variant="ghost"
                size="icon"
                onClick={() => goToQuestion(index)}
                className={`h-11 w-11 cursor-pointer rounded-full p-0 text-base font-semibold ${getQuestionStateClass(status, isCurrent)}`}
              >
                {index + 1}
              </Button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};

// ─── SheetSidebar ─────────────────────────────────────────────────────────────

const SheetSidebar = () => {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="rounded-md text-sm lg:hidden"
        >
          <Grid />
          View Grid
        </Button>
      </SheetTrigger>
      <SheetContent className="w-[90%] lg:hidden">
        <SheetHeader>
          <SheetTitle>Question Navigation</SheetTitle>
          <SheetDescription>
            Jump to any question from the grid.
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-2">
          <QuestionNavigator showThemeToggle />
        </div>
        <SheetFooter>
          <SheetClose asChild>
            <Button variant="outline">Close</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
};

// ─── SubmitConfirmDialog ──────────────────────────────────────────────────────

/**
 * AlertDialog that wraps the Submit button.
 * Shows a summary of answered / unanswered questions before final submission.
 */
const SubmitConfirmDialog = ({
  onConfirm,
  isPending,
}: {
  onConfirm: () => void;
  isPending: boolean;
}) => {
  const { questions, getQuestionState } = useTest();

  const answered = questions.filter((q) => {
    const s = getQuestionState(q.id);
    return s === "answered" || s === "review_with_answer";
  }).length;
  const unanswered = questions.length - answered;

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          size="sm"
          variant="secondary"
          disabled={isPending}
          className="cursor-pointer bg-primary text-sm text-white hover:bg-primary/90 dark:text-foreground"
        >
          {isPending ? (
            <>
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              Submitting…
            </>
          ) : (
            "Submit"
          )}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Submit Test?</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3 text-sm text-muted-foreground">
              <p>You are about to submit your test. This cannot be undone.</p>
              <div className="flex gap-6 pt-1">
                <div className="flex flex-col items-center gap-1">
                  <span className="text-2xl font-bold text-foreground">
                    {answered}
                  </span>
                  <span>Answered</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <span className="text-2xl font-bold text-amber-500">
                    {unanswered}
                  </span>
                  <span>Unanswered</span>
                </div>
                <div className="flex flex-col items-center gap-1">
                  <span className="text-2xl font-bold text-foreground">
                    {questions.length}
                  </span>
                  <span>Total</span>
                </div>
              </div>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Go Back</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={isPending}>
            {isPending ? "Submitting…" : "Yes, Submit"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

// ─── QuitConfirmDialog ────────────────────────────────────────────────────────

/**
 * AlertDialog that wraps the Quit Test button.
 * Quits by submitting the attempt (same server action) — answers already saved
 * via auto-save. If user quits, they lose remaining time but keep their answers.
 */
const QuitConfirmDialog = ({
  onConfirm,
  isPending,
}: {
  onConfirm: () => void;
  isPending: boolean;
}) => {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          disabled={isPending}
          className="bg-linear-to-l from-transparent to-transparent cursor-pointer border border-transparent font-normal text-destructive underline underline-offset-4 hover:border hover:border-destructive"
        >
          Quit Test
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Quit Test?</AlertDialogTitle>
          <AlertDialogDescription>
            Your progress will be saved and the test will be submitted. You
            won&apos;t be able to continue this attempt.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay</AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            disabled={isPending}
            className="bg-destructive text-white hover:bg-destructive/90"
          >
            {isPending ? "Quitting…" : "Yes, Quit"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

// ─── LeftPanel ────────────────────────────────────────────────────────────────

const LeftPanel = ({
  onSubmit,
  isPending,
}: {
  onSubmit: () => void;
  isPending: boolean;
}) => {
  const {
    currentQuestion,
    currentQuestionIndex,
    totalQuestions,
    marksPerQuestion,
    negativeMarking,
    negativeMarkValue,
    remainingSeconds,
    currentQuestionState,
    selectOption,
  } = useTest();

  if (!currentQuestion) {
    return (
      <Card className="rounded-2xl border shadow-sm">
        <CardContent className="py-10 text-center text-muted-foreground">
          No questions available for this test.
        </CardContent>
      </Card>
    );
  }

  const selectedValue =
    currentQuestionState.selectedOption !== null
      ? String(currentQuestionState.selectedOption)
      : "";

  const hasImage = Boolean(currentQuestion.imageURL?.trim());

  // Timer turns red and pulses when under 5 minutes
  const isLow = remainingSeconds <= 300;

  return (
    <div className="space-y-4 lg:flex lg:h-full lg:min-h-0 lg:flex-col lg:gap-4 lg:space-y-0">
      <Card className="rounded-2xl border py-4 shadow-sm lg:shrink-0">
        <CardContent className="flex items-center justify-between">
          <div
            className={`flex items-center gap-2 ${isLow ? "animate-pulse text-red-500" : "text-red-500"}`}
          >
            <AlarmClock className="h-5 w-5" />
            <p className="text-sm font-semibold tabular-nums">
              {formatTimer(remainingSeconds)}
            </p>
          </div>
          <div className="flex space-x-2 lg:space-x-0">
            <SubmitConfirmDialog onConfirm={onSubmit} isPending={isPending} />
            <div className="lg:hidden">
              <Separator className="h-4" orientation="vertical" />
            </div>
            <SheetSidebar />
          </div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl border shadow-sm lg:flex-1 lg:min-h-0 lg:overflow-y-auto scrollbar">
        <CardContent className="space-y-5 lg:pb-10 lg:pr-4">
          <div className="flex items-center justify-between rounded-xl">
            <p className="text-base font-medium">
              Question{" "}
              <span className="font-bold">
                {currentQuestionIndex + 1}/{totalQuestions}
              </span>
            </p>
            <Badge
              variant="outline"
              className="rounded-lg px-2.5 py-1 text-sm font-semibold"
            >
              {marksPerQuestion} /{" "}
              {negativeMarking ? `-${negativeMarkValue}` : "0"}
            </Badge>
          </div>
          <Separator />

          <div className="text-xl font-medium leading-snug text-foreground">
            <SmartText text={currentQuestion.question} />
          </div>

          {hasImage ? (
            <img
              src={currentQuestion.imageURL!}
              alt={`Question ${currentQuestionIndex + 1}`}
              className="h-52 w-full rounded-lg border object-contain"
            />
          ) : (
            <div className="flex h-52 items-center justify-center rounded-lg border bg-slate-900 text-sm text-muted-foreground">
              Question Image Placeholder
            </div>
          )}

          <RadioGroup
            value={selectedValue}
            onValueChange={(value) => selectOption(Number(value))}
            className="w-full gap-4"
          >
            {currentQuestion.options.map((option, index) => {
              const optionId = `q-${currentQuestion.id}-option-${index}`;
              const optionLabel = String.fromCharCode(65 + index);

              return (
                <div
                  key={optionId}
                  className="border-input has-data-[state=checked]:border-primary/50 has-data-[state=checked]:bg-primary/10 has-focus-visible:border-ring has-focus-visible:ring-ring/50 relative w-full rounded-md border px-4 py-5 shadow-xs outline-none transition-[color,box-shadow] has-focus-visible:ring-[3px]"
                >
                  <RadioGroupItem
                    value={String(index)}
                    id={optionId}
                    className="sr-only"
                    aria-label={`Option ${optionLabel}`}
                  />

                  <Label
                    htmlFor={optionId}
                    className="text-foreground after:absolute after:inset-0 flex cursor-pointer flex-col items-start"
                  >
                    <div className="flex w-full items-center gap-2">
                      <Badge variant="outline">{optionLabel}</Badge>
                      <SmartText text={option} className="leading-relaxed" />
                    </div>
                  </Label>
                </div>
              );
            })}
          </RadioGroup>
        </CardContent>
      </Card>
    </div>
  );
};

// ─── StickyFooter ─────────────────────────────────────────────────────────────

const StickyFooter = ({ isPending }: { isPending: boolean }) => {
  const {
    isFirstQuestion,
    isLastQuestion,
    currentQuestionState,
    goToNextQuestion,
    goToPreviousQuestion,
    markCurrentForReview,
    clearCurrentSelection,
  } = useTest();

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 overflow-x-auto border-t bg-background/95 backdrop-blur">
      <div className="flex w-full items-center justify-between gap-4 px-3 py-3 md:px-6 lg:max-w-[67vw]">
        <Button
          variant="secondary"
          disabled={isFirstQuestion || isPending}
          onClick={goToPreviousQuestion}
          className="h-8 cursor-pointer rounded-md px-4 text-base"
        >
          <ArrowLeft className="h-5 w-5" />
          <span className="hidden md:block">Previous</span>
        </Button>

        <div className="flex items-center gap-3">
          <Button
            variant="link"
            onClick={markCurrentForReview}
            disabled={isPending}
            className="h-8 cursor-pointer rounded-md bg-primary px-6 text-white hover:bg-primary dark:text-foreground"
          >
            <CircleDot className="h-5 w-5" />
            <span className="text-xs">
              {currentQuestionState.markedForReview
                ? "Unmark Review"
                : "Mark for Review"}
            </span>
          </Button>
          <Button
            variant="outline"
            onClick={clearCurrentSelection}
            disabled={currentQuestionState.selectedOption === null || isPending}
            className="h-8 cursor-pointer rounded-md px-6"
          >
            <X className="h-5 w-5" />
            <span className="text-xs">Clear</span>
          </Button>
        </div>

        <Button
          variant="secondary"
          disabled={isLastQuestion || isPending}
          onClick={goToNextQuestion}
          className="h-8 cursor-pointer rounded-md px-4 text-base"
        >
          <span className="hidden md:block">Next</span>
          <ArrowRight className="h-5 w-5" />
        </Button>
      </div>
    </div>
  );
};

// ─── TestAttemptClient (root) ─────────────────────────────────────────────────

export default function TestAttemptClient({
  testTitle,
  batchTitle,
}: {
  testTitle: string;
  batchTitle: string;
}) {
  const { attemptId, remainingSeconds } = useTest();
  const [isPending, startTransition] = useTransition();

  // Auto-submit guard: prevents firing multiple times if the component
  // re-renders while the transition is already in flight.
  const [autoSubmitFired, setAutoSubmitFired] = useState(false);

  /**
   * Central submit handler — used by:
   *  1. Manual Submit (via SubmitConfirmDialog)
   *  2. Quit Test (via QuitConfirmDialog)
   *  3. Auto-submit when timer hits zero
   */
  const handleSubmit = () => {
    startTransition(async () => {
      await submitAttemptAction(attemptId);
    });
  };

  // Auto-submit when the backend-driven timer reaches zero.
  useEffect(() => {
    if (remainingSeconds <= 0 && !autoSubmitFired && !isPending) {
      setAutoSubmitFired(true);
      handleSubmit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingSeconds]);

  return (
    <main className="min-h-screen pb-28 lg:h-screen lg:overflow-hidden lg:pb-0">
      <div className="flex h-full flex-col">
        <div className="px-3 pt-6 md:px-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">{testTitle}</h1>
              <h4 className="mb-4 text-lg font-semibold">{batchTitle}</h4>
            </div>
            <QuitConfirmDialog onConfirm={handleSubmit} isPending={isPending} />
          </div>
        </div>

        <div className="flex-1 px-3 pb-6 md:px-6 md:pb-8 lg:overflow-hidden">
          <div className="grid h-full grid-cols-1 gap-6 lg:grid-cols-6">
            <section className="lg:col-span-4 lg:h-full lg:overflow-hidden">
              <LeftPanel onSubmit={handleSubmit} isPending={isPending} />
            </section>

            <aside className="hidden lg:col-span-2 lg:block lg:h-full lg:overflow-hidden">
              <div className="h-full overflow-y-auto pr-2 scrollbar">
                <QuestionNavigator showThemeToggle />
              </div>
            </aside>
          </div>
        </div>
      </div>

      <StickyFooter isPending={isPending} />
    </main>
  );
}
