import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { getBatchById } from "@/lib/models/batch";
import { getExamById } from "@/lib/models/exam";
import { getAttemptQuestionsByTest } from "@/lib/models/question";
import { getTestById } from "@/lib/models/test";
import { hasActiveBatchAccess } from "@/server/batches/access.service";
import { findActiveAttempt, expireAttempt } from "@/server/attempts/attempt.repository";
import { TestProvider } from "@/context/TestContext";
import { getServerSession } from "next-auth";
import { notFound, redirect } from "next/navigation";
import TestAttemptClient from "./TestAttemptClient";

const TestAttempt = async ({
  params,
}: {
  params: Promise<{ testId: string }>;
}) => {
  const { testId } = await params;
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    redirect("/login");
  }

  if (session.user.role === "admin") {
    redirect("/admin");
  }

  const test = await getTestById(testId);
  
  if (!test) {
    notFound();
  }
  
  const batchId = test.batch.toString();
  const batch = await getBatchById(batchId);

  if (!batch || batch.contentType !== "test") {
    notFound();
  }

  const hasAccess = await hasActiveBatchAccess(session.user.id, batchId);
  if (!hasAccess) {
    const exam = await getExamById(batch.exam.toString());
    if (!exam) {
      notFound();
    }
    redirect(`/exam/${exam.slug}/${batch.slug}`);
  }

  // Fetch the active attempt — must exist (created by startTestAttempt action).
  // Direct URL access without going through the action will land here with no attempt.
  const attempt = await findActiveAttempt(session.user.id, testId);

  if (!attempt) {
    // No active attempt exists. User likely navigated here directly without
    // going through startTestAttempt, or the attempt was already submitted/expired.
    redirect("/dashboard");
  }

  // Server-side expiry check — backend is the source of truth for the clock.
  if (attempt.expiresAt < new Date()) {
    await expireAttempt(attempt._id.toString());
    redirect("/dashboard");
  }

  const questions = await getAttemptQuestionsByTest(testId);
  const serializedQuestions = questions.map((question) => ({
    id: question._id.toString(),
    testId: question.test.toString(),
    question: question.question,
    options: [
      question.optionA,
      question.optionB,
      question.optionC,
      question.optionD,
    ],
    imageURL: question.imageURL,
    order: question.order,
  }))

  // Serialize saved answers from the DB attempt so the client can resume exactly
  // where the student left off (selected options, review flags, visited state).
  const initialAnswers: Record<string, { selectedOption: number | null; markedForReview: boolean; visited: boolean }> = {}
  for (const answer of attempt.answers) {
    initialAnswers[answer.questionId.toString()] = {
      selectedOption: answer.selectedOption,
      markedForReview: answer.markedForReview,
      visited: answer.visited,
    }
  }

  // Clamp to valid range in case questions count changed after attempt was created.
  const savedIndex = attempt.currentQuestionIndex ?? 0
  const initialQuestionIndex = Math.min(
    Math.max(0, savedIndex),
    Math.max(0, serializedQuestions.length - 1)
  );

  // console.log("[ATTEMPT QUESTIONS]", {
  //   userId: session.user.id,
  //   testId,
  //   batchId,
  //   totalQuestions: serializedQuestions.length,
  //   questions: serializedQuestions,
  // });

  return (
    <TestProvider
      questions={serializedQuestions}
      user={{
        id: session.user.id,
        name: session.user.name || "",
        email: session.user.email || "",
      }}
      attemptId={attempt._id.toString()}
      expiresAt={attempt.expiresAt.toISOString()}
      marksPerQuestion={test.marksPerQuestion}
      negativeMarking={test.negativeMarking}
      negativeMarkValue={test.negativeMarkValue}
      initialAnswers={initialAnswers}
      initialQuestionIndex={initialQuestionIndex}
    >
      <TestAttemptClient testTitle={test.title} batchTitle={batch.title} />
    </TestProvider>
  );
};

export default TestAttempt;
