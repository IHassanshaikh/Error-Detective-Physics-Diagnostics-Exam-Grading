import fs from "fs/promises";
import path from "path";
import { GoogleGenAI } from "@google/genai";
import { extractedQuestionPaperSchema } from "@/lib/validation";
import { generateWithGeminiFallback, parseGeminiJson } from "./geminiHelper";
import { readWordDocument, wordContentToParts } from "./wordDocument";

export interface ExtractedQuestionItem {
  questionNumber: number;
  questionText: string;
  maximumMarks: number | null;
  marksFoundInSheet: boolean;
  expectedFormula: string;
  expectedAnswer: string;
  topic: string;
}

export interface QuestionPaperExtractionResult {
  questions: ExtractedQuestionItem[];
  detectedTotalMarks: number | null;
  hasMissingMarks: boolean;
}

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".pdf": "application/pdf",
};

export async function extractQuestionsFromPaper(
  filePath: string
): Promise<QuestionPaperExtractionResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const ext = path.extname(filePath).toLowerCase();

  const word = ext === ".docx" || ext === ".doc" ? await readWordDocument(filePath) : null;

  if (!apiKey) {
    throw new Error("AI question extraction is not configured (GEMINI_API_KEY missing). Add questions manually instead.");
  }

  const prompt = `You are an academic question-paper parser for physics, mathematics and statistics.
Extract every question from the attached question sheet.
IMPORTANT RULES FOR MARKS:
1. If the marks for a question ARE explicitly written on the sheet (for example: "[10 marks]", "(5)", "10 pts", "Marks: 15"), extract that exact number as "maximumMarks" and set "marksFoundInSheet": true.
2. If the marks for a question are NOT written anywhere on the sheet, set "maximumMarks": null and "marksFoundInSheet": false. Do NOT invent marks if they are missing.
3. Also extract "detectedTotalMarks" if written in the header (otherwise null).
4. Keep multi-part questions (a), (b), (c)... as ONE question; keep the sub-part text. If marks are given per part, sum them for "maximumMarks".
5. Provide a concise "expectedFormula" (key formula/method) and "expectedAnswer" only if you can derive it with certainty. For multi-part questions write the answer as "(a) ... (b) ... (c) ...". Otherwise use an empty string "". NEVER guess.

Return ONLY valid JSON matching:
{
  "questions": [
    {
      "questionNumber": 1,
      "questionText": "Full question statement",
      "maximumMarks": 10 or null,
      "marksFoundInSheet": true or false,
      "expectedFormula": "",
      "expectedAnswer": "",
      "topic": "Topic name"
    }
  ],
  "detectedTotalMarks": number or null
}`;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    if (ext === ".docx" || ext === ".doc") {
      if (!word) {
        throw new Error("Could not read the Word question sheet (no text or images found).");
      }
      parts.push(...wordContentToParts(prompt, "question sheet", word));
    } else {
      const mimeType = MIME_BY_EXT[ext] ?? "image/png";
      const fileBytes = await fs.readFile(filePath);
      parts.push({ text: prompt });
      parts.push({ inlineData: { mimeType, data: fileBytes.toString("base64") } });
    }

    const response = await generateWithGeminiFallback(ai, {
      contents: [{ role: "user", parts }],
      config: { responseMimeType: "application/json", temperature: 0 },
    });

    const parsed = extractedQuestionPaperSchema.safeParse(
      parseGeminiJson(response.text ?? "{}")
    );
    if (!parsed.success) {
      throw new Error("Could not parse structured questions from the uploaded question sheet.");
    }

    return {
      questions: parsed.data.questions,
      detectedTotalMarks: parsed.data.detectedTotalMarks,
      hasMissingMarks: parsed.data.questions.some((q) => q.maximumMarks === null),
    };
  } catch (err) {
    console.error("Question paper extraction error:", err);
    throw err instanceof Error
      ? err
      : new Error("Question paper extraction failed.");
  }
}
