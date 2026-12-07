import { describe, it, expect } from "vitest";
import { calculateDeterministicScore } from "../engine";
import type { CriterionEvidence } from "@/types";

const SAMPLE_CRITERIA: CriterionEvidence[] = [
  { criterionName: "Formula", maximumMarks: 2, evidenceStatus: "MET", explanation: "F = ma" },
  { criterionName: "Substitution", maximumMarks: 2, evidenceStatus: "MET", explanation: "10 = 2a" },
  { criterionName: "Calculation", maximumMarks: 2, evidenceStatus: "PARTIAL", explanation: "Arithmetic slip" },
  { criterionName: "Final Answer", maximumMarks: 2, evidenceStatus: "MISSED", isPropagatedOnly: true, explanation: "Wrong due to step 3" },
  { criterionName: "Units", maximumMarks: 1, evidenceStatus: "MISSED", explanation: "Missing unit" },
  { criterionName: "Explanation", maximumMarks: 1, evidenceStatus: "MET", explanation: "Clear layout" },
];

describe("Deterministic Scoring Engine", () => {
  it("scores STRICT mode without partial calculation or propagated forgiveness", () => {
    const res = calculateDeterministicScore({
      mode: "STRICT",
      criteria: SAMPLE_CRITERIA,
      ocrConfidence: 0.95,
      sympyVerified: false,
      aiConfidence: 0.92,
    });
    // Formula(2) + Substitution(2) + Calc(0) + Final(0) + Units(0) + Expl(1) = 5
    expect(res.awardedMarks).toBe(5);
    expect(res.maximumMarks).toBe(10);
  });

  it("scores BALANCED mode with partial credit and prevents repeated propagated deductions", () => {
    const res = calculateDeterministicScore({
      mode: "BALANCED",
      criteria: SAMPLE_CRITERIA,
      ocrConfidence: 0.95,
      sympyVerified: false,
      aiConfidence: 0.92,
    });
    // Formula(2) + Substitution(2) + Calc(1) + Final(1 propagated forgiveness) + Units(0) + Expl(1) = 7
    expect(res.awardedMarks).toBe(7);
  });

  it("scores LENIENT mode with higher partial credit and unit leniency", () => {
    const res = calculateDeterministicScore({
      mode: "LENIENT",
      criteria: SAMPLE_CRITERIA,
      ocrConfidence: 0.95,
      sympyVerified: false,
      aiConfidence: 0.92,
    });
    // Formula(2) + Substitution(2) + Calc(1.5) + Final(1) + Units(0.5) + Expl(1) = 8
    expect(res.awardedMarks).toBe(8);
  });

  it("flags manual review when OCR confidence is low", () => {
    const res = calculateDeterministicScore({
      mode: "BALANCED",
      criteria: SAMPLE_CRITERIA,
      ocrConfidence: 0.55,
      sympyVerified: true,
      aiConfidence: 0.9,
    });
    expect(res.requiresManualReview).toBe(true);
    expect(res.reviewReasons.some((r) => r.includes("OCR"))).toBe(true);
  });
});
