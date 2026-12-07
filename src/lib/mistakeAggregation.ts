import { ERROR_CATEGORY_LABELS, type ErrorCategory } from "@/types";

export interface RawMistakeProfileRow {
  errorCategory: string;
  errorCount: number;
  opportunities: number;
}

export interface AggregatedMistakeCategory {
  category: string;
  label: string;
  errorCount: number;
  opportunities: number;
  errorRate: number;
}

/**
 * Aggregates per-topic MistakeProfile rows into unique errorCategory buckets
 * sorted by descending error count and error rate.
 */
export function aggregateMistakeProfiles(
  rows: RawMistakeProfileRow[]
): AggregatedMistakeCategory[] {
  const map = new Map<string, { errorCount: number; opportunities: number }>();

  for (const row of rows) {
    const existing = map.get(row.errorCategory) ?? { errorCount: 0, opportunities: 0 };
    existing.errorCount += row.errorCount;
    existing.opportunities += row.opportunities;
    map.set(row.errorCategory, existing);
  }

  return Array.from(map.entries())
    .map(([category, counts]) => ({
      category,
      label: ERROR_CATEGORY_LABELS[category as ErrorCategory] ?? category,
      errorCount: counts.errorCount,
      opportunities: counts.opportunities,
      errorRate:
        counts.opportunities > 0
          ? Math.round((counts.errorCount / counts.opportunities) * 100)
          : 0,
    }))
    .sort((a, b) => b.errorCount - a.errorCount || b.errorRate - a.errorRate);
}
