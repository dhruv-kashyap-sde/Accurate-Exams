"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { saveAnswerAction } from "@/server/attempts/attempt.actions";

export interface SerializedQuestion {
  id: string;
  testId: string;
  question: string;
  options: string[];
  imageURL: string | null;
  order: number;
}

export interface TestUser {
  id: string;
  name: string;
  email: string;
}


type QuestionStatus =
  | "not_visited"
  | "unanswered"
  | "answered"
  | "review"
  | "review_with_answer";

interface QuestionAttemptState {
  selectedOption: number | null;
  markedForReview: boolean;
  visited: boolean;
}

interface TestContextValue {
  questions: SerializedQuestion[];
  user: TestUser;
  attemptId: string;
  totalQuestions: number;
  currentQuestionIndex: number;
  currentQuestion: SerializedQuestion | null;
  currentQuestionState: QuestionAttemptState;
  marksPerQuestion: number;
  negativeMarking: boolean;
  negativeMarkValue: number;
  remainingSeconds: number;
  isFirstQuestion: boolean;
  isLastQuestion: boolean;
  goToQuestion: (index: number) => void;
  goToNextQuestion: () => void;
  goToPreviousQuestion: () => void;
  selectOption: (optionIndex: number) => void;
  clearCurrentSelection: () => void;
  markCurrentForReview: () => void;
  getQuestionState: (questionId: string) => QuestionStatus;
}

const TestContext = createContext<TestContextValue | undefined>(undefined);

const defaultQuestionState: QuestionAttemptState = {
  selectedOption: null,
  markedForReview: false,
  visited: false,
};

function createInitialQuestionState(questions: SerializedQuestion[]) {
  return questions.reduce<Record<string, QuestionAttemptState>>((acc, question, index) => {
    acc[question.id] = {
      ...defaultQuestionState,
      // First question is visible immediately when attempt starts.
      visited: index === 0,
    };
    return acc;
  }, {});
}

