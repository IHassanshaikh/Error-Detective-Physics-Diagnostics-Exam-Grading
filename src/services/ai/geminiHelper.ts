import type { GoogleGenAI } from "@google/genai";

const modelCooldownUntil = new Map<string, number>();

export function clearGeminiCooldowns(): void {
  modelCooldownUntil.clear();
}

export class GeminiUnavailableError extends Error {
  readonly statusCode = 503;

  constructor(
    message = "The Gemini AI service is temporarily experiencing high demand. Please retry in a few seconds."
  ) {
    super(message);
    this.name = "GeminiUnavailableError";
  }
}

export function getGeminiModelCandidates(): string[] {
  const primary = process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash";
  const fallbacksRaw =
    process.env.GEMINI_FALLBACK_MODELS ??
    "gemini-3.8-flash,gemini-3.5-flash-lite,gemini-2.5-flash,gemini-3.7-flash";
  const fallbacks = fallbacksRaw
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
  return [...new Set([primary, ...fallbacks])];
}

export function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("503") ||
    msg.includes("504") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("DEADLINE_EXCEEDED") ||
    msg.includes("AbortError") ||
    msg.includes("TimeoutError") ||
    /high demand|overloaded|try again later|timed out|aborted/i.test(msg)
  );
}

export function isModelFallbackError(err: unknown): boolean {
  if (isTransientGeminiError(err)) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("404") ||
    msg.includes("NOT_FOUND") ||
    /no longer available|deprecated/i.test(msg)
  );
}

export function extractGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } };
    if (parsed?.error?.message) return parsed.error.message;
  } catch {
    // Error is already plain text
  }
  return raw;
}

/**
 * Fix the near-JSON the model occasionally returns even in JSON mode: comments,
 * trailing commas and prose around the object. String contents are left untouched.
 */
export function repairJsonText(text: string): string {
  const start = text.search(/[{[]/);
  const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
  const body = start >= 0 && end > start ? text.slice(start, end + 1) : text;

  // Pass 1: comments out. Pass 2: trailing commas out (a comment may sit between them).
  const withoutComments = mapOutsideStrings(body, (src, i, out) => {
    if (src[i] === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out.push("\n");
      return i;
    }
    if (src[i] === "/" && src[i + 1] === "*") {
      const close = src.indexOf("*/", i + 2);
      return close < 0 ? src.length : close + 1;
    }
    return null;
  });
  return mapOutsideStrings(withoutComments, (src, i) => {
    if (src[i] !== ",") return null;
    let j = i + 1;
    while (j < src.length && /\s/.test(src[j])) j++;
    return src[j] === "}" || src[j] === "]" ? i : null;
  });
}

/**
 * Copy `src`, letting `handle` rewrite characters outside JSON strings. `handle` returns
 * the index of the last character it consumed (pushing any replacement to `out`), or null
 * to copy the character as is.
 */
function mapOutsideStrings(
  src: string,
  handle: (src: string, i: number, out: string[]) => number | null
): string {
  const out: string[] = [];
  let inString = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inString) {
      out.push(ch);
      if (ch === "\\") {
        out.push(src[i + 1] ?? "");
        i++;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      out.push(ch);
      continue;
    }
    const consumed = handle(src, i, out);
    if (consumed === null) out.push(ch);
    else i = consumed;
  }
  return out.join("");
}

export function parseGeminiJson(rawText: string): unknown {
  let cleaned = (rawText || "").trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    try {
      return JSON.parse(repairJsonText(cleaned));
    } catch {
      throw new GeminiResponseFormatError(err instanceof Error ? err.message : String(err));
    }
  }
}

/** The model answered, but not with readable JSON. */
export class GeminiResponseFormatError extends Error {
  constructor(detail: string) {
    super(`AI response was not valid JSON: ${detail}`);
    this.name = "GeminiResponseFormatError";
  }
}

/**
 * generateWithGeminiFallback + parseGeminiJson, asking the model once more when the
 * reply is not readable JSON (a one-off formatting slip, not a content problem).
 */
export async function generateGeminiJson(
  ai: GoogleGenAI,
  params: GenerateContentParams,
  attempts = 2
): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const response = await generateWithGeminiFallback(ai, params);
    try {
      return parseGeminiJson(response.text ?? "{}");
    } catch (err) {
      lastError = err;
      console.warn(`Gemini returned unreadable JSON (attempt ${attempt + 1}/${attempts})`);
    }
  }
  throw lastError;
}

/** Short reason that is safe to show to students and examiners (details stay in the server log). */
export function userFacingAiFailureReason(err: unknown): string {
  if (err instanceof GeminiUnavailableError) return "the AI service is busy right now";
  if (err instanceof GeminiResponseFormatError || err instanceof SyntaxError) {
    return "the AI response could not be read";
  }
  return "the AI service returned an error";
}

export async function withGeminiRetry<T>(
  fn: () => Promise<T>,
  retries = 2,
  baseDelayMs = 1200
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isTransientGeminiError(err) || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
    }
  }
  throw lastError;
}

export type GenerateContentParams = Omit<
  Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  "model"
>;

/**
 * Calls Gemini with a brief retry on the primary model, per-request timeout,
 * in-memory cooldown for overloaded models, and automatic fallback across sibling models.
 */
export async function generateWithGeminiFallback(
  ai: GoogleGenAI,
  params: GenerateContentParams,
  retryDelayMs = 300,
  perAttemptTimeoutMs = 20000
) {
  const allModels = getGeminiModelCandidates();
  let lastError: unknown;

  // Overload (429/503) is usually a short spike: after a full pass over all models fails
  // transiently, back off and try again rather than failing the whole evaluation.
  const roundDelaysMs = [0, 2500, 6000];
  for (let round = 0; round < roundDelaysMs.length; round++) {
    if (round > 0) {
      if (!isTransientGeminiError(lastError)) break;
      await new Promise((r) => setTimeout(r, roundDelaysMs[round] + Math.random() * 1000));
    }
    const now = Date.now();
    const activeModels = allModels.filter((m) => (modelCooldownUntil.get(m) ?? 0) <= now);
    const models = round === 0 && activeModels.length > 0 ? activeModels : allModels;

    for (let i = 0; i < models.length; i++) {
      const model = models[i];
      const maxAttempts = i === 0 ? 2 : 1;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
          const timeoutSignal = AbortSignal.timeout(perAttemptTimeoutMs);
          const callerSignal = params.config?.abortSignal;
          const abortSignal = callerSignal
            ? AbortSignal.any([callerSignal, timeoutSignal])
            : timeoutSignal;

          return await ai.models.generateContent({
            ...params,
            model,
            config: { ...params.config, abortSignal },
          });
        } catch (err) {
          lastError = err;
          if (!isModelFallbackError(err)) {
            throw new Error(extractGeminiErrorMessage(err));
          }
          if (attempt + 1 < maxAttempts && isTransientGeminiError(err)) {
            await new Promise((r) => setTimeout(r, retryDelayMs));
            continue;
          }
          const cooldownMs = isTransientGeminiError(err) ? 60_000 : 600_000;
          modelCooldownUntil.set(model, Date.now() + cooldownMs);
          console.warn(`Gemini model "${model}" unavailable; falling back to next candidate.`);
          break;
        }
      }
    }
  }

  if (isTransientGeminiError(lastError)) {
    throw new GeminiUnavailableError(
      "AI service is temporarily experiencing high demand across available Gemini models. Please try again in a few seconds."
    );
  }
  throw new Error(extractGeminiErrorMessage(lastError) || "Gemini request failed.");
}
