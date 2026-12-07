import type {
  CheckingMode,
  CriterionEvidence,
  ScoredCriterion,
  ScoringPolicy,
} from "@/types";

export const CHECKING_POLICIES: Record<CheckingMode, ScoringPolicy> = {
  STRICT: {
    mode: "STRICT",
    requireUnits: true,
    penalizeMissingSteps: true,
    allowAlternativeMethods: true,
    rewardPartialReasoning: false,
    penalizePresentationErrors: true,
    preventRepeatedDeductions: false,
    calculationPartialFactor: 0.0,
    unitPartialFactor: 0.0,
  },
  BALANCED: {
    mode: "BALANCED",
    requireUnits: true,
    penalizeMissingSteps: false,
    allowAlternativeMethods: true,
    rewardPartialReasoning: true,
    penalizePresentationErrors: false,
    preventRepeatedDeductions: true,
    calculationPartialFactor: 0.5,
    unitPartialFactor: 0.0,
  },
  LENIENT: {
    mode: "LENIENT",
    requireUnits: false,
    penalizeMissingSteps: false,
    allowAlternativeMethods: true,
    rewardPartialReasoning: true,
    penalizePresentationErrors: false,
    preventRepeatedDeductions: true,
    calculationPartialFactor: 0.75,
    unitPartialFactor: 0.5,
  },
};

export interface ScoreCalculationInput {
  mode: CheckingMode;
  criteria: CriterionEvidence[];
  negativeMarking?: boolean;
  negativeMarkFraction?: number;
  ocrConfidence: number;
  sympyVerified: boolean;
  aiConfidence: number;
  alternativeMethodUsed?: boolean;
  /** Deterministic verification outcome; refines the manual-review rules. */
  verificationStatus?: "VERIFIED" | "PARTIAL" | "MISMATCH" | "UNVERIFIABLE" | "NO_REFERENCE" | "UNAVAILABLE";
  /** Rubric criteria the AI did not assess (never silently awarded). */
  unassessedCriteria?: string[];
  /** Guard-rail notes from the analysis stage. */
  extraReviewReasons?: string[];
  /** When set, the answer could not be auto-graded: 0 marks + mandatory manual review. */
  manualReviewReason?: string;
}

export interface ScoreCalculationResult {
  policy: ScoringPolicy;
  scoredCriteria: ScoredCriterion[];
  awardedMarks: number;
  maximumMarks: number;
  requiresManualReview: boolean;
  reviewReasons: string[];
}

function roundQuarter(n: number): number {
  return Math.round(n * 4) / 4;
}

/**
 * Deterministic scoring engine:
 * Takes criterion-level evidence + checking mode policy and produces exact marks.
 * Never depends on LLM arithmetic for final marks.
 */
export function calculateDeterministicScore(
  input: ScoreCalculationInput
): ScoreCalculationResult {
  const policy = CHECKING_POLICIES[input.mode];
  const scoredCriteria: ScoredCriterion[] = [];

  if (input.manualReviewReason) {
    const zeroed = input.criteria.map((c) => ({ ...c, awardedMarks: 0 }));
    return {
      policy,
      scoredCriteria: zeroed,
      awardedMarks: 0,
      maximumMarks: zeroed.reduce((a, c) => a + c.maximumMarks, 0),
      requiresManualReview: true,
      reviewReasons: [`Not auto-graded: ${input.manualReviewReason}`],
    };
  }

  for (const item of input.criteria) {
    const nameLower = item.criterionName.toLowerCase();
    let awarded = 0;

    if (item.evidenceStatus === "MET") {
      awarded = item.maximumMarks;
    } else if (item.isPropagatedOnly && policy.preventRepeatedDeductions) {
      // Avoid repeatedly penalizing a student for one upstream mistake; never award less than partial calc factor
      const propFactor =
        item.evidenceStatus === "PARTIAL" && nameLower.includes("calc")
          ? Math.max(0.5, policy.calculationPartialFactor)
          : 0.5;
      awarded = policy.rewardPartialReasoning
        ? roundQuarter(item.maximumMarks * propFactor)
        : 0;
    } else if (item.evidenceStatus === "PARTIAL") {
      if (nameLower.includes("calc")) {
        awarded = roundQuarter(item.maximumMarks * policy.calculationPartialFactor);
      } else if (nameLower.includes("unit")) {
        awarded = roundQuarter(item.maximumMarks * policy.unitPartialFactor);
      } else {
        awarded = policy.rewardPartialReasoning
          ? roundQuarter(item.maximumMarks * 0.5)
          : 0;
      }
    } else {
      // MISSED
      if (nameLower.includes("unit") && !policy.requireUnits) {
        awarded = roundQuarter(item.maximumMarks * policy.unitPartialFactor);
      } else {
        awarded = 0;
      }
    }

    scoredCriteria.push({
      ...item,
      awardedMarks: Math.min(item.maximumMarks, Math.max(0, awarded)),
    });
  }

  const maximumMarks = scoredCriteria.reduce((acc, c) => acc + c.maximumMarks, 0);
  let awardedMarks = scoredCriteria.reduce((acc, c) => acc + c.awardedMarks, 0);

  // Negative marking only applies to a wholly wrong answer (zero credit) - and is NOT clamped to 0.
  let floor = 0;
  if (input.negativeMarking && awardedMarks === 0 && maximumMarks > 0) {
    const penalty = roundQuarter(maximumMarks * (input.negativeMarkFraction ?? 0.25));
    awardedMarks = -penalty;
    floor = -penalty;
  }

  awardedMarks = roundQuarter(Math.min(maximumMarks, Math.max(floor, awardedMarks)));

  const reviewReasons: string[] = [];
  if (input.ocrConfidence < 0.72) {
    reviewReasons.push(`Low handwriting OCR confidence (${Math.round(input.ocrConfidence * 100)}%)`);
  }
  const status = input.verificationStatus ?? (input.sympyVerified ? "VERIFIED" : "MISMATCH");
  if (awardedMarks === maximumMarks && (status === "MISMATCH" || status === "UNVERIFIABLE")) {
    reviewReasons.push("Full marks suggested although the symbolic verification did not confirm the reference answer");
  }
  if (status === "UNAVAILABLE") {
    reviewReasons.push("Math verification engine unavailable - result is AI-judged only");
  }
  if (input.aiConfidence < 0.75) {
    reviewReasons.push(`Uncertain reasoning (${Math.round(input.aiConfidence * 100)}%)`);
  }
  if (input.alternativeMethodUsed) {
    reviewReasons.push("Student used an alternative solution method");
  }
  if (input.unassessedCriteria && input.unassessedCriteria.length > 0) {
    reviewReasons.push(`Rubric criteria not assessed by the AI: ${input.unassessedCriteria.join(", ")}`);
  }
  for (const note of input.extraReviewReasons ?? []) reviewReasons.push(note);

  return {
    policy,
    scoredCriteria,
    awardedMarks,
    maximumMarks,
    requiresManualReview: reviewReasons.length > 0,
    reviewReasons,
  };
}
