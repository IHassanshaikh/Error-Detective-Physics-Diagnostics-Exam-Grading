import { z } from "zod";

export async function parseJsonBody<T = unknown>(
  req: Request
): Promise<{ ok: true; data: T } | { ok: false }> {
  try {
    const data = (await req.json()) as T;
    if (data === null || typeof data !== "object") {
      return { ok: false };
    }
    return { ok: true, data };
  } catch {
    return { ok: false };
  }
}

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Invalid email address").toLowerCase(),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  role: z.enum(["STUDENT", "EXAMINER"]),
  rollNumber: z.string().trim().max(40).optional(),
  gradeLevel: z.string().trim().max(40).optional(),
  department: z.string().trim().max(80).optional(),
  institution: z.string().trim().max(120).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Invalid email address").toLowerCase(),
  password: z.string().min(1, "Password is required").max(128),
});

export const checkingModeSchema = z.enum(["STRICT", "BALANCED", "LENIENT"]);
export const examStatusSchema = z.enum(["DRAFT", "ACTIVE", "COMPLETED"]);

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
  x: z.coerce.number().transform((v) => Math.min(100, Math.max(0, v > 120 ? v / 10 : v))),
  y: z.coerce.number().transform((v) => Math.min(100, Math.max(0, v > 120 ? v / 10 : v))),
  width: z.coerce.number().transform((v) => Math.min(100, Math.max(0, v > 120 ? v / 10 : v))),
  height: z.coerce.number().transform((v) => Math.min(100, Math.max(0, v > 120 ? v / 10 : v))),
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
  const s = String(val ?? "").trim().toUpperCase();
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

function normalizeNullableCategory(val: string | null | undefined) {
  if (!val) return null;
  const trimmed = val.trim().toLowerCase();
  if (!trimmed || trimmed === "none" || trimmed === "null" || trimmed === "n/a") return null;
  return normalizeErrorCategory(val);
}

export const aiAnalysisOutputSchema = z.object({
  first_error_step: z.coerce.number().int().positive().nullable().default(null),
  primary_error_category: z
    .string()
    .nullable()
    .optional()
    .transform((v) => normalizeNullableCategory(v)),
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
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(150),
  subject: z.string().trim().min(2, "Subject must be at least 2 characters").max(100).default("General"),
  batch: z.string().trim().max(60).optional(),
  description: z.string().trim().max(1000).optional(),
  examDate: z
    .string()
    .optional()
    .refine((v) => !v || !Number.isNaN(Date.parse(v)), "Invalid exam date"),
  totalMarks: z.number().finite().positive().max(1000),
  checkingMode: checkingModeSchema.default("BALANCED"),
  negativeMarking: z.boolean().default(false),
  negativeMarkFraction: z.number().finite().min(0).max(1).default(0.25),
  roundingTolerance: z.number().finite().min(0).max(0.2).default(0.02),
});

export const updateExamSchema = z.object({
  title: z.string().trim().min(3).max(150).optional(),
  subject: z.string().trim().min(2).max(100).optional(),
  batch: z.string().trim().max(60).nullable().optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  totalMarks: z.number().finite().positive().max(1000).optional(),
  checkingMode: checkingModeSchema.optional(),
  status: examStatusSchema.optional(),
  negativeMarking: z.boolean().optional(),
  negativeMarkFraction: z.number().finite().min(0).max(1).optional(),
  roundingTolerance: z.number().finite().min(0).max(0.2).optional(),
});

export const createQuestionSchema = z.object({
  examId: z.string().min(1),
  questionNumber: z.number().int().positive().max(500),
  questionText: z.string().trim().min(5, "Question text must be at least 5 characters").max(4000),
  maximumMarks: z.number().finite().positive().max(1000),
  expectedAnswer: z.string().trim().max(2000).default(""),
  expectedFormula: z.string().trim().max(2000).default(""),
  expectedSteps: z.array(z.string().max(1000)).default([]),
  alternativeMethods: z.array(z.string().max(1000)).default([]),
  topic: z.string().trim().max(100).default("General"),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
  rubrics: z
    .array(
      z.object({
        criterionName: z.string().trim().min(1).max(100),
        description: z.string().trim().min(1).max(500),
        maximumMarks: z.number().finite().positive().max(1000),
        expectedEvidence: z.string().trim().min(1).max(500),
      })
    )
    .optional(),
});

export const updateQuestionSchema = z.object({
  questionId: z.string().min(1),
  questionNumber: z.number().int().positive().max(500).optional(),
  questionText: z.string().trim().min(5).max(4000).optional(),
  maximumMarks: z.number().finite().positive().max(1000).optional(),
  expectedAnswer: z.string().trim().max(2000).optional(),
  expectedFormula: z.string().trim().max(2000).optional(),
  topic: z.string().trim().max(100).optional(),
  difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).optional(),
});

export const batchQuestionsSchema = z.object({
  examId: z.string().min(1),
  questions: z
    .array(
      z.object({
        questionNumber: z.coerce.number().int().positive().max(500),
        questionText: z.string().trim().min(5).max(4000),
        maximumMarks: z.coerce.number().finite().positive().max(1000),
        expectedAnswer: z.string().trim().max(2000).default(""),
        expectedFormula: z.string().trim().max(2000).default(""),
        topic: z.string().trim().max(100).default("General"),
        difficulty: z.enum(["EASY", "MEDIUM", "HARD"]).default("MEDIUM"),
      })
    )
    .min(1)
    .max(100),
});

export const pageMappingSchema = z.object({
  questionAnswerId: z.string().min(1),
  pageNumber: z.coerce.number().int().positive().max(500),
});

export const approveEvaluationSchema = z.object({
  evaluationId: z.string().min(1),
  adjustedMarks: z.number().finite().optional(),
  comment: z.string().trim().max(1000).optional(),
  approve: z.boolean().default(true),
});

export const reanalyzeSubmissionSchema = z.object({
  steps: z.array(extractedStepSchema).min(1).optional(),
  checkingMode: checkingModeSchema.optional(),
  expectedFormula: z.string().trim().max(2000).optional(),
  expectedAnswer: z.string().trim().max(2000).optional(),
});

export const settingsUpdateSchema = z.object({
  preferredMode: checkingModeSchema.optional(),
  targetSubject: z.string().trim().min(2).max(100).optional(),
  rollNumber: z.string().trim().max(40).nullable().optional(),
  gradeLevel: z.string().trim().max(40).nullable().optional(),
  defaultMode: checkingModeSchema.optional(),
  department: z.string().trim().max(80).nullable().optional(),
  institution: z.string().trim().max(120).nullable().optional(),
});

export const extractedQuestionItemSchema = z.object({
  questionNumber: z.coerce.number().int().positive(),
  questionText: z.string().min(1),
  maximumMarks: z.number().positive().nullish().transform((v) => v ?? null),
  marksFoundInSheet: z.boolean().default(false),
  expectedFormula: z.string().default(""),
  expectedAnswer: z.string().default(""),
  topic: z.string().default("General"),
});

export const extractedQuestionPaperSchema = z.object({
  questions: z.array(extractedQuestionItemSchema).min(1),
  detectedTotalMarks: z.number().positive().nullish().transform((v) => v ?? null),
});
