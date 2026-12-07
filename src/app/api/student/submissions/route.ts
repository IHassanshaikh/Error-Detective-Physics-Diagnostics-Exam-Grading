import { NextRequest, NextResponse } from "next/server";
import path from "path";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { saveUploadedFile, STORAGE_DIRS } from "@/lib/storage";
import { checkingModeSchema } from "@/lib/validation";
import { preprocessSolutionImage } from "@/services/mathematics/client";
import { extractHandwrittenSolution } from "@/services/ai/extract";
import { runFullEvaluationPipeline } from "@/services/ai/pipeline";
import type { CheckingMode } from "@/types";

export const maxDuration = 60;

export async function GET() {
  try {
    const session = await requireAuth("STUDENT");
    const submissions = await prisma.studentSubmission.findMany({
      where: { studentId: session.studentProfileId! },
      include: {
        evaluationResult: {
          include: { detectedErrors: true, criteria: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ submissions });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to load submissions" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("STUDENT");
    const studentId = session.studentProfileId!;
    const formData = await req.formData();

    const topic = String(formData.get("topic") ?? "").trim().slice(0, 100) || "General";
    const problemStatement = String(formData.get("problemStatement") ?? "").trim().slice(0, 4000);
    const expectedFormula = String(formData.get("expectedFormula") ?? "").trim().slice(0, 2000);
    const expectedAnswer = String(formData.get("expectedAnswer") ?? "").trim().slice(0, 2000);
    if (problemStatement.length < 5) {
      return NextResponse.json({ error: "Please enter the problem statement you solved (at least 5 characters)." }, { status: 400 });
    }
    const parsedMode = checkingModeSchema.safeParse(String(formData.get("checkingMode") ?? "BALANCED"));
    if (!parsedMode.success) {
      return NextResponse.json({ error: "Invalid checkingMode" }, { status: 400 });
    }
    const checkingMode: CheckingMode = parsedMode.data;
    const modeAction = String(formData.get("action") ?? "analyze"); // "extract_only" | "analyze"
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Solution image or PDF is required." }, { status: 400 });
    }

    const saved = await saveUploadedFile(file, "answerSheets");

    if (modeAction === "extract_only") {
      const procName = `proc-${path.basename(saved.absolutePath)}`;
      const procAbs = path.join(STORAGE_DIRS.extractedImages, procName);
      const preprocess = await preprocessSolutionImage(saved.absolutePath, procAbs);
      const extraction = await extractHandwrittenSolution({
        imagePath: preprocess.processed_path || saved.absolutePath,
        questionContext: problemStatement,
      });

      const submission = await prisma.studentSubmission.create({
        data: {
          studentId,
          topic,
          problemStatement,
          imagePath: saved.relativePath,
          processedImagePath: preprocess.processed_path.includes("extracted-images")
            ? `extracted-images/${procName}`
            : null,
          checkingMode,
          extractedStepsJson: JSON.stringify(extraction.steps),
          ocrConfirmed: false,
          status: "EXTRACTED",
        },
      });

      return NextResponse.json({ submission, extractedSteps: extraction.steps }, { status: 201 });
    }

    // Full end-to-end analysis
    const pipeline = await runFullEvaluationPipeline({
      imageAbsolutePath: saved.absolutePath,
      questionText: problemStatement,
      expectedFormula,
      expectedAnswer,
      checkingMode,
      maximumMarks: 10,
      subject: topic,
    });

    const trackedCategories = [
      "SIGN_ERROR",
      "UNIT_ERROR",
      "FORMULA_ERROR",
      "CALCULATION_ERROR",
      "VECTOR_ERROR",
      "CONCEPTUAL_ERROR",
      "DIAGRAM_ERROR",
    ] as const;
    const detectedSet = new Set(
      pipeline.analysis.detected_errors
        .filter((e) => !e.is_propagated)
        .map((e) => e.error_category)
    );

    const submission = await prisma.$transaction(async (tx) => {
      const created = await tx.studentSubmission.create({
        data: {
          studentId,
          topic,
          problemStatement,
          imagePath: saved.relativePath,
          processedImagePath: pipeline.processedRelativePath,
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
          evaluationResult: {
            include: { criteria: true, detectedErrors: true },
          },
        },
      });

      for (const cat of trackedCategories) {
        await tx.mistakeProfile.upsert({
          where: {
            studentId_errorCategory_topic: {
              studentId,
              errorCategory: cat,
              topic,
            },
          },
          create: {
            studentId,
            errorCategory: cat,
            topic,
            errorCount: detectedSet.has(cat) ? 1 : 0,
            opportunities: 1,
          },
          update: {
            opportunities: { increment: 1 },
            errorCount: { increment: detectedSet.has(cat) ? 1 : 0 },
            lastOccurred: new Date(),
          },
        });
      }

      return created;
    });

    return NextResponse.json({ submission }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Student submission error:", err);
    const safeMsg =
      msg.includes("File size") || msg.includes("allowed") || msg.includes("File contents")
        ? msg
        : "Submission failed";
    return NextResponse.json({ error: safeMsg }, { status: 400 });
  }
}
