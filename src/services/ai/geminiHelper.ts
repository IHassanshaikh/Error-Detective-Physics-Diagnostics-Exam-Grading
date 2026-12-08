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

export function parseGeminiJson(rawText: string): unknown {
  let cleaned = (rawText || "").trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  }
  return JSON.parse(cleaned);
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
