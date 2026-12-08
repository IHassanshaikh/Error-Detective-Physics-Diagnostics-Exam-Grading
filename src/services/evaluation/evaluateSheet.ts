import fs from "fs/promises";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { materializeStorageFile } from "@/lib/storage";
import { countPdfPages } from "@/lib/pdf";
import { runFullEvaluationPipeline } from "@/services/ai/pipeline";
import { extractAllQuestionsFromSheet, extractHandwrittenSolution } from "@/services/ai/extract";
import { detectParts } from "@/services/ai/rubric";
import type { CheckingMode } from "@/types";

export interface EvaluateOptions {
  overrideMode?: CheckingMode;
  /** Re-grade questions the examiner already approved (default: keep approved results untouched). */
  force?: boolean;
  /** Only (re)evaluate these question numbers. */
  onlyQuestionNumbers?: number[];
}

export async function evaluateAnswerSheetById(
  answerSheetId: string,
  optionsOrMode?: EvaluateOptions | CheckingMode
) {
  const options: EvaluateOptions =
    typeof optionsOrMode === "string" ? { overrideMode: optionsOrMode } : (optionsOrMode ?? {});

  const sheet = await prisma.answerSheet.findUnique({
    where: { id: answerSheetId },
    include: {
      exam: {
        include: {
          questions: { orderBy: { questionNumber: "asc" }, include: { rubrics: true } },
        },
      },
      questionAnswers: { include: { evaluationResult: true } },
    },
  });
  if (!sheet) throw new Error("Answer sheet not found");

  const checkingMode = (options.overrideMode ?? sheet.exam.checkingMode) as CheckingMode;
  let absolutePath: string;
  try {
    // Pull the sheet from persistent storage if this serverless instance does not have it.
    absolutePath = await materializeStorageFile(sheet.filePath);
  } catch {
    throw new Error("ANSWER_SHEET_FILE_MISSING");
  }

  // Page count lets us validate / clamp the OCR page mapping.
  let pageCount = sheet.pageCount;
  if (pageCount == null && sheet.mimeType === "application/pdf") {
    pageCount = countPdfPages(await fs.readFile(absolutePath));
  } else if (pageCount == null && sheet.mimeType.startsWith("image/")) {
    pageCount = 1;
  }

  await prisma.answerSheet.update({ where: { id: sheet.id }, data: { status: "PROCESSING", pageCount } });

  try {
    const approvedQuestionIds = new Set(
      sheet.questionAnswers.filter((qa) => qa.evaluationResult?.examinerApproved).map((qa) => qa.questionId)
    );
    const targets = sheet.exam.questions.filter((q) => {
      if (options.onlyQuestionNumbers && !options.onlyQuestionNumbers.includes(q.questionNumber)) return false;
      if (!options.force && approvedQuestionIds.has(q.id)) return false;
      return true;
    });

    const skippedApproved = sheet.exam.questions.length - targets.length;
    const evaluatedQuestions = [];

    if (targets.length > 0) {
      // ONE vision call for all questions: yields the exact page + region of each answer.
      const batch = await extractAllQuestionsFromSheet({
        filePath: absolutePath,
        questions: targets.map((q) => ({ questionNumber: q.questionNumber, questionText: q.questionText })),
      });

      // The batch call can truncate long answers. If a labelled part of the question is missing
      // from the transcription, re-read affected questions concurrently and keep the fuller result.
      await Promise.all(
        targets.map(async (q) => {
          const expectedParts = detectParts(q.questionText);
          const got = batch.get(q.questionNumber);
          if (expectedParts.length < 2 || !got) return;
          const text = got.steps.map((s) => s.content).join(" ").toLowerCase();
          const missing = expectedParts.filter((p) => !text.includes(`(${p})`));
          if (missing.length === 0) return;
          const single = await extractHandwrittenSolution({
            imagePath: absolutePath,
            questionContext: q.questionText,
            questionNumber: q.questionNumber,
          });
          const singleText = single.steps.map((s) => s.content).join(" ").toLowerCase();
          const stillMissing = expectedParts.filter((p) => !singleText.includes(`(${p})`));
          if (stillMissing.length < missing.length) batch.set(q.questionNumber, single);
        })
      );

      // Run AI reasoning & verification in bounded parallel chunks to stay well under serverless timeouts,
      // then persist sequentially so SQLite transactions never contend.
      const CONCURRENCY = 4;
      const pipelineResults: Array<{
        q: (typeof targets)[number];
        pipelineRes: Awaited<ReturnType<typeof runFullEvaluationPipeline>>;
      }> = [];

      for (let i = 0; i < targets.length; i += CONCURRENCY) {
        const chunk = targets.slice(i, i + CONCURRENCY);
        const chunkResults = await Promise.all(
          chunk.map(async (q) => ({
            q,
            pipelineRes: await runFullEvaluationPipeline({
              imageAbsolutePath: absolutePath,
              questionText: q.questionText,
              expectedFormula: q.expectedFormula,
              expectedAnswer: q.expectedAnswer,
              maximumMarks: q.maximumMarks,
              subject: sheet.exam.subject,
              checkingMode,
              rubrics: q.rubrics.map((r) => ({
                criterionName: r.criterionName,
                maximumMarks: r.maximumMarks,
                expectedEvidence: r.expectedEvidence,
                description: r.description,
              })),
              preExtracted: batch.get(q.questionNumber),
              questionNumber: q.questionNumber,
              pageCount,
              negativeMarking: sheet.exam.negativeMarking,
              negativeMarkFraction: sheet.exam.negativeMarkFraction,
              roundingTolerance: sheet.exam.roundingTolerance,
            }),
          }))
        );
        pipelineResults.push(...chunkResults);
      }

      for (const { q, pipelineRes } of pipelineResults) {

        const existingQa = sheet.questionAnswers.find((qa) => qa.questionId === q.id);
        // An examiner's manual page correction survives re-evaluation.
        const keepExaminerPage = existingQa?.pageSource === "EXAMINER";
        const qaData = {
          pageNumber: keepExaminerPage ? existingQa!.pageNumber : pipelineRes.pageNumber,
          pageSource: keepExaminerPage ? "EXAMINER" : "OCR",
          boundingBoxJson: pipelineRes.questionBbox ? JSON.stringify(pipelineRes.questionBbox) : null,
          anchorText: pipelineRes.anchorText ?? null,
          extractedText: pipelineRes.steps.map((s) => s.content).join("\n"),
          extractedStepsJson: JSON.stringify(pipelineRes.steps),
          ocrConfidence: pipelineRes.ocrConfidence,
          croppedImagePath: pipelineRes.processedRelativePath,
        };

        const evaluation = await prisma.$transaction(async (tx) => {
          const qa = existingQa
            ? await tx.questionAnswer.update({ where: { id: existingQa.id }, data: qaData })
            : await tx.questionAnswer.create({ data: { answerSheetId: sheet.id, questionId: q.id, ...qaData } });

          // The audit trail of a previous evaluation is part of the record: only the AI output is replaced.
          await tx.evaluationResult.deleteMany({ where: { questionAnswerId: qa.id } });

          const reasons = pipelineRes.scoring.reviewReasons;
          return tx.evaluationResult.create({
            data: {
              questionAnswerId: qa.id,
              aiAwardedMarks: pipelineRes.scoring.awardedMarks,
              maximumMarks: pipelineRes.scoring.maximumMarks,
              checkingMode,
              aiConfidence: pipelineRes.analysis.confidence,
              evaluationExplanation: pipelineRes.analysis.summary_explanation,
              firstErrorStep: pipelineRes.analysis.first_error_step,
              sympyVerified: pipelineRes.mathVerification.sympy_verified,
              unitVerified: pipelineRes.mathVerification.unit_verified,
              requiresManualReview: pipelineRes.scoring.requiresManualReview,
              autoGraded: pipelineRes.autoGraded,
              status: pipelineRes.scoring.requiresManualReview ? "NEEDS_REVIEW" : "PENDING",
              examinerApproved: false,
              stepsAnalysisJson: JSON.stringify(pipelineRes.analysis.steps),
              verificationJson: JSON.stringify(pipelineRes.mathVerification),
              reviewReasonsJson: JSON.stringify([...reasons, ...pipelineRes.guardNotes]),
              criteria: {
                create: pipelineRes.scoring.scoredCriteria.map((c) => ({
                  criterionName: c.criterionName,
                  maximumMarks: c.maximumMarks,
                  awardedMarks: c.awardedMarks,
                  status: c.evidenceStatus,
                  explanation: c.explanation,
                })),
              },
              detectedErrors: {
                create: pipelineRes.analysis.detected_errors.map((e) => ({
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
            include: { criteria: true, detectedErrors: true },
          });
        }, TX_OPTIONS);

        evaluatedQuestions.push({ questionId: q.id, questionNumber: q.questionNumber, evaluation });
      }
    }

    const finalStatus = await sheetStatusFromQuestions(sheet.id);
    await prisma.answerSheet.update({ where: { id: sheet.id }, data: { status: finalStatus } });
    await prisma.studentExam.updateMany({
      where: { studentId: sheet.studentId, examId: sheet.examId },
      data: { status: finalStatus },
    });

    return { answerSheetId: sheet.id, checkingMode, evaluatedQuestions, skippedApproved };
  } catch (err) {
    // Never leave a sheet stuck in PROCESSING.
    await prisma.answerSheet.update({ where: { id: sheet.id }, data: { status: "UPLOADED" } }).catch(() => undefined);
    throw err;
  }
}

async function sheetStatusFromQuestions(sheetId: string): Promise<"EVALUATED" | "APPROVED"> {
  const qas = await prisma.questionAnswer.findMany({ where: { answerSheetId: sheetId }, include: { evaluationResult: true } });
  const allApproved = qas.length > 0 && qas.every((qa) => qa.evaluationResult?.examinerApproved);
  return allApproved ? "APPROVED" : "EVALUATED";
}


export interface SheetEvaluationOutcome {
  answerSheetId: string;
  ok: boolean;
  evaluatedQuestionsCount: number;
  error?: string;
}

function describeEvaluationError(err: unknown): string {
  const msg = err instanceof Error ? err.message : "";
  if (msg === "ANSWER_SHEET_FILE_MISSING") return "The uploaded file is no longer available. Please upload it again.";
  if (err instanceof Error && err.name === "GeminiUnavailableError") return err.message;
  return "AI evaluation failed for this sheet. Open it and press Re-evaluate to try again.";
}

/**
 * Evaluate several sheets concurrently (bounded) so a batch fits in one serverless request.
 * One failing sheet never fails the others; it stays UPLOADED and can be re-evaluated.
 */
export async function evaluateSheetsConcurrently(
  answerSheetIds: string[],
  mode?: CheckingMode,
  concurrency = 3
): Promise<SheetEvaluationOutcome[]> {
  const outcomes: SheetEvaluationOutcome[] = new Array(answerSheetIds.length);
  let next = 0;
  async function worker() {
    while (next < answerSheetIds.length) {
      const idx = next++;
      const id = answerSheetIds[idx];
      try {
        const result = await evaluateAnswerSheetById(id, mode);
        outcomes[idx] = { answerSheetId: id, ok: true, evaluatedQuestionsCount: result.evaluatedQuestions.length };
      } catch (err) {
        console.error(`Evaluation failed for sheet ${id}:`, err);
        outcomes[idx] = { answerSheetId: id, ok: false, evaluatedQuestionsCount: 0, error: describeEvaluationError(err) };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, answerSheetIds.length) }, worker));
  return outcomes;
}
