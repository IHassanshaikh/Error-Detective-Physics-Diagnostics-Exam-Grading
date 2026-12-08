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
