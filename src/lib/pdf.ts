/**
 * Lightweight PDF page counter (no native dependency).
 * Checks both `/Type /Page` leaf objects and `/Type /Pages ... /Count N` tree roots,
 * returning the larger count so hybrid or incremental PDFs do not undercount.
 */
export function countPdfPages(buffer: Buffer): number | null {
  const text = buffer.toString("latin1");
  const direct = text.match(/\/Type\s*\/Page(?![s\w])/g)?.length ?? 0;
  const counts = [...text.matchAll(/\/Type\s*\/Pages[^>]{0,500}?\/Count\s+(\d+)/g)].map((m) => Number(m[1]));
  if (counts.length === 0) {
    const alt = [...text.matchAll(/\/Count\s+(\d+)[^>]{0,500}?\/Type\s*\/Pages/g)].map((m) => Number(m[1]));
    counts.push(...alt);
  }
  const treeCount = counts.length > 0 ? Math.max(...counts) : 0;
  const best = Math.max(direct, treeCount);
  return best > 0 ? best : null;
}

export function clampPage(page: number | null | undefined, pageCount: number | null | undefined): number {
  const p = Number.isFinite(page) && (page as number) >= 1 ? Math.floor(page as number) : 1;
  if (pageCount && pageCount >= 1) return Math.min(p, pageCount);
  return p;
}
