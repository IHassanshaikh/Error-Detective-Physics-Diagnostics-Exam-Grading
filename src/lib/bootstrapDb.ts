import type { PrismaClient } from "@prisma/client";
import { seedDatabase } from "./seedData";

const SQLITE_SCHEMA_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "student_profiles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "roll_number" TEXT,
    "grade_level" TEXT,
    "target_subject" TEXT NOT NULL DEFAULT 'Newtonian Mechanics',
    "preferred_mode" TEXT NOT NULL DEFAULT 'BALANCED',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "student_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "examiner_profiles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "department" TEXT,
    "institution" TEXT,
    "default_mode" TEXT NOT NULL DEFAULT 'BALANCED',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "examiner_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "checking_modes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "mode" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "require_units" BOOLEAN NOT NULL,
    "penalize_missing_steps" BOOLEAN NOT NULL,
    "allow_alternative_methods" BOOLEAN NOT NULL,
    "reward_partial_reasoning" BOOLEAN NOT NULL,
    "penalize_presentation" BOOLEAN NOT NULL,
    "prevent_repeated_deductions" BOOLEAN NOT NULL,
    "calculation_partial_factor" REAL NOT NULL DEFAULT 0.5,
    "unit_partial_factor" REAL NOT NULL DEFAULT 0.0
  )`,
  `CREATE TABLE IF NOT EXISTS "exams" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "examiner_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT 'Physics - Newtonian Mechanics',
    "batch" TEXT,
    "description" TEXT,
    "exam_date" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "total_marks" REAL NOT NULL,
    "checking_mode" TEXT NOT NULL DEFAULT 'BALANCED',
    "negative_marking" BOOLEAN NOT NULL DEFAULT false,
    "negative_mark_fraction" REAL NOT NULL DEFAULT 0.25,
    "rounding_tolerance" REAL NOT NULL DEFAULT 0.02,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "exams_examiner_id_fkey" FOREIGN KEY ("examiner_id") REFERENCES "examiner_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "exam_questions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "exam_id" TEXT NOT NULL,
    "question_number" INTEGER NOT NULL,
    "question_text" TEXT NOT NULL,
    "maximum_marks" REAL NOT NULL,
    "expected_answer" TEXT NOT NULL,
    "expected_formula" TEXT NOT NULL,
    "expected_steps_json" TEXT NOT NULL DEFAULT '[]',
    "alternative_methods" TEXT NOT NULL DEFAULT '[]',
    "topic" TEXT NOT NULL DEFAULT 'Newtonian Mechanics',
    "difficulty" TEXT NOT NULL DEFAULT 'MEDIUM',
    CONSTRAINT "exam_questions_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "marking_rubrics" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "question_id" TEXT NOT NULL,
    "criterion_name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "maximum_marks" REAL NOT NULL,
    "expected_evidence" TEXT NOT NULL,
    CONSTRAINT "marking_rubrics_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "exam_questions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "students_exams" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "student_id" TEXT NOT NULL,
    "exam_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ASSIGNED',
    "assigned_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "students_exams_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "students_exams_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "answer_sheets" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "exam_id" TEXT NOT NULL,
    "student_id" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "processed_path" TEXT,
    "original_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "page_count" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "uploaded_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "answer_sheets_exam_id_fkey" FOREIGN KEY ("exam_id") REFERENCES "exams" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "answer_sheets_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "question_answers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "answer_sheet_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "page_number" INTEGER NOT NULL DEFAULT 1,
    "extracted_text" TEXT NOT NULL,
    "extracted_steps_json" TEXT NOT NULL DEFAULT '[]',
    "ocr_confidence" REAL NOT NULL DEFAULT 0.0,
    "cropped_image_path" TEXT,
    "bounding_box_json" TEXT,
    "page_source" TEXT NOT NULL DEFAULT 'OCR',
    "anchor_text" TEXT,
    CONSTRAINT "question_answers_answer_sheet_id_fkey" FOREIGN KEY ("answer_sheet_id") REFERENCES "answer_sheets" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "question_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "exam_questions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "evaluation_results" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "question_answer_id" TEXT,
    "student_submission_id" TEXT,
    "ai_awarded_marks" REAL NOT NULL,
    "examiner_adjusted_marks" REAL,
    "final_approved_marks" REAL,
    "maximum_marks" REAL NOT NULL,
    "checking_mode" TEXT NOT NULL,
    "ai_confidence" REAL NOT NULL,
    "evaluation_explanation" TEXT NOT NULL,
    "first_error_step" INTEGER,
    "sympy_verified" BOOLEAN NOT NULL DEFAULT false,
    "unit_verified" BOOLEAN NOT NULL DEFAULT false,
    "requires_manual_review" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "examiner_approved" BOOLEAN NOT NULL DEFAULT false,
    "examiner_comment" TEXT,
    "steps_analysis_json" TEXT NOT NULL DEFAULT '[]',
    "verification_json" TEXT NOT NULL DEFAULT '{}',
    "review_reasons_json" TEXT NOT NULL DEFAULT '[]',
    "auto_graded" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "evaluation_results_question_answer_id_fkey" FOREIGN KEY ("question_answer_id") REFERENCES "question_answers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "evaluation_results_student_submission_id_fkey" FOREIGN KEY ("student_submission_id") REFERENCES "student_submissions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "evaluation_criteria" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "evaluation_id" TEXT NOT NULL,
    "criterion_name" TEXT NOT NULL,
    "maximum_marks" REAL NOT NULL,
    "awarded_marks" REAL NOT NULL,
    "status" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    CONSTRAINT "evaluation_criteria_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluation_results" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "detected_errors" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "evaluation_id" TEXT NOT NULL,
    "error_category" TEXT NOT NULL,
    "step_number" INTEGER NOT NULL,
    "is_first_error" BOOLEAN NOT NULL DEFAULT false,
    "is_propagated" BOOLEAN NOT NULL DEFAULT false,
    "student_work" TEXT NOT NULL,
    "correct_work" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "severity" TEXT NOT NULL DEFAULT 'MEDIUM',
    CONSTRAINT "detected_errors_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluation_results" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "student_submissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "student_id" TEXT NOT NULL,
    "topic" TEXT NOT NULL DEFAULT 'Newtonian Mechanics',
    "problem_statement" TEXT,
    "image_path" TEXT NOT NULL,
    "processed_image_path" TEXT,
    "checking_mode" TEXT NOT NULL DEFAULT 'BALANCED',
    "extracted_steps_json" TEXT NOT NULL DEFAULT '[]',
    "ocr_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "student_submissions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "mistake_profiles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "student_id" TEXT NOT NULL,
    "error_category" TEXT NOT NULL,
    "topic" TEXT NOT NULL DEFAULT 'Newtonian Mechanics',
    "error_count" INTEGER NOT NULL DEFAULT 0,
    "opportunities" INTEGER NOT NULL DEFAULT 0,
    "last_occurred" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "mistake_profiles_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "student_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE TABLE IF NOT EXISTS "practice_questions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "topic" TEXT NOT NULL,
    "target_category" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL DEFAULT 'MEDIUM',
    "title" TEXT NOT NULL,
    "question_text" TEXT NOT NULL,
    "expected_formula" TEXT NOT NULL,
    "expected_answer" TEXT NOT NULL,
    "hint" TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS "audit_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "evaluation_id" TEXT NOT NULL,
    "examiner_user_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "previous_marks" REAL,
    "new_marks" REAL,
    "reason" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_evaluation_id_fkey" FOREIGN KEY ("evaluation_id") REFERENCES "evaluation_results" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "audit_logs_examiner_user_id_fkey" FOREIGN KEY ("examiner_user_id") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users"("email")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "student_profiles_user_id_key" ON "student_profiles"("user_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "examiner_profiles_user_id_key" ON "examiner_profiles"("user_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "checking_modes_mode_key" ON "checking_modes"("mode")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "exam_questions_exam_id_question_number_key" ON "exam_questions"("exam_id", "question_number")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "students_exams_student_id_exam_id_key" ON "students_exams"("student_id", "exam_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "question_answers_answer_sheet_id_question_id_key" ON "question_answers"("answer_sheet_id", "question_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "evaluation_results_question_answer_id_key" ON "evaluation_results"("question_answer_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "evaluation_results_student_submission_id_key" ON "evaluation_results"("student_submission_id")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "mistake_profiles_student_id_error_category_topic_key" ON "mistake_profiles"("student_id", "error_category", "topic")`,
];

/**
 * Initializes the temporary /tmp SQLite schema and seeds demo records on Vercel
 * when no external persistent database is configured.
 */
export async function bootstrapSqliteDatabase(client: PrismaClient): Promise<void> {
  // Connection tuning; remote libSQL (Turso) may reject some PRAGMAs, which is harmless.
  await client.$executeRawUnsafe(`PRAGMA foreign_keys = ON`).catch(() => undefined);
  await client.$queryRawUnsafe(`PRAGMA busy_timeout = 5000`).catch(() => undefined);

  for (const statement of SQLITE_SCHEMA_STATEMENTS) {
    await client.$executeRawUnsafe(statement);
  }

  await seedIfEmpty(client);
}

/** Seed demo accounts and reference data only into an empty database. */
export async function seedIfEmpty(client: PrismaClient): Promise<void> {
  const userCount = await client.user.count();
  if (userCount === 0) {
    await seedDatabase(client);
  }
}
