import type { AnalysisResult } from "./analyze";
import type { RubricSpec } from "./rubric";
import type { VerifyStepsResult } from "@/services/mathematics/client";

/** True when the deterministic engine proved every expected part equivalent to the reference. */
export function isFullyVerified(v: VerifyStepsResult): boolean {
  return (
    v.engine === "sympy" &&
    v.status === "VERIFIED" &&
    v.all_parts_verified &&
    v.arithmetic_ok &&
    v.parts.length > 0
  );
}

const REASONING_CATEGORIES = new Set(["CONCEPTUAL_ERROR", "FORMULA_ERROR"]);
const isUnitCriterion = (n: string) => /unit/i.test(n);
const isReasoningOnlyCriterion = (n: string) => /^(explanation|presentation|reasoning)$/i.test(n.trim());

export interface ReconcileOutcome {
  analysis: AnalysisResult;
  overridden: boolean;
  notes: string[];
}

/**
 * Guard against false partial deductions.
 *
 * When SymPy has verified EVERY sub-part ((a), (b), (c), (d)...) as equivalent to the reference and
 * the arithmetic is consistent, calculation / sign / unit / vector / diagram "errors" and PARTIAL or
 * MISSED result-criteria produced by the LLM are contradicted by deterministic evidence and removed.
 * The only deductions that survive are:
 *   - a HIGH-severity reasoning error (right number, invalid reasoning) -> NOT overridden, sent to
 *     manual review so an examiner decides;
 *   - the Units criterion when the unit check failed;
 *   - a criterion about explanation that is MISSED (no reasoning shown at all).
 */
export function reconcileWithVerification(
  analysis: AnalysisResult,
  verification: VerifyStepsResult,
  rubrics: RubricSpec[]
): ReconcileOutcome {
  if (analysis.manual_review_reason) return { analysis, overridden: false, notes: [] };

  // Numeric parts all verified, but some parts are qualitative (e.g. "explain why"): upgrade only the
  // verified parts' criteria and leave the AI's judgement of the written parts untouched.
  if (
    verification.engine === "sympy" &&
    verification.status === "PARTIAL" &&
    verification.arithmetic_ok
  ) {
    const okLabels = new Set(verification.parts.filter((p) => p.decided && p.verified).map((p) => p.label.toLowerCase()));
    let changed = false;
    const criteria = analysis.criteria_assessment.map((c) => {
      const m = c.criterionName.trim().toLowerCase().match(/^part \(([a-h])\)$/);
      if (m && okLabels.has(m[1]) && c.evidenceStatus !== "MET") {
        changed = true;
        return { ...c, evidenceStatus: "MET" as const, isPropagatedOnly: false, explanation: `Verified: part (${m[1]}) is mathematically equivalent to the reference.` };
      }
      return c;
    });
    return {
      overridden: changed,
      notes: changed ? ["Numeric parts verified by SymPy; matching deductions overridden."] : [],
      analysis: { ...analysis, criteria_assessment: criteria },
    };
  }

  if (!isFullyVerified(verification)) {
    return { analysis, overridden: false, notes: [] };
  }

  const surviving = analysis.detected_errors.filter(
    (e) => REASONING_CATEGORIES.has(e.error_category) && e.severity === "HIGH"
  );

  if (surviving.length > 0) {
    return {
      analysis: {
        ...analysis,
        notes: [
          ...(analysis.notes ?? []),
          "All parts verified numerically but a high-severity reasoning issue was reported - examiner to confirm.",
        ],
      },
      overridden: false,
      notes: ["Answer verified but reasoning flagged"],
    };
  }

  const removedErrors = analysis.detected_errors.length;
  const unitsFailed = !verification.unit_verified;

  const criteria = rubrics.map((r) => {
    const found = analysis.criteria_assessment.find(
      (c) => c.criterionName.trim().toLowerCase() === r.criterionName.trim().toLowerCase()
    );
    const llmStatus = found?.evidenceStatus ?? "MET";
    if (isUnitCriterion(r.criterionName) && unitsFailed && llmStatus !== "MET") {
      return found!;
    }
    if (isReasoningOnlyCriterion(r.criterionName) && llmStatus === "MISSED") {
      return found!;
    }
    return {
      criterionName: r.criterionName,
      evidenceStatus: "MET" as const,
      isPropagatedOnly: false,
      explanation:
        llmStatus === "MET" && found
          ? found.explanation
          : `Verified: all ${verification.parts.length} part(s) are mathematically equivalent to the reference answer.`,
    };
  });

  const partsLabel = verification.parts.map((p) => (p.label ? `(${p.label})` : "final answer")).join(", ");
  const overridden =
    removedErrors > 0 ||
    criteria.some(
      (c, i) => c.evidenceStatus !== (analysis.criteria_assessment.find((a) => a.criterionName.trim().toLowerCase() === rubrics[i].criterionName.trim().toLowerCase())?.evidenceStatus ?? "MET")
    ) ||
    analysis.steps.some((s) => s.status !== "correct");

  return {
    overridden,
    notes: overridden
      ? [`LLM deductions overridden: SymPy verified ${partsLabel} equivalent to the reference.`]
      : [],
    analysis: {
      ...analysis,
      first_error_step: null,
      primary_error_category: null,
      detected_errors: [],
      steps: analysis.steps.map((s) =>
        s.status === "unclear"
          ? s
          : { step: s.step, status: "correct" as const, explanation: s.status === "correct" ? s.explanation : "Verified correct." }
      ),
      criteria_assessment: criteria,
      confidence: Math.max(analysis.confidence, 0.9),
      summary_explanation: overridden
        ? `Every part (${partsLabel}) was independently verified by SymPy as equivalent to the reference answer; full credit awarded for the verified results.`
        : analysis.summary_explanation,
    },
  };
}
