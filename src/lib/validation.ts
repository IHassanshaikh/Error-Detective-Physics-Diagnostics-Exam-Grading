import { z } from "zod";

export const registerSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().email("Invalid email address").toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  role: z.enum(["STUDENT", "EXAMINER"]),
  rollNumber: z.string().max(40).optional(),
  gradeLevel: z.string().max(40).optional(),
  department: z.string().max(80).optional(),
  institution: z.string().max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().email("Invalid email address").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export const checkingModeSchema = z.enum(["STRICT", "BALANCED", "LENIENT"]);

export const errorCategorySchema = z.enum([
  "SIGN_ERROR",
  "UNIT_ERROR",
  "FORMULA_ERROR",
  "CALCULATION_ERROR",
  "VECTOR_ERROR",
  "CONCEPTUAL_ERROR",
  "DIAGRAM_ERROR",
]);

export const boundingBoxSchema = z.object({
  x: z.coerce.number().transform((v) => Math.min(100, Math.max(0, v > 100 ? v / 10 : v))),
  y: z.coerce.number().transform((v) => Math.min(100, Math.max(0, v > 100 ? v / 10 : v))),
  width: z.coerce.number().transform((v) => Math.min(100, Math.max(0, v > 100 ? v / 10 : v))),
  height: z.coerce.number().transform((v) => Math.min(100, Math.max(0, v > 100 ? v / 10 : v))),
});

const STEP_TYPE_VALUES = new Set([
  "formula",
  "substitution",
  "calculation",
  "diagram",
  "unit",
  "final_answer",
  "explanation",
]);

export const extractedStepSchema = z.object({
  step: z.coerce.number().int().positive(),
  content: z.string().min(1),
  latex: z.string().nullish().transform((v) => v ?? undefined),
  type: z
    .string()
    .default("calculation")
    .transform((t) => {
      const low = t.toLowerCase();
      if (STEP_TYPE_VALUES.has(low)) {
        return low as
          | "formula"
          | "substitution"
          | "calculation"
          | "diagram"
          | "unit"
          | "final_answer"
          | "explanation";
      }
      if (low.includes("form") || low.includes("eq")) return "formula";
      if (low.includes("sub")) return "substitution";
      if (low.includes("final") || low.includes("ans")) return "final_answer";
      if (low.includes("unit")) return "unit";
      if (low.includes("diag")) return "diagram";
      if (low.includes("exp") || low.includes("reason") || low.includes("given")) return "explanation";
      return "calculation";
    }),
  ocr_confidence: z.coerce.number().min(0).max(1).default(0.9),
  bbox: boundingBoxSchema.nullish().transform((v) => v ?? undefined),
});

export const extractionOutputSchema = z.object({
  question_number: z.coerce.number().int().positive().default(1),
  page_number: z.coerce.number().int().positive().default(1),
  anchor_text: z.string().nullish().transform((x) => x ?? undefined),
  question_bbox: boundingBoxSchema.nullish().transform((x) => x ?? undefined),
  steps: z.array(extractedStepSchema).min(1),
  raw_text: z.string().nullish().transform((v) => v ?? ""),
  overall_ocr_confidence: z.coerce.number().min(0).max(1).default(0.9),
  has_diagram: z.boolean().nullish().transform((v) => Boolean(v)),
});

export const batchExtractionOutputSchema = z.object({
  questions: z.array(extractionOutputSchema).min(1),
});

const ERROR_CAT_VALUES = new Set([
  "SIGN_ERROR",
  "UNIT_ERROR",
  "FORMULA_ERROR",
  "CALCULATION_ERROR",
  "VECTOR_ERROR",
  "CONCEPTUAL_ERROR",
  "DIAGRAM_ERROR",
]);

function normalizeErrorCategory(val: unknown) {
  const s = String(val ?? "").toUpperCase();
  if (ERROR_CAT_VALUES.has(s)) {
    return s as
      | "SIGN_ERROR"
      | "UNIT_ERROR"
      | "FORMULA_ERROR"
      | "CALCULATION_ERROR"
      | "VECTOR_ERROR"
      | "CONCEPTUAL_ERROR"
      | "DIAGRAM_ERROR";
  }
  if (s.includes("SIGN")) return "SIGN_ERROR" as const;
  if (s.includes("UNIT")) return "UNIT_ERROR" as const;
  if (s.includes("FORM")) return "FORMULA_ERROR" as const;
  if (s.includes("VEC")) return "VECTOR_ERROR" as const;
  if (s.includes("DIAG")) return "DIAGRAM_ERROR" as const;
  if (s.includes("CONCEPT")) return "CONCEPTUAL_ERROR" as const;
  return "CALCULATION_ERROR" as const;
}

