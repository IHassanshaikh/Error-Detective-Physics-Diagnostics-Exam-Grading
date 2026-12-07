import { describe, it, expect } from "vitest";
import { reconcileWithVerification, isFullyVerified } from "../reconcile";
import { buildDefaultRubric, detectParts, normalizeRubricToMax } from "../rubric";
import { calculateDeterministicScore } from "@/services/scoring/engine";
import type { AnalysisResult } from "../analyze";
import type { VerifyStepsResult } from "@/services/mathematics/client";

const parts = ["a", "b", "c", "d"].map((l) => ({
  label: l, expected: "x", student: "x", verified: true, decided: true, message: "ok",
}));

const verified: VerifyStepsResult = {
  engine: "sympy", status: "VERIFIED", sympy_verified: true, unit_verified: true,
  all_parts_verified: true, arithmetic_ok: true, parts, step_results: [],
};

const rubric = buildDefaultRubric({
  questionText: "(a) ... (b) ... (c) ... (d) ...",
  expectedAnswer: "(a) 3/8 (b) 1/2 (c) 1/4 (d) 1/3",
  maximumMarks: 10,
});

// An LLM that hallucinated deductions on a fully correct multi-part solution
const hallucinated: AnalysisResult = {
  first_error_step: 2,
  primary_error_category: "CALCULATION_ERROR",
  steps: [
    { step: 1, status: "correct", explanation: "" },
    { step: 2, status: "incorrect", explanation: "wrong", error_category: "CALCULATION_ERROR" },
    { step: 3, status: "propagated_error", explanation: "" },
  ],
  detected_errors: [
    { error_category: "CALCULATION_ERROR", step_number: 2, is_first_error: true, is_propagated: false,
      student_work: "(b) 1/2", correct_work: "0.5", explanation: "Should be decimal", severity: "MEDIUM" },
  ],
  criteria_assessment: rubric.map((r, i) => ({
    criterionName: r.criterionName,
    evidenceStatus: i === 1 ? "PARTIAL" : i === 2 ? "MISSED" : "MET",
    explanation: "deduction",
  })),
  summary_explanation: "Error found",
  confidence: 0.6,
  alternative_method_used: false,
};

describe("multi-part verification guard", () => {
  it("builds one criterion per part and sums to the question maximum", () => {
    expect(detectParts("(a) x (b) y (c) z (d) w")).toEqual(["a", "b", "c", "d"]);
    expect(rubric.map((r) => r.criterionName)).toEqual(["Part (a)", "Part (b)", "Part (c)", "Part (d)", "Method & Reasoning"]);
    expect(rubric.reduce((s, r) => s + r.maximumMarks, 0)).toBe(10);
  });

  it("awards FULL marks when every part is verified, removing hallucinated errors", () => {
    expect(isFullyVerified(verified)).toBe(true);
    const out = reconcileWithVerification(hallucinated, verified, rubric);
    expect(out.overridden).toBe(true);
    expect(out.analysis.detected_errors).toHaveLength(0);
    expect(out.analysis.first_error_step).toBeNull();
    expect(out.analysis.steps.every((s) => s.status === "correct")).toBe(true);

    const score = calculateDeterministicScore({
      mode: "BALANCED",
      criteria: out.analysis.criteria_assessment.map((c) => ({
        ...c, maximumMarks: rubric.find((r) => r.criterionName === c.criterionName)!.maximumMarks,
      })),
      ocrConfidence: 0.95, sympyVerified: true, verificationStatus: "VERIFIED", aiConfidence: out.analysis.confidence,
    });
    expect(score.awardedMarks).toBe(10);
    expect(score.requiresManualReview).toBe(false);
  });

  it("does NOT override when one part failed verification", () => {
    const bad = { ...verified, status: "MISMATCH" as const, sympy_verified: false, all_parts_verified: false,
      parts: parts.map((p, i) => (i === 1 ? { ...p, verified: false } : p)) };
    const out = reconcileWithVerification(hallucinated, bad, rubric);
    expect(out.overridden).toBe(false);
    expect(out.analysis.detected_errors).toHaveLength(1);
  });

  it("never overrides when the verification engine was unavailable", () => {
    const off: VerifyStepsResult = { ...verified, engine: "unavailable", status: "UNAVAILABLE", sympy_verified: false, all_parts_verified: false, parts: [] };
    expect(reconcileWithVerification(hallucinated, off, rubric).overridden).toBe(false);
  });

  it("keeps a HIGH severity reasoning error for the examiner instead of silently overriding", () => {
    const reasoning: AnalysisResult = {
      ...hallucinated,
      detected_errors: [{ ...hallucinated.detected_errors[0], error_category: "CONCEPTUAL_ERROR", severity: "HIGH" }],
    };
    const out = reconcileWithVerification(reasoning, verified, rubric);
    expect(out.overridden).toBe(false);
    expect(out.analysis.notes?.join(" ")).toMatch(/examiner to confirm/);
  });

  it("keeps a failed Units criterion", () => {
    const unitRubric = buildDefaultRubric({ questionText: "Find a", expectedAnswer: "5 m/s^2", maximumMarks: 10 });
    expect(unitRubric.some((r) => r.criterionName === "Units")).toBe(true);
    const analysis: AnalysisResult = {
      ...hallucinated, detected_errors: [],
      criteria_assessment: unitRubric.map((r) => ({
        criterionName: r.criterionName, evidenceStatus: r.criterionName === "Units" ? "MISSED" : "PARTIAL", explanation: "",
      })),
    };
    const out = reconcileWithVerification(analysis, { ...verified, unit_verified: false, parts: parts.slice(0, 1) }, unitRubric);
    const byName = Object.fromEntries(out.analysis.criteria_assessment.map((c) => [c.criterionName, c.evidenceStatus]));
    expect(byName["Units"]).toBe("MISSED");
    expect(byName["Final Answer"]).toBe("MET");
  });
});

