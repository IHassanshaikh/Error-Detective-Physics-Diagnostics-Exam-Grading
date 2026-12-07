export type UserRole = "STUDENT" | "EXAMINER";

export type CheckingMode = "STRICT" | "BALANCED" | "LENIENT";

export type ErrorCategory =
  | "SIGN_ERROR"
  | "UNIT_ERROR"
  | "FORMULA_ERROR"
  | "CALCULATION_ERROR"
  | "VECTOR_ERROR"
  | "CONCEPTUAL_ERROR"
  | "DIAGRAM_ERROR";

export const ERROR_CATEGORY_LABELS: Record<ErrorCategory, string> = {
  SIGN_ERROR: "Sign Convention Error",
  UNIT_ERROR: "Unit / Dimensional Error",
  FORMULA_ERROR: "Formula Selection Error",
  CALCULATION_ERROR: "Calculation Error",
  VECTOR_ERROR: "Vector Direction Error",
  CONCEPTUAL_ERROR: "Conceptual Error",
  DIAGRAM_ERROR: "Diagram / FBD Error",
};

export interface BoundingBox {
  x: number; // normalized 0..1000 or percentage 0..100
  y: number;
  width: number;
  height: number;
}

export interface ExtractedStep {
  step: number;
  content: string;
  latex?: string;
  type: "formula" | "substitution" | "calculation" | "diagram" | "unit" | "final_answer" | "explanation";
  ocr_confidence: number;
  bbox?: BoundingBox;
}

export interface StepJudgment {
  step: number;
  status: "correct" | "incorrect" | "propagated_error" | "unclear";
  explanation: string;
  error_category?: ErrorCategory;
  correct_work?: string;
  sympy_check?: {
    verified: boolean;
    message: string;
  };
  unit_check?: {
    verified: boolean;
    expected_unit?: string;
    found_unit?: string;
    message: string;
  };
}

export interface ScoringPolicy {
  mode: CheckingMode;
  requireUnits: boolean;
  penalizeMissingSteps: boolean;
  allowAlternativeMethods: boolean;
  rewardPartialReasoning: boolean;
  penalizePresentationErrors: boolean;
  preventRepeatedDeductions: boolean;
  calculationPartialFactor: number;
  unitPartialFactor: number;
}

export interface CriterionEvidence {
  criterionName: string;
  maximumMarks: number;
  evidenceStatus: "MET" | "PARTIAL" | "MISSED";
  isPropagatedOnly?: boolean;
  explanation: string;
}

export interface ScoredCriterion extends CriterionEvidence {
  awardedMarks: number;
}
