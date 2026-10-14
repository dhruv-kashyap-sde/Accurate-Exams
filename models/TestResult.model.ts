/**
 * TestResult Model (Mongoose Schema)
 *
 * Stores the computed result of a completed test attempt.
 * Created once when a student submits (or is auto-submitted) — never mutated.
 *
 * Separation of concerns:
 *  - Attempt model  → raw answer state, timer, status during the test.
 *  - TestResult model → computed summary for reporting (score, grade, breakdown).
 *
 * Rules:
 *  - Do NOT store correct answers here.
 *  - All fields are computed server-side at submission time.
 *  - One TestResult per Attempt (_id of Attempt is stored as attemptId).
 */

import mongoose, { Schema, Document, Model, Types } from "mongoose"

// ─── Grade scale ───────────────────────────────────────────────────────────────
// A  ≥ 90%  |  B  ≥ 75%  |  C  ≥ 60%  |  D  ≥ 45%  |  E  ≥ 30%  |  F  < 30%

export type ResultGrade = "A" | "B" | "C" | "D" | "E" | "F"

/**
 * Compute a letter grade from percentage score.
 * Pure function — usable on both server and client.
 */
export function computeGrade(percentageScore: number): ResultGrade {
  if (percentageScore >= 90) return "A"
  if (percentageScore >= 75) return "B"
  if (percentageScore >= 60) return "C"
  if (percentageScore >= 45) return "D"
  if (percentageScore >= 30) return "E"
  return "F"
}

// ─── Interface ─────────────────────────────────────────────────────────────────

export interface ITestResult {
  /** Reference to the Attempt document this result was computed from. */
  attemptId: Types.ObjectId
  /** The student who took the test. */
  studentId: Types.ObjectId
  /** The test that was attempted. */
  testId: Types.ObjectId
  /** Marks scored (floored at 0). */
  totalScore: number
  /** Maximum possible marks for this test (questionCount × marksPerQuestion). */
  maxScore: number
  /** Score as a percentage (0–100). Stored for fast sorting/filtering. */
  percentageScore: number
  /** Letter grade derived from percentageScore. */
  grade: ResultGrade
  /** Number of questions answered correctly. */
  correctAnswers: number
  /** Number of questions answered incorrectly (wrong option selected). */
  incorrectAnswers: number
  /** Number of questions left completely unanswered (selectedOption === null). */
  unattemptedQuestions: number
  /**
   * Time taken to complete the test in seconds.
   * Computed as: submittedAt - startedAt (capped at test duration).
   */
  timeTakenSeconds: number
  /** When the result was generated (= attempt submission time). */
  submittedAt: Date
  createdAt: Date
  updatedAt: Date
}

export interface ITestResultDocument extends ITestResult, Document {
  id: string
}

// ─── Schema ────────────────────────────────────────────────────────────────────

const TestResultSchema = new Schema<ITestResultDocument>(
  {
    attemptId: {
      type: Schema.Types.ObjectId,
      ref: "Attempt",
      required: [true, "attemptId is required"],
      unique: true, // one result per attempt, enforced at DB level
      index: true,
    },
    studentId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "studentId is required"],
      index: true,
    },
    testId: {
      type: Schema.Types.ObjectId,
      ref: "Test",
      required: [true, "testId is required"],
      index: true,
    },
    totalScore: {
      type: Number,
      required: [true, "totalScore is required"],
      min: [0, "totalScore cannot be negative"],
    },
    maxScore: {
      type: Number,
      required: [true, "maxScore is required"],
      min: [0, "maxScore cannot be negative"],
    },
    percentageScore: {
      type: Number,
      required: [true, "percentageScore is required"],
      min: 0,
      max: 100,
    },
    grade: {
      type: String,
      enum: {
        values: ["A", "B", "C", "D", "E", "F"] satisfies ResultGrade[],
        message: "grade must be one of: A, B, C, D, E, F",
      },
      required: [true, "grade is required"],
    },
    correctAnswers: {
      type: Number,
      required: [true, "correctAnswers is required"],
      min: 0,
    },
    incorrectAnswers: {
      type: Number,
      required: [true, "incorrectAnswers is required"],
      min: 0,
    },
    unattemptedQuestions: {
      type: Number,
      required: [true, "unattemptedQuestions is required"],
      min: 0,
    },
    timeTakenSeconds: {
      type: Number,
      required: [true, "timeTakenSeconds is required"],
      min: 0,
    },
    submittedAt: {
      type: Date,
      required: [true, "submittedAt is required"],
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_, ret) => {
        ret.id = ret._id.toString()
        delete (ret as { __v?: number }).__v
        return ret
      },
    },
  }
)

// ─── Indexes ───────────────────────────────────────────────────────────────────

/**
 * Compound index for "all results for a student on a specific test"
 * — powers the attempt history popup on the dashboard.
 */
TestResultSchema.index(
  { studentId: 1, testId: 1, submittedAt: -1 },
  { name: "idx_result_student_test_date" }
)

// ─── Model factory (Next.js hot-reload safe) ───────────────────────────────────

function getTestResultModel(): Model<ITestResultDocument> {
  return (
    mongoose.models.TestResult ||
    mongoose.model<ITestResultDocument>("TestResult", TestResultSchema)
  )
}

export const TestResult = getTestResultModel