describe("rubric helpers", () => {
  it("scales a rubric to the question maximum", () => {
    const scaled = normalizeRubricToMax(
      [{ criterionName: "A", maximumMarks: 2, expectedEvidence: "", description: "" }, { criterionName: "B", maximumMarks: 2, expectedEvidence: "", description: "" }],
      15
    );
    expect(scaled.reduce((s, r) => s + r.maximumMarks, 0)).toBe(15);
  });

  it("omits Units for unitless answers (e.g. probabilities)", () => {
    const r = buildDefaultRubric({ questionText: "Find P(A)", expectedAnswer: "3/8", maximumMarks: 6 });
    expect(r.some((c) => c.criterionName === "Units")).toBe(false);
    expect(r.reduce((s, c) => s + c.maximumMarks, 0)).toBe(6);
  });
});

describe("scoring guard rails", () => {
  it("never gives free marks to criteria the AI skipped, and flags the sheet", () => {
    const res = calculateDeterministicScore({
      mode: "BALANCED",
      criteria: [{ criterionName: "X", maximumMarks: 4, evidenceStatus: "PARTIAL", explanation: "" }],
      ocrConfidence: 0.95, sympyVerified: true, verificationStatus: "VERIFIED", aiConfidence: 0.9,
      unassessedCriteria: ["X"],
    });
    expect(res.requiresManualReview).toBe(true);
  });

  it("not-auto-graded answers score 0 and require review", () => {
    const res = calculateDeterministicScore({
      mode: "BALANCED",
      criteria: [{ criterionName: "X", maximumMarks: 4, evidenceStatus: "MISSED", explanation: "" }],
      ocrConfidence: 0.2, sympyVerified: false, aiConfidence: 0, manualReviewReason: "AI grading is not configured",
    });
    expect(res.awardedMarks).toBe(0);
    expect(res.requiresManualReview).toBe(true);
  });
});

describe("mark distribution", () => {
  it("always sums exactly to the question maximum, even for small marks", () => {
    for (const total of [4, 5, 6, 7.5, 10, 15, 30]) {
      for (const n of [2, 3, 4, 5]) {
        const r = buildDefaultRubric({
          questionText: Array.from({ length: n }, (_, i) => `(${String.fromCharCode(97 + i)}) x`).join(" "),
          expectedAnswer: "",
          maximumMarks: total,
        });
        expect(r.reduce((s, c) => s + c.maximumMarks, 0)).toBe(total);
      }
    }
  });
});
