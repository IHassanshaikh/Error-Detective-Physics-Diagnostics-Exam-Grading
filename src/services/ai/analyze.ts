import { GoogleGenAI } from "@google/genai";
import { aiAnalysisOutputSchema } from "@/lib/validation";
import { generateWithGeminiFallback, parseGeminiJson } from "./geminiHelper";
import type { ExtractedStep, ErrorCategory } from "@/types";
import type { VerifyStepsResult } from "@/services/mathematics/client";
import type { RubricSpec } from "./rubric";

export type { RubricSpec } from "./rubric";

export interface AnalysisResult {
  first_error_step: number | null;
  primary_error_category: ErrorCategory | null;
  steps: Array<{
    step: number;
    status: "correct" | "incorrect" | "propagated_error" | "unclear";
    explanation: string;
    error_category?: ErrorCategory;
    correct_work?: string;
  }>;
  detected_errors: Array<{
    error_category: ErrorCategory;
    step_number: number;
    is_first_error: boolean;
    is_propagated: boolean;
    student_work: string;
    correct_work: string;
    explanation: string;
    severity: "LOW" | "MEDIUM" | "HIGH";
  }>;
  criteria_assessment: Array<{
    criterionName: string;
    evidenceStatus: "MET" | "PARTIAL" | "MISSED";
    isPropagatedOnly?: boolean;
    explanation: string;
  }>;
  summary_explanation: string;
  confidence: number;
  alternative_method_used: boolean;
  /** When set the solution could NOT be auto-graded; marks must be entered by an examiner. */
  manual_review_reason?: string;
  /** Guard-rail notes (e.g. ungrounded error claims removed); surfaced as review reasons. */
  notes?: string[];
}

/** @deprecated kept for older imports */
export type PhysicsAnalysisResult = AnalysisResult;

export function buildManualReviewAnalysis(
  steps: ExtractedStep[],
  rubrics: RubricSpec[],
  reason: string
): AnalysisResult {
  return {
    first_error_step: null,
    primary_error_category: null,
    steps: steps.map((s) => ({
      step: s.step,
      status: "unclear",
      explanation: "Not auto-graded — requires examiner review.",
    })),
    detected_errors: [],
    criteria_assessment: rubrics.map((r) => ({
      criterionName: r.criterionName,
      evidenceStatus: "MISSED" as const,
      explanation: `Not auto-graded: ${reason}`,
    })),
    summary_explanation: `This answer was not auto-graded (${reason}). Please review the original sheet and enter marks manually.`,
    confidence: 0,
    alternative_method_used: false,
    manual_review_reason: reason,
  };
}

function verificationDigest(v: VerifyStepsResult) {
  return {
    engine: v.engine,
    overall_status: v.status,
    all_parts_verified_equivalent_to_reference: v.all_parts_verified,
    arithmetic_consistent: v.arithmetic_ok,
    unit_check_passed: v.unit_verified,
    parts: v.parts.map((p) => ({
      part: p.label || "final",
      reference: p.expected,
      student: p.student,
      equivalent: p.verified,
      note: p.message,
    })),
    arithmetic_issues: v.step_results.filter((s) => s.checked && !s.verified).map((s) => ({ step: s.step, issue: s.message })),
  };
}

const norm = (t: string) => t.toLowerCase().replace(/[\s\\${}]/g, "");

/** Remove error claims that do not point at real student work (LLM hallucination guard). */
function dropUngroundedErrors(analysis: AnalysisResult, steps: ExtractedStep[]): AnalysisResult {
  const stepNumbers = new Set(steps.map((s) => s.step));
  const corpus = norm(steps.map((s) => `${s.content} ${s.latex ?? ""}`).join(" "));
  const removed: string[] = [];

  const kept = analysis.detected_errors.filter((e) => {
    if (!stepNumbers.has(e.step_number)) {
      removed.push(`Step ${e.step_number} does not exist`);
      return false;
    }
    const quote = norm(e.student_work ?? "");
    if (quote.length >= 4 && !corpus.includes(quote)) {
      const tokens = (e.student_work ?? "").split(/[\s=+\-*/()]+/).map(norm).filter((t) => t.length > 0);
      const hit = tokens.filter((t) => corpus.includes(t)).length;
      if (tokens.length === 0 || hit / tokens.length < 0.5) {
        removed.push(`Quoted work not found on sheet (step ${e.step_number})`);
        return false;
      }
    }
    return true;
  });

  if (removed.length === 0) return analysis;
  const keptSteps = new Set(kept.map((e) => e.step_number));
  const sortedKept = [...kept].sort((a, b) => a.step_number - b.step_number);
  const firstErrorEntry = sortedKept.find((e) => e.is_first_error) ?? sortedKept[0] ?? null;
  return {
    ...analysis,
    detected_errors: kept,
    first_error_step: firstErrorEntry ? firstErrorEntry.step_number : null,
    primary_error_category: firstErrorEntry ? firstErrorEntry.error_category : null,
    steps: analysis.steps.map((s) =>
      s.status !== "correct" && !keptSteps.has(s.step)
        ? { ...s, status: "unclear" as const }
        : s
    ),
    notes: [...(analysis.notes ?? []), `Removed ${removed.length} ungrounded error claim(s): ${removed.join("; ")}`],
  };
}

