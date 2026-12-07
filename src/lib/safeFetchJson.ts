/**
 * Safely parses JSON from an API response, converting non-JSON gateway/timeout
 * responses (e.g., Vercel 504 or 413) into clear error messages.
 */
export async function readApiJson<T extends { error?: string }>(
  res: Response,
  fallbackError: string
): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    if (res.status === 504) {
      return {
        error: "Server request timed out (504). Try fewer questions/pages at once or retry.",
      } as T;
    }
    if (res.status === 413) {
      return {
        error: "Uploaded file exceeds serverless payload limit (413). Please upload a smaller file.",
      } as T;
    }
    return {
      error: text.trim().slice(0, 200) || `${fallbackError} (HTTP ${res.status})`,
    } as T;
  }
}
