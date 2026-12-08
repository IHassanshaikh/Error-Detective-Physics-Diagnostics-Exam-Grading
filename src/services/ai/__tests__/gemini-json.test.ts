import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GoogleGenAI } from "@google/genai";
import {
  GeminiResponseFormatError,
  GeminiUnavailableError,
  clearGeminiCooldowns,
  generateGeminiJson,
  parseGeminiJson,
  repairJsonText,
  userFacingAiFailureReason,
} from "../geminiHelper";

describe("parseGeminiJson", () => {
  it("parses strict JSON and fenced JSON unchanged", () => {
    expect(parseGeminiJson('{"a":1}')).toEqual({ a: 1 });
    expect(parseGeminiJson('```json\n{"a":[1,2]}\n```')).toEqual({ a: [1, 2] });
  });

  it("repairs trailing commas, comments and surrounding prose", () => {
    const raw = `Here is the result:
{
  "steps": [
    { "step": 1, "status": "correct", },
  ],
  // model note
  "confidence": 0.9, /* inline */
}
Thanks!`;
    expect(parseGeminiJson(raw)).toEqual({ steps: [{ step: 1, status: "correct" }], confidence: 0.9 });
  });

  it("leaves commas, slashes and brackets inside strings alone", () => {
    const raw = '{"work": "P(A) = 1/2, see // note, ]", "url": "http://x/y",}';
    expect(parseGeminiJson(raw)).toEqual({ work: "P(A) = 1/2, see // note, ]", url: "http://x/y" });
    expect(repairJsonText('{"q": "he said \\"a, }\\""}')).toBe('{"q": "he said \\"a, }\\""}');
  });

  it("throws GeminiResponseFormatError when the text cannot be repaired", () => {
    expect(() => parseGeminiJson("{ steps: [ unquoted ] }")).toThrow(GeminiResponseFormatError);
  });
});

describe("generateGeminiJson", () => {
  beforeEach(() => {
    clearGeminiCooldowns();
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODELS;
  });

  it("asks the model again once when the first reply is unreadable", async () => {
    const replies = ["{ broken: true }", '{"ok": true}'];
    const generateContent = vi.fn(async () => ({ text: replies.shift() ?? "" }));
    const ai = { models: { generateContent } } as unknown as GoogleGenAI;
    await expect(generateGeminiJson(ai, { contents: [] })).resolves.toEqual({ ok: true });
    expect(generateContent).toHaveBeenCalledTimes(2);
  });

  it("gives up after the allowed attempts", async () => {
    const generateContent = vi.fn(async () => ({ text: "not json at all" }));
    const ai = { models: { generateContent } } as unknown as GoogleGenAI;
    await expect(generateGeminiJson(ai, { contents: [] })).rejects.toBeInstanceOf(GeminiResponseFormatError);
    expect(generateContent).toHaveBeenCalledTimes(2);
  });
});

describe("userFacingAiFailureReason", () => {
  it("never exposes raw exception text", () => {
    expect(userFacingAiFailureReason(new GeminiResponseFormatError("Expected double-quoted property name at position 144"))).toBe(
      "the AI response could not be read"
    );
    expect(userFacingAiFailureReason(new GeminiUnavailableError())).toBe("the AI service is busy right now");
    expect(userFacingAiFailureReason(new Error("ECONNRESET 10.0.0.1:443"))).toBe("the AI service returned an error");
  });
});