export async function analyzeSolution(params: {
  questionText: string;
  expectedFormula: string;
  expectedAnswer: string;
  subject?: string;
  steps: ExtractedStep[];
  mathVerification: VerifyStepsResult;
  rubrics: RubricSpec[];
  checkingMode?: string;
}): Promise<AnalysisResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return buildManualReviewAnalysis(params.steps, params.rubrics, "AI grading is not configured (GEMINI_API_KEY missing)");
  }

  const firstContent = params.steps[0]?.content ?? "";
  if (firstContent.startsWith("Manual review required:")) {
    return buildManualReviewAnalysis(
      params.steps,
      params.rubrics,
      firstContent.replace("Manual review required:", "").trim()
    );
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const verification = verificationDigest(params.mathVerification);
    const prompt = `You are a rigorous but FAIR examiner for ${params.subject || "science and mathematics"} (physics, mathematics, statistics & probability).
Grade ONLY what the student actually wrote. Never invent errors, never invent student work.

QUESTION:
${params.questionText}

REFERENCE FORMULA/METHOD (optional guide, other valid methods are allowed): ${params.expectedFormula || "not specified"}
REFERENCE ANSWER (may be multi-part): ${params.expectedAnswer || "not specified - solve the question independently"}

INDEPENDENT SYMPY/PINT VERIFICATION (deterministic, computed outside the LLM):
${JSON.stringify(verification)}

MARKING RUBRIC (assess EVERY criterion; use criterionName exactly as written):
${JSON.stringify(params.rubrics)}

STUDENT STEPS (as transcribed by OCR):
${JSON.stringify(params.steps.map((s) => ({ step: s.step, type: s.type, content: s.content, latex: s.latex })))}

GRADING RULES
1. Solve the problem yourself first, part by part when it has sub-parts (a), (b), (c)...
2. Treat the verification block as ground truth for NUMERIC EQUIVALENCE. If every part is "equivalent": true and arithmetic is consistent, the final results are correct. Then mark all calculation/result criteria "MET" and report no calculation, sign, unit or formula error unless the written reasoning is itself invalid (e.g. a wrong theorem that happens to give the right number). Do not deduct for: fraction vs decimal vs percentage, rounding within tolerance, notation or ordering differences, a different valid method, skipped trivial algebra, or untidy layout.
3. If a part is "equivalent": false, judge ONLY that part (and its criterion). Other verified parts keep full credit. Never spread one part's mistake onto the other parts.
4. Multi-part questions: assess each part independently; one part's error must not reduce another part's criterion. Mark a downstream consequence of an earlier mistake as "propagated_error" with "isPropagatedOnly": true.
5. Every entry in "detected_errors" MUST quote the exact student text in "student_work" and reference an existing step number. If you cannot quote it, it is not an error.
6. Classify genuine errors with exactly one of: SIGN_ERROR | UNIT_ERROR | FORMULA_ERROR | CALCULATION_ERROR | VECTOR_ERROR | CONCEPTUAL_ERROR | DIAGRAM_ERROR. For probability/statistics use CONCEPTUAL_ERROR (wrong rule/independence assumption), FORMULA_ERROR (wrong formula) or CALCULATION_ERROR.
7. If the student's work is fully correct: every step "correct", "first_error_step": null, "detected_errors": [], every criterion "MET".
8. Be honest about uncertainty: use a low "confidence" (< 0.6) only when the transcription is unclear.

Return ONLY valid JSON:
{
  "first_error_step": number | null,
  "primary_error_category": "CALCULATION_ERROR" | null,
  "steps": [{ "step": 1, "status": "correct | incorrect | propagated_error | unclear", "explanation": "...", "error_category": optional, "correct_work": optional }],
  "detected_errors": [{ "error_category": "...", "step_number": 1, "is_first_error": true, "is_propagated": false, "student_work": "exact quote", "correct_work": "...", "explanation": "...", "severity": "LOW | MEDIUM | HIGH" }],
  "criteria_assessment": [{ "criterionName": "exact name", "evidenceStatus": "MET | PARTIAL | MISSED", "isPropagatedOnly": false, "explanation": "..." }],
  "summary_explanation": "2-3 sentence summary",
  "confidence": 0.0-1.0,
  "alternative_method_used": false
}`;

    const response = await generateWithGeminiFallback(ai, {
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json", temperature: 0 },
    });

    const parsed = aiAnalysisOutputSchema.safeParse(parseGeminiJson(response.text ?? "{}"));
    if (!parsed.success) {
      console.error("Analysis Zod mismatch:", parsed.error.flatten());
      return buildManualReviewAnalysis(params.steps, params.rubrics, "AI reasoning output failed validation");
    }
    return dropUngroundedErrors(parsed.data, params.steps);
  } catch (err) {
    console.error("Gemini reasoning error:", err);
    return buildManualReviewAnalysis(
      params.steps,
      params.rubrics,
      err instanceof Error ? err.message : "Reasoning API error"
    );
  }
}

/** @deprecated use analyzeSolution */
export const analyzePhysicsSolution = analyzeSolution;
