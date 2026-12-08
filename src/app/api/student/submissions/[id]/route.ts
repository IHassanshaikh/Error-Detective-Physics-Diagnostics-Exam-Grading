import { NextRequest, NextResponse } from "next/server";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { materializeStorageFile } from "@/lib/storage";
import { recordMistakeOpportunity, reverseMistakeOpportunity } from "@/lib/mistakeTracking";
import { parseJsonBody, reanalyzeSubmissionSchema } from "@/lib/validation";
import { runFullEvaluationPipeline } from "@/services/ai/pipeline";
import type { CheckingMode, ExtractedStep } from "@/types";

export const maxDuration = 300;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth("STUDENT");
    const { id } = await context.params;

    const submission = await prisma.studentSubmission.findFirst({
      where: { id, studentId: session.studentProfileId! },
      include: {
        evaluationResult: {
          include: {
            criteria: true,
            detectedErrors: true,
          },
        },
      },
    });

    if (!submission) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    return NextResponse.json({ submission });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to load submission" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth("STUDENT");
    const { id } = await context.params;
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = reanalyzeSubmissionSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const submission = await prisma.studentSubmission.findFirst({
      where: { id, studentId: session.studentProfileId! },
    });
    if (!submission) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    const d = parsed.data;
    const confirmedSteps = (d.steps as ExtractedStep[] | undefined) ??
      (JSON.parse(submission.extractedStepsJson) as ExtractedStep[]);
    const checkingMode = (d.checkingMode ?? submission.checkingMode) as CheckingMode;

    const pipeline = await runFullEvaluationPipeline({
      imageAbsolutePath: await materializeStorageFile(submission.imagePath),
      questionText: submission.problemStatement ?? "",
      expectedFormula: d.expectedFormula ?? "",
      expectedAnswer: d.expectedAnswer ?? "",
      maximumMarks: 10,
      subject: submission.topic,
      checkingMode,
      confirmedSteps,
    });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.evaluationResult.deleteMany({
        where: { studentSubmissionId: submission.id },
      });

      // First analysis of this submission counts towards Mistake DNA; re-analysis does not double count.
      if (submission.status !== "ANALYZED" && pipeline.autoGraded) {
        await recordMistakeOpportunity(tx, {
          studentId: submission.studentId,
          topic: submission.topic,
          detectedErrors: pipeline.analysis.detected_errors,
        });
      }

      return tx.studentSubmission.update({
        where: { id: submission.id },
        data: {
          checkingMode,
          extractedStepsJson: JSON.stringify(pipeline.steps),
          ocrConfirmed: true,
          status: "ANALYZED",
          evaluationResult: {
            create: {
              aiAwardedMarks: pipeline.scoring.awardedMarks,
              maximumMarks: pipeline.scoring.maximumMarks,
              checkingMode,
              aiConfidence: pipeline.analysis.confidence,
              evaluationExplanation: pipeline.analysis.summary_explanation,
              firstErrorStep: pipeline.analysis.first_error_step,
              sympyVerified: pipeline.mathVerification.sympy_verified,
              unitVerified: pipeline.mathVerification.unit_verified,
              requiresManualReview: pipeline.scoring.requiresManualReview,
              status: "REVIEWED",
              autoGraded: pipeline.autoGraded,
              stepsAnalysisJson: JSON.stringify(pipeline.analysis.steps),
              verificationJson: JSON.stringify(pipeline.mathVerification),
              reviewReasonsJson: JSON.stringify(pipeline.scoring.reviewReasons),
              criteria: {
                create: pipeline.scoring.scoredCriteria.map((c) => ({
                  criterionName: c.criterionName,
                  maximumMarks: c.maximumMarks,
                  awardedMarks: c.awardedMarks,
                  status: c.evidenceStatus,
                  explanation: c.explanation,
                })),
              },
              detectedErrors: {
                create: pipeline.analysis.detected_errors.map((e) => ({
                  errorCategory: e.error_category,
                  stepNumber: e.step_number,
                  isFirstError: e.is_first_error,
                  isPropagated: e.is_propagated,
                  studentWork: e.student_work,
                  correctWork: e.correct_work,
                  explanation: e.explanation,
                  severity: e.severity,
                })),
              },
            },
          },
        },
        include: {
          evaluationResult: { include: { criteria: true, detectedErrors: true } },
        },
      });
    }, TX_OPTIONS);

    return NextResponse.json({ submission: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Re-analyze submission error:", err);
    return NextResponse.json({ error: "Analysis failed" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth("STUDENT");
    const { id } = await context.params;

    const existing = await prisma.studentSubmission.findFirst({
      where: { id, studentId: session.studentProfileId! },
      select: {
        id: true,
        studentId: true,
        topic: true,
        status: true,
        evaluationResult: { select: { autoGraded: true, detectedErrors: { select: { errorCategory: true, isPropagated: true } } } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Submission not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      // Only analysed, auto-graded submissions were counted in Mistake DNA (see recordMistakeOpportunity).
      if (existing.status === "ANALYZED" && existing.evaluationResult?.autoGraded) {
        await reverseMistakeOpportunity(tx, {
          studentId: existing.studentId,
          topic: existing.topic,
          detectedErrors: existing.evaluationResult.detectedErrors,
        });
      }
      await tx.studentSubmission.delete({ where: { id } });
    }, TX_OPTIONS);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to delete submission" }, { status: 500 });
  }
}
