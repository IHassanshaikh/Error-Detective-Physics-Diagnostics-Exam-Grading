import { describe, expect, it, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import {
  GeminiUnavailableError,
  extractGeminiErrorMessage,
  generateWithGeminiFallback,
} from "../geminiHelper";

function mockAi(impl: (args: { model: string }) => Promise<{ text: string }>): GoogleGenAI {
  return {
    models: {
      generateContent: vi.fn(impl),
    },
  } as unknown as GoogleGenAI;
}

describe("generateWithGeminiFallback", () => {
  it("retries primary model once then falls back to gemini-2.5-flash-lite on 503", async () => {
    const busy503 = new Error(
      '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    );
    const calledModels: string[] = [];
    const ai = mockAi(async ({ model }) => {
      calledModels.push(model);
      if (model === "gemini-2.5-flash") throw busy503;
      return { text: '{"questions":[]}' };
    });

    const res = await generateWithGeminiFallback(ai, { contents: [] }, 1);
    expect(res.text).toBe('{"questions":[]}');
    expect(calledModels).toEqual([
      "gemini-2.5-flash",
      "gemini-2.5-flash",
      "gemini-2.5-flash-lite",
    ]);
  });

  it("throws clean GeminiUnavailableError when all models return 503", async () => {
    const busy503 = new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}');
    const ai = mockAi(async () => {
      throw busy503;
    });

    await expect(generateWithGeminiFallback(ai, { contents: [] }, 1)).rejects.toBeInstanceOf(
      GeminiUnavailableError
    );
  });

  it("fails fast without fallback on non-transient 400 errors and unwraps JSON message", async () => {
    const badReq = new Error(
      '{"error":{"code":400,"message":"API key not valid.","status":"INVALID_ARGUMENT"}}'
    );
    const calledModels: string[] = [];
    const ai = mockAi(async ({ model }) => {
      calledModels.push(model);
      throw badReq;
    });

    await expect(generateWithGeminiFallback(ai, { contents: [] }, 1)).rejects.toThrow(
      "API key not valid."
    );
    expect(calledModels).toEqual(["gemini-2.5-flash"]);
    expect(extractGeminiErrorMessage(badReq)).toBe("API key not valid.");
  });
});
