import type { Prisma } from "@prisma/client";

/** Error categories tracked in the Mistake DNA profile. */
export const TRACKED_ERROR_CATEGORIES = [
  "SIGN_ERROR",
  "UNIT_ERROR",
  "FORMULA_ERROR",
  "CALCULATION_ERROR",
  "VECTOR_ERROR",
  "CONCEPTUAL_ERROR",
  "DIAGRAM_ERROR",
] as const;

/**
 * Record one evaluated problem in the student's Mistake DNA: every tracked category
 * gains an "opportunity", and categories with a first-hand (non-propagated) error gain an error.
 * Call exactly once per newly analysed submission, inside the same transaction.
 */
export async function recordMistakeOpportunity(
  tx: Prisma.TransactionClient,
  params: {
    studentId: string;
    topic: string;
    detectedErrors: Array<{ error_category: string; is_propagated: boolean }>;
  }
): Promise<void> {
  const detected = new Set(params.detectedErrors.filter((e) => !e.is_propagated).map((e) => e.error_category));
  for (const cat of TRACKED_ERROR_CATEGORIES) {
    const hit = detected.has(cat) ? 1 : 0;
    await tx.mistakeProfile.upsert({
      where: {
        studentId_errorCategory_topic: { studentId: params.studentId, errorCategory: cat, topic: params.topic },
      },
      create: {
        studentId: params.studentId,
        errorCategory: cat,
        topic: params.topic,
        errorCount: hit,
        opportunities: 1,
      },
      update: {
        opportunities: { increment: 1 },
        errorCount: { increment: hit },
        lastOccurred: new Date(),
      },
    });
  }
}

/**
 * Undo recordMistakeOpportunity for a submission that is being deleted, so Mistake DNA and
 * Reports only count work that still exists. Counts never go below zero; a category row
 * with no remaining opportunities is removed.
 */
export async function reverseMistakeOpportunity(
  tx: Prisma.TransactionClient,
  params: {
    studentId: string;
    topic: string;
    detectedErrors: Array<{ errorCategory: string; isPropagated: boolean }>;
  }
): Promise<void> {
  const detected = new Set(params.detectedErrors.filter((e) => !e.isPropagated).map((e) => e.errorCategory));
  const rows = await tx.mistakeProfile.findMany({
    where: {
      studentId: params.studentId,
      topic: params.topic,
      errorCategory: { in: [...TRACKED_ERROR_CATEGORIES] },
    },
  });
  for (const row of rows) {
    if (row.opportunities <= 1) {
      await tx.mistakeProfile.delete({ where: { id: row.id } });
      continue;
    }
    const hit = detected.has(row.errorCategory) ? 1 : 0;
    await tx.mistakeProfile.update({
      where: { id: row.id },
      data: {
        opportunities: row.opportunities - 1,
        errorCount: Math.max(0, row.errorCount - hit),
      },
    });
  }
}