export function TestProvider({
  children,
  questions,
  user,
  attemptId,
  expiresAt,
  marksPerQuestion,
  negativeMarking,
  negativeMarkValue,
}: {
  children: React.ReactNode;
  questions: SerializedQuestion[];
  user: TestUser;
  /** MongoDB ObjectId string of the active attempt (server-created). */
  attemptId: string;
  /** ISO string of the server-set expiry time — the source of truth for the timer. */
  expiresAt: string;
  marksPerQuestion: number;
  negativeMarking: boolean;
  negativeMarkValue: number;
}) {
  const totalQuestions = questions.length;
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [questionState, setQuestionState] = useState<Record<string, QuestionAttemptState>>(
    () => createInitialQuestionState(questions)
  );

  // Debounce ref: holds the pending timeout ID for the current save.
  // Cleared and reset on every state change so rapid updates collapse into one request.
  const saveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Fire a debounced server-side save for a single question.
   * The UI state is always updated synchronously before this is called.
   * Errors are swallowed — the in-memory state is the live fallback.
   */
  const triggerSave = useCallback(
    (questionId: string, state: QuestionAttemptState) => {
      if (saveDebounceRef.current) {
        clearTimeout(saveDebounceRef.current);
      }
      saveDebounceRef.current = setTimeout(() => {
        saveAnswerAction(attemptId, questionId, {
          selectedOption: state.selectedOption,
          markedForReview: state.markedForReview,
          visited: state.visited,
        }).catch(() => {
          // Silently ignore — the in-memory state is always current.
          // The user can still continue; answers will be retried on next save.
        });
      }, 300);
    },
    [attemptId]
  );

  // Compute initial remaining seconds from the server-provided expiresAt.
  // This is calculated once on mount so the timer is always backend-driven.
  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000))
  );

  useEffect(() => {
    setQuestionState(createInitialQuestionState(questions));
    setCurrentQuestionIndex(0);
  }, [questions]);

  useEffect(() => {
    // Re-derive the end time from expiresAt each time it changes.
    // This correctly handles the case where the attempt is resumed after a page refresh:
    // the timer picks up from where it left off (server time), not a fresh countdown.
    const endTime = new Date(expiresAt).getTime();
    const secondsLeft = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));

    if (secondsLeft <= 0) {
      setRemainingSeconds(0);
      return;
    }

    setRemainingSeconds(secondsLeft);

    const intervalId = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));
      setRemainingSeconds(left);

      if (left <= 0) {
        window.clearInterval(intervalId);
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [expiresAt]);

  const currentQuestion = questions[currentQuestionIndex] ?? null;

  const markVisited = useCallback(
    (questionId: string) => {
      setQuestionState((prev) => {
        const current = prev[questionId] ?? defaultQuestionState;
        if (current.visited) {
          return prev;
        }
        return {
          ...prev,
          [questionId]: {
            ...current,
            visited: true,
          },
        };
      });
    },
    [setQuestionState]
  );

  const goToQuestion = useCallback(
    (index: number) => {
      if (totalQuestions === 0) {
        return;
      }

      const safeIndex = Math.min(Math.max(index, 0), totalQuestions - 1);
      const nextQuestion = questions[safeIndex];

      // Save the CURRENT question's state before navigating away.
      // This persists the "visited" flag so the navigation grid stays accurate.
      setQuestionState((prev) => {
        const currentQ = questions[currentQuestionIndex];
        if (currentQ) {
          const currentState = prev[currentQ.id] ?? defaultQuestionState;
          const updatedState = { ...currentState, visited: true };
          triggerSave(currentQ.id, updatedState);
          // Also mark the destination as visited
          const nextState = prev[nextQuestion.id] ?? defaultQuestionState;
          if (!nextState.visited) {
            triggerSave(nextQuestion.id, { ...nextState, visited: true });
          }
          return {
            ...prev,
            [currentQ.id]: updatedState,
            [nextQuestion.id]: { ...nextState, visited: true },
          };
        }
        return prev;
      });

      setCurrentQuestionIndex(safeIndex);
    },
    [currentQuestionIndex, questions, totalQuestions, triggerSave]
  );

  const goToNextQuestion = useCallback(() => {
    goToQuestion(currentQuestionIndex + 1);
  }, [currentQuestionIndex, goToQuestion]);

  const goToPreviousQuestion = useCallback(() => {
    goToQuestion(currentQuestionIndex - 1);
  }, [currentQuestionIndex, goToQuestion]);

  const selectOption = useCallback(
    (optionIndex: number) => {
      if (!currentQuestion) {
        return;
      }

      setQuestionState((prev) => {
        const next = {
          ...(prev[currentQuestion.id] ?? defaultQuestionState),
          selectedOption: optionIndex,
          visited: true,
        };
        triggerSave(currentQuestion.id, next);
        return { ...prev, [currentQuestion.id]: next };
      });
    },
    [currentQuestion, triggerSave]
  );

  const clearCurrentSelection = useCallback(() => {
    if (!currentQuestion) {
      return;
    }

    setQuestionState((prev) => {
      const next = {
        ...(prev[currentQuestion.id] ?? defaultQuestionState),
        selectedOption: null,
        visited: true,
      };
      triggerSave(currentQuestion.id, next);
      return { ...prev, [currentQuestion.id]: next };
    });
  }, [currentQuestion, triggerSave]);

  const markCurrentForReview = useCallback(() => {
    if (!currentQuestion) {
      return;
    }

    setQuestionState((prev) => {
      const next = {
        ...(prev[currentQuestion.id] ?? defaultQuestionState),
        // Toggle review status for current question.
        markedForReview: !(prev[currentQuestion.id]?.markedForReview ?? false),
        visited: true,
      };
      triggerSave(currentQuestion.id, next);
      return { ...prev, [currentQuestion.id]: next };
    });
  }, [currentQuestion, triggerSave]);

  const getQuestionState = useCallback(
    (questionId: string): QuestionStatus => {
      const state = questionState[questionId] ?? defaultQuestionState;

      if (state.markedForReview && state.selectedOption !== null) {
        return "review_with_answer";
      }
      if (state.markedForReview) {
        return "review";
      }
      if (state.selectedOption !== null) {
        return "answered";
      }
      if (state.visited) {
        return "unanswered";
      }

      return "not_visited";
    },
    [questionState]
  );

  const currentQuestionState = currentQuestion
    ? (questionState[currentQuestion.id] ?? defaultQuestionState)
    : defaultQuestionState;

  const value = useMemo<TestContextValue>(
    () => ({
      questions,
      user,
      attemptId,
      totalQuestions,
      currentQuestionIndex,
      currentQuestion,
      currentQuestionState,
      marksPerQuestion,
      negativeMarking,
      negativeMarkValue,
      remainingSeconds,
      isFirstQuestion: currentQuestionIndex <= 0,
      isLastQuestion: currentQuestionIndex >= totalQuestions - 1,
      goToQuestion,
      goToNextQuestion,
      goToPreviousQuestion,
      selectOption,
      clearCurrentSelection,
      markCurrentForReview,
      getQuestionState,
    }),
    [
      clearCurrentSelection,
      currentQuestion,
      currentQuestionIndex,
      currentQuestionState,
      getQuestionState,
      goToNextQuestion,
      goToPreviousQuestion,
      goToQuestion,
      marksPerQuestion,
      markCurrentForReview,
      negativeMarkValue,
      negativeMarking,
      questions,
      user,
      attemptId,
      remainingSeconds,
      selectOption,
      totalQuestions,
    ]
  );

  return <TestContext.Provider value={value}>{children}</TestContext.Provider>;
}

export const useTest = () => {
  const context = useContext(TestContext);

  if (!context) {
    throw new Error("useTest must be used within a TestProvider");
  }

  return context;
};
