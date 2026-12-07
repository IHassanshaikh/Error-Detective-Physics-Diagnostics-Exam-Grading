/**
 * Lightweight PDF page counter (no native dependency).
 * Counts `/Type /Page` objects (excluding `/Pages`). Works for classic PDFs; PDFs that pack page
 * objects in compressed object streams fall back to the `/Count` of the page-tree root.
 */
export function countPdfPages(buffer: Buffer): number | null {
  const text = buffer.toString("latin1");
  const direct = text.match(/\/Type\s*\/Page(?![s\w])/g)?.length ?? 0;
  if (direct > 0) return direct;
  const counts = [...text.matchAll(/\/Type\s*\/Pages[^>]*?\/Count\s+(\d+)/g)].map((m) => Number(m[1]));
  if (counts.length === 0) {
    const alt = [...text.matchAll(/\/Count\s+(\d+)[^>]*?\/Type\s*\/Pages/g)].map((m) => Number(m[1]));
    counts.push(...alt);
  }
  return counts.length > 0 ? Math.max(...counts) : null;
}

export function clampPage(page: number | null | undefined, pageCount: number | null | undefined): number {
  const p = Number.isFinite(page) && (page as number) >= 1 ? Math.floor(page as number) : 1;
  if (pageCount && pageCount >= 1) return Math.min(p, pageCount);
  return p;
}
