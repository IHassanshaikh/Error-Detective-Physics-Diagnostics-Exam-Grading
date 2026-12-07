import fs from "fs/promises";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { GoogleGenAI } from "@google/genai";
import { extractedQuestionPaperSchema } from "@/lib/validation";
import { parseGeminiJson, withGeminiRetry } from "./geminiHelper";

const execFileAsync = promisify(execFile);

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

async function extractDocxText(filePath: string): Promise<string | null> {
  try {
    const pyScript = `
import sys, zipfile, xml.etree.ElementTree as ET
with zipfile.ZipFile(sys.argv[1]) as z:
    xml_bytes = z.read("word/document.xml")
tree = ET.fromstring(xml_bytes)
texts = [el.text for el in tree.iter() if el.tag.endswith("}t") and el.text]
print(" ".join(texts))
`;
    const { stdout } = await execFileAsync("python", ["-c", pyScript, filePath], {
      timeout: 8000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export async function extractQuestionsFromPaper(
  filePath: string
): Promise<QuestionPaperExtractionResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const ext = path.extname(filePath).toLowerCase();

  let docxText: string | null = null;
  if (ext === ".docx") {
    docxText = await extractDocxText(filePath);
  }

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

    if (ext === ".docx") {
      if (!docxText) {
        throw new Error("Could not read text from the DOCX question sheet.");
      }
      parts.push({ text: `${prompt}\n\nQuestion Sheet Text:\n${docxText}` });
    } else if (ext === ".doc") {
      throw new Error("Legacy .doc files are not supported. Please upload .docx, PDF or an image.");
    } else {
      const mimeType = MIME_BY_EXT[ext] ?? "image/png";
      const fileBytes = await fs.readFile(filePath);
      parts.push({ text: prompt });
      parts.push({ inlineData: { mimeType, data: fileBytes.toString("base64") } });
    }

    const response = await withGeminiRetry(() =>
      ai.models.generateContent({
        model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
        contents: [{ role: "user", parts }],
        config: { responseMimeType: "application/json", temperature: 0 },
      })
    );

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
