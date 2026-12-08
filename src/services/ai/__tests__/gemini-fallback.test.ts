import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import {
  GeminiUnavailableError,
  clearGeminiCooldowns,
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
  beforeEach(() => {
    clearGeminiCooldowns();
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODELS;
  });

  it("retries primary model once then falls back to gemini-3.5-flash-lite on 503", async () => {
    const busy503 = new Error(
      '{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}'
    );
    const calledModels: string[] = [];
    const ai = mockAi(async ({ model }) => {
      calledModels.push(model);
      if (model === "gemini-3.8-flash") throw busy503;
      return { text: '{"questions":[]}' };
    });

    const res = await generateWithGeminiFallback(ai, { contents: [] }, 1);
    expect(res.text).toBe('{"questions":[]}');
    expect(calledModels).toEqual([
      "gemini-3.8-flash",
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
    ]);

    // Subsequent call skips cooled-down gemini-3.8-flash immediately
    calledModels.length = 0;
    const res2 = await generateWithGeminiFallback(ai, { contents: [] }, 1);
    expect(res2.text).toBe('{"questions":[]}');
    expect(calledModels).toEqual(["gemini-3.5-flash-lite"]);
  });

  it("falls back immediately when a model is deprecated / unavailable to new users", async () => {
    const deprecated = new Error(
      '{"error":{"code":404,"message":"This model models/gemini-2.5-pro is no longer available to new users.","status":"NOT_FOUND"}}'
    );
    process.env.GEMINI_MODEL = "gemini-2.5-pro";
    const calledModels: string[] = [];
    const ai = mockAi(async ({ model }) => {
      calledModels.push(model);
      if (model === "gemini-2.5-pro") throw deprecated;
      return { text: '{"ok":true}' };
    });

    const res = await generateWithGeminiFallback(ai, { contents: [] }, 1);
    expect(res.text).toBe('{"ok":true}');
    expect(calledModels).toEqual(["gemini-2.5-pro", "gemini-3.8-flash"]);
  });

  it("throws clean GeminiUnavailableError when all models return 503", async () => {
    const busy503 = new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}');
    let calls = 0;
    const ai = mockAi(async () => {
      calls++;
      throw busy503;
    });

    vi.useFakeTimers();
    try {
      const pending = generateWithGeminiFallback(ai, { contents: [] }, 1);
      const assertion = expect(pending).rejects.toBeInstanceOf(GeminiUnavailableError);
      await vi.runAllTimersAsync(); // skip the back-off waits between rounds
      await assertion;
    } finally {
      vi.useRealTimers();
    }
    // Three rounds over every model (primary model gets one quick retry per round).
    expect(calls).toBeGreaterThan(3);
  });

  it("recovers when the overload clears during back-off", async () => {
    const busy503 = new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}');
    let calls = 0;
    const ai = mockAi(async () => {
      calls++;
      if (calls <= 4) throw busy503; // whole first round fails
      return { text: "ok" };
    });

    vi.useFakeTimers();
    try {
      const pending = generateWithGeminiFallback(ai, { contents: [] }, 1);
      await vi.runAllTimersAsync();
      await expect(pending).resolves.toMatchObject({ text: "ok" });
    } finally {
      vi.useRealTimers();
    }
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
    expect(calledModels).toEqual(["gemini-3.8-flash"]);
    expect(extractGeminiErrorMessage(badReq)).toBe("API key not valid.");
  });
});