export const aiAnalysisOutputSchema = z.object({
  first_error_step: z.coerce.number().int().positive().nullable().default(null),
  primary_error_category: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v ? normalizeErrorCategory(v) : null)),
  steps: z.array(
    z.object({
      step: z.coerce.number().int().positive(),
      status: z.enum(["correct", "incorrect", "propagated_error", "unclear"]).catch("correct"),
      explanation: z.string().default(""),
      error_category: z
        .string()
        .nullish()
        .transform((v) => (v ? normalizeErrorCategory(v) : undefined)),
      correct_work: z.string().nullish().transform((v) => v ?? undefined),
    })
  ),
  detected_errors: z
    .array(
      z.object({
        error_category: z.string().transform((v) => normalizeErrorCategory(v)),
        step_number: z.coerce.number().int().positive(),
        is_first_error: z.boolean().default(true),
        is_propagated: z.boolean().default(false),
        student_work: z.string().default(""),
        correct_work: z.string().default(""),
        explanation: z.string().default(""),
        severity: z.enum(["LOW", "MEDIUM", "HIGH"]).catch("MEDIUM"),
      })
    )
    .default([]),
  criteria_assessment: z
    .array(
      z.object({
        criterionName: z.string(),
        evidenceStatus: z.enum(["MET", "PARTIAL", "MISSED"]).catch("MET"),
        isPropagatedOnly: z.boolean().nullish().transform((v) => Boolean(v)),
        explanation: z.string().default(""),
      })
    )
    .default([]),
  summary_explanation: z.string().default("Evaluated against rubric."),
  confidence: z.coerce.number().min(0).max(1).default(0.9),
  alternative_method_used: z.boolean().nullish().transform((v) => Boolean(v)),
});

export const createExamSchema = z.object({
  title: z.string().min(3).max(150),
  subject: z.string().min(2).max(100).default("General"),
  batch: z.string().max(60).optional(),
  description: z.string().max(1000).optional(),
  examDate: z.string().optional(),
  totalMarks: z.number().positive().max(1000),
  checkingMode: checkingModeSchema.default("BALANCED"),
  negativeMarking: z.boolean().default(false),
  negativeMarkFraction: z.number().min(0).max(1).default(0.25),
  roundingTolerance: z.number().min(0).max(0.2).default(0.02),
});

export const createQuestionSchema = z.object({
  examId: z.string().min(1),
  questionNumber: z.number().int().positive(),
  questionText: z.string().min(5),
  maximumMarks: z.number().positive(),
  expectedAnswer: z.string().default(""),
  expectedFormula: z.string().default(""),
  expectedSteps: z.array(z.string()).default([]),
  alternativeMethods: z.array(z.string()).default([]),
  topic: z.string().default("General"),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
  rubrics: z
    .array(
      z.object({
        criterionName: z.string().min(1),
        description: z.string().min(1),
        maximumMarks: z.number().positive(),
        expectedEvidence: z.string().min(1),
      })
    )
    .optional(),
});

export const approveEvaluationSchema = z.object({
  evaluationId: z.string().min(1),
  adjustedMarks: z.number().finite().min(0).optional(),
  comment: z.string().max(1000).optional(),
  approve: z.boolean().default(true),
});

export const extractedQuestionItemSchema = z.object({
  questionNumber: z.number().int().positive(),
  questionText: z.string().min(1),
  maximumMarks: z.number().positive().nullable(),
  marksFoundInSheet: z.boolean().default(false),
  expectedFormula: z.string().default(""),
  expectedAnswer: z.string().default(""),
  topic: z.string().default("General"),
});

export const extractedQuestionPaperSchema = z.object({
  questions: z.array(extractedQuestionItemSchema).min(1),
  detectedTotalMarks: z.number().positive().nullable().default(null),
});
