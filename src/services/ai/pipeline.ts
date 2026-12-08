import path from "path";
import { persistStorageFile, STORAGE_DIRS } from "@/lib/storage";
import { clampPage } from "@/lib/pdf";
import { preprocessSolutionImage, verifyMathSteps } from "@/services/mathematics/client";
import { extractHandwrittenSolution, type ExtractionResult } from "./extract";
import { analyzeSolution } from "./analyze";
import { reconcileWithVerification } from "./reconcile";
import { buildDefaultRubric, missUnansweredParts, normalizeRubricToMax, type RubricSpec } from "./rubric";
import { calculateDeterministicScore } from "@/services/scoring/engine";
import type { BoundingBox, CheckingMode, ExtractedStep } from "@/types";

export type { RubricSpec } from "./rubric";

const normName = (n: string) => n.trim().toLowerCase().replace(/\s+/g, " ");

export async function runFullEvaluationPipeline(params: {
  imageAbsolutePath: string;
  questionText: string;
  expectedFormula: string;
  expectedAnswer: string;
  maximumMarks?: number;
  subject?: string;
  checkingMode: CheckingMode;
  rubrics?: RubricSpec[];
  confirmedSteps?: ExtractedStep[];
  preExtracted?: ExtractionResult;
  questionNumber?: number;
  pageCount?: number | null;
  negativeMarking?: boolean;
  negativeMarkFraction?: number;
  roundingTolerance?: number;
}) {
  const baseRubric =
    params.rubrics && params.rubrics.length > 0
      ? params.rubrics
      : buildDefaultRubric({
          questionText: params.questionText,
          expectedFormula: params.expectedFormula,
          expectedAnswer: params.expectedAnswer,
          maximumMarks: params.maximumMarks ?? 10,
        });
  // Evaluation maxima must always equal the question's maximum marks.
  const rubrics = params.maximumMarks ? normalizeRubricToMax(baseRubric, params.maximumMarks) : baseRubric;

  // Step 1: image preprocessing (OpenCV / Pillow; optional)
  const processedFilename = `proc-${path.basename(params.imageAbsolutePath)}`;
  const processedAbsPath = path.join(STORAGE_DIRS.extractedImages, processedFilename);
  const preprocess = await preprocessSolutionImage(params.imageAbsolutePath, processedAbsPath);
  const processedRelativePath = preprocess.processed_path.includes("extracted-images")
    ? `extracted-images/${processedFilename}`
    : null;
  if (processedRelativePath) {
    // Keep the processed image available to every serverless instance (no-op locally).
    await persistStorageFile(processedRelativePath).catch((err) =>
      console.error("Could not persist processed image:", err instanceof Error ? err.message : err)
    );
  }

  // Step 2: transcription (batch result, examiner-confirmed steps, or a single-question vision call)
  let steps: ExtractedStep[];
  let ocrConfidence = 0.95;
  let pageNumber = 1;
  let questionBbox: BoundingBox | undefined;
  let anchorText: string | undefined;
  let rawText = "";

  if (params.confirmedSteps && params.confirmedSteps.length > 0) {
    steps = params.confirmedSteps;
    ocrConfidence = steps.reduce((acc, s) => acc + (s.ocr_confidence ?? 0.95), 0) / steps.length;
  } else {
    const extraction =
      params.preExtracted ??
      (await extractHandwrittenSolution({
        imagePath: preprocess.processed_path || params.imageAbsolutePath,
        questionContext: params.questionText,
        questionNumber: params.questionNumber,
      }));
    steps = extraction.steps;
    ocrConfidence = extraction.overall_ocr_confidence;
    pageNumber = clampPage(extraction.page_number, params.pageCount);
    questionBbox = extraction.question_bbox;
    anchorText = extraction.anchor_text;
    rawText = extraction.raw_text ?? "";
  }

  // Step 3: independent verification (SymPy + Pint) - fails CLOSED when the engine is unavailable
  const mathVerification = await verifyMathSteps({
    steps,
    expectedFormula: params.expectedFormula,
    expectedAnswer: params.expectedAnswer,
    tolerance: params.roundingTolerance ?? 0.02,
  });

  // Step 4: AI reasoning, then deterministic reconciliation against the verification
  const rawAnalysis = await analyzeSolution({
    questionText: params.questionText,
    expectedFormula: params.expectedFormula,
    expectedAnswer: params.expectedAnswer,
    subject: params.subject,
    steps,
    mathVerification,
    rubrics,
    checkingMode: params.checkingMode,
  });
  const reconciled = reconcileWithVerification(rawAnalysis, mathVerification, rubrics);
  const workText = [rawText, ...steps.map((s) => `${s.content} ${s.latex ?? ""}`)].join("\n");
  const analysis = missUnansweredParts(reconciled.analysis, workText);

  // Step 5: deterministic scoring - criteria the AI skipped are NEVER silently given full marks
  const unassessed: string[] = [];
  const criteriaEvidence = rubrics.map((r) => {
    const match = analysis.criteria_assessment.find((c) => normName(c.criterionName) === normName(r.criterionName));
    if (!match) unassessed.push(r.criterionName);
    return {
      criterionName: r.criterionName,
      maximumMarks: r.maximumMarks,
      evidenceStatus: match?.evidenceStatus ?? ("PARTIAL" as const),
      isPropagatedOnly: match?.isPropagatedOnly ?? false,
      explanation: match?.explanation ?? "Not assessed by the AI - examiner to confirm.",
    };
  });

  const scoring = calculateDeterministicScore({
    mode: params.checkingMode,
    criteria: criteriaEvidence,
    negativeMarking: params.negativeMarking,
    negativeMarkFraction: params.negativeMarkFraction,
    ocrConfidence,
    sympyVerified: mathVerification.sympy_verified,
    verificationStatus: mathVerification.status,
    aiConfidence: analysis.confidence,
    alternativeMethodUsed: analysis.alternative_method_used,
    unassessedCriteria: unassessed,
    extraReviewReasons: analysis.notes ?? [],
    manualReviewReason: analysis.manual_review_reason,
  });

  return {
    processedRelativePath,
    pageNumber,
    questionBbox,
    anchorText,
    steps,
    ocrConfidence,
    mathVerification,
    analysis,
    scoring,
    guardNotes: reconciled.notes,
    autoGraded: !analysis.manual_review_reason,
  };
}
