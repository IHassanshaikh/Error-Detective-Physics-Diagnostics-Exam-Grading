/**
 * Short, non-sensitive code for an unexpected server error (e.g. "P2028" for a Prisma
 * error, "TypeError" otherwise). Returned alongside generic messages so failures that
 * only happen in production can be identified without exposing error details.
 */
export function errorCode(err: unknown): string {
  if (err && typeof err === "object") {
    const code = (err as { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z0-9_]{2,20}$/i.test(code)) return code;
    const name = (err as { name?: unknown }).name;
    if (typeof name === "string" && /^[A-Za-z]{2,40}$/.test(name)) return name;
  }
  return "UNKNOWN";
}
