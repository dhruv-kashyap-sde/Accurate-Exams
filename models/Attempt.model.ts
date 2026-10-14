/**
 * Attempt Model (Mongoose Schema)
 *
 * Represents a single user's attempt at a test.
 * This is the SOURCE OF TRUTH for all attempt state:
 *  - answers, timer (expiresAt), and status are owned here.
 *
 * Rules:
 *  - Do NOT store correct answers here.
 *  - Do NOT trust frontend data — all mutations go through server actions.
 *  - Only one "in_progress" attempt is allowed per user per test (enforced by unique index).
 *
 * Status lifecycle:
 *  "in_progress" → "submitted" (user submits or timer expires)
 *  "in_progress" → "expired"   (server detects expiry before submission)
 */

import mongoose, { Schema, Document, Model, Types } from "mongoose"

// ─── Types ────────────────────────────────────────────────────────────────────

export type AttemptStatus = "in_progress" | "submitted" | "expired"

export interface IAnswerEntry {
  questionId: Types.ObjectId
  selectedOption: number | null
  markedForReview: boolean
  visited: boolean
}

export interface IAttempt {
  userId: Types.ObjectId
  testId: Types.ObjectId
  startedAt: Date
  expiresAt: Date
  status: AttemptStatus
  answers: IAnswerEntry[]
  /** The 0-based index of the question the student was on when they last saved. */
  currentQuestionIndex: number
  score: number | null
  submittedAt: Date | null
  createdAt: Date
  updatedAt: Date
}

// ─── Document interface ───────────────────────────────────────────────────────

export interface IAttemptDocument extends IAttempt, Document {
  id: string
}

// ─── Sub-schema: Answer Entry ─────────────────────────────────────────────────

const AnswerEntrySchema = new Schema<IAnswerEntry>(
  {
    questionId: {
      type: Schema.Types.ObjectId,
      ref: "Question",
      required: [true, "questionId is required for an answer entry"],
    },
    selectedOption: {
      type: Number,
      default: null,
      // Allows null (unanswered) or 0–3 (option index A–D)
      validate: {
        validator: (v: number | null) => v === null || (v >= 0 && v <= 3),
        message: "selectedOption must be null or between 0 and 3",
      },
    },
    markedForReview: {
      type: Boolean,
      default: false,
    },
    visited: {
      type: Boolean,
      default: false,
    },
  },
  { _id: false } // No separate _id per answer entry — questionId is the key
)

// ─── Attempt Schema ───────────────────────────────────────────────────────────

const AttemptSchema = new Schema<IAttemptDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: [true, "userId is required"],
      index: true,
    },
    testId: {
      type: Schema.Types.ObjectId,
      ref: "Test",
      required: [true, "testId is required"],
      index: true,
    },
    startedAt: {
      type: Date,
      required: [true, "startedAt is required"],
      default: () => new Date(),
    },
    expiresAt: {
      type: Date,
      required: [true, "expiresAt is required"],
    },
    status: {
      type: String,
      enum: {
        values: ["in_progress", "submitted", "expired"] satisfies AttemptStatus[],
        message: "status must be one of: in_progress, submitted, expired",
      },
      default: "in_progress",
    },
    answers: {
      type: [AnswerEntrySchema],
      default: [],
    },
    /** 0-based index of the last question the student was viewing. Persisted on every navigation. */
    currentQuestionIndex: {
      type: Number,
      default: 0,
      min: 0,
    },
    score: {
      type: Number,
      default: null,
    },
    submittedAt: {
      type: Date,
      default: null,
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

// ─── Indexes ──────────────────────────────────────────────────────────────────

/**
 * Compound index for fast active attempt lookups:
 *   findActiveAttempt(userId, testId) → status = "in_progress"
 * Also enforces: at most ONE in_progress attempt per user per test.
 */
AttemptSchema.index(
  { userId: 1, testId: 1, status: 1 },
  {
    unique: false, // uniqueness is enforced in the repository layer (findActiveAttempt before create)
    name: "idx_attempt_user_test_status",
  }
)

/**
 * TTL-friendly index on expiresAt — useful for background expiry jobs
 * or future cron-based cleanup of stale in_progress attempts.
 */
AttemptSchema.index({ expiresAt: 1 }, { name: "idx_attempt_expires" })

// ─── Model factory (Next.js hot-reload safe) ──────────────────────────────────

function getAttemptModel(): Model<IAttemptDocument> {
  return (
    mongoose.models.Attempt ||
    mongoose.model<IAttemptDocument>("Attempt", AttemptSchema)
  )
}

export const Attempt = getAttemptModel
