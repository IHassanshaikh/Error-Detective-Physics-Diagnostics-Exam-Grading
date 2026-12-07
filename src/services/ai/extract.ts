import fs from "fs/promises";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { GoogleGenAI } from "@google/genai";
import {
  extractionOutputSchema,
  batchExtractionOutputSchema,
} from "@/lib/validation";
import { parseGeminiJson, withGeminiRetry } from "./geminiHelper";
import type { ExtractedStep, BoundingBox } from "@/types";

const execFileAsync = promisify(execFile);

export interface ExtractionResult {
  question_number: number;
  page_number: number;
  steps: ExtractedStep[];
  raw_text: string;
  overall_ocr_confidence: number;
  has_diagram: boolean;
  /** OCR-detected region of the question on `page_number` (0..100 % of page). */
  question_bbox?: BoundingBox;
  /** The question label text the OCR anchored on, e.g. "QUESTION #04". */
  anchor_text?: string;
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

function buildUnreadablePlaceholder(questionNumber: number, reason: string): ExtractionResult {
  return {
    question_number: questionNumber,
    page_number: 1,
    steps: [
      {
        step: 1,
        content: `Manual review required: ${reason}`,
        type: "explanation",
        ocr_confidence: 0.25,
      },
    ],
    raw_text: `Manual review required: ${reason}`,
    overall_ocr_confidence: 0.25,
    has_diagram: false,
  };
}

export async function extractHandwrittenSolution(params: {
  imagePath: string;
  questionContext?: string;
  questionNumber?: number;
}): Promise<ExtractionResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return buildUnreadablePlaceholder(
      params.questionNumber ?? 1,
      "AI extraction is not configured (GEMINI_API_KEY missing)."
    );
  }

  const ext = path.extname(params.imagePath).toLowerCase();
  const qNum = params.questionNumber ?? 1;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `You are a scientific & mathematical handwriting OCR engine (physics, maths, statistics).
Locate and transcribe ONLY the student's handwritten or typed answer for Question ${qNum}. Keep multi-part answers labelled exactly as written, e.g. "(a) 3/8".
Question Context: ${params.questionContext || `Question ${qNum}`}.

Return ONLY valid JSON matching this exact schema:
{
  "question_number": ${qNum},
  "page_number": 1,
  "anchor_text": "the question label as printed/written on the sheet, e.g. QUESTION #0${qNum}",
  "question_bbox": { "x": 5, "y": 10, "width": 90, "height": 40 },
  "steps": [
    {
      "step": 1,
      "content": "exact transcribed text or math for this step",
      "latex": "LaTeX representation (optional)",
      "type": "formula | substitution | calculation | diagram | unit | final_answer | explanation",
      "ocr_confidence": 0.95,
      "bbox": { "x": 10, "y": 10, "width": 80, "height": 15 }
    }
  ],
  "raw_text": "full transcription of Question ${qNum}",
  "overall_ocr_confidence": 0.95,
  "has_diagram": false
}
Important: Use the ACTUAL text/math written by the student for Question ${qNum}. Report the 1-based PDF "page_number" where the student's answer to Question ${qNum} STARTS, and "question_bbox" as percentages (0-100) of that page.`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (ext === ".docx") {
      const docxText = await extractDocxText(params.imagePath);
      if (!docxText) return buildUnreadablePlaceholder(qNum, "Could not read DOCX contents.");
      parts.push({ text: `${prompt}\n\nStudent Document Text:\n${docxText}` });
    } else if (ext === ".doc") {
      return buildUnreadablePlaceholder(qNum, "Legacy .doc format requires manual review or conversion to .docx/.pdf.");
    } else {
      const mimeType = MIME_BY_EXT[ext] ?? "image/png";
      const fileBytes = await fs.readFile(params.imagePath);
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

    const parsedJson = parseGeminiJson(response.text ?? "{}");
    const parsed = extractionOutputSchema.safeParse(parsedJson);
    if (!parsed.success) {
      console.error(`Extraction Zod mismatch for Q${qNum}:`, parsed.error.flatten());
      return buildUnreadablePlaceholder(qNum, "OCR structure validation failed; inspect original sheet.");
    }

    return {
      ...parsed.data,
    };
  } catch (err) {
    console.error(`Gemini Vision error for Q${qNum}:`, err);
    return buildUnreadablePlaceholder(
      qNum,
      err instanceof Error ? err.message : "Vision API call failed."
    );
  }
}

/**
 * Extracts all questions on a multi-page answer sheet in ONE Gemini Vision call,
 * preserving exact question-to-page mapping and avoiding rate-limit errors.
 */
export async function extractAllQuestionsFromSheet(params: {
  filePath: string;
  questions: Array<{ questionNumber: number; questionText: string }>;
}): Promise<Map<number, ExtractionResult>> {
  const map = new Map<number, ExtractionResult>();
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    for (const q of params.questions) {
      map.set(
        q.questionNumber,
        buildUnreadablePlaceholder(q.questionNumber, "AI extraction is not configured (GEMINI_API_KEY missing).")
      );
    }
    return map;
  }

  const ext = path.extname(params.filePath).toLowerCase();
  try {
    const ai = new GoogleGenAI({ apiKey });
    const qListDesc = params.questions
      .map((q) => `- Question ${q.questionNumber}: ${q.questionText}`)
      .join("\n");

    const prompt = `You are a multi-page handwritten exam OCR engine (physics, maths, statistics).
Transcribe the student's answer for EVERY question listed below from the attached answer sheet. Keep multi-part answers labelled exactly as written, e.g. one step per part such as "(a) P = 3/8".
Questions on this exam:
${qListDesc}

Return ONLY valid JSON matching:
{
  "questions": [
    {
      "question_number": 1,
      "page_number": 1,
      "anchor_text": "the question label exactly as written on the sheet, e.g. QUESTION #01",
      "question_bbox": { "x": 5, "y": 10, "width": 90, "height": 35 },
      "steps": [
        {
          "step": 1,
          "content": "exact transcribed text or calculation",
          "latex": "LaTeX math (use \\\\text{...} for prose if needed, or omit latex for plain text)",
          "type": "formula | substitution | calculation | diagram | unit | final_answer | explanation",
          "ocr_confidence": 0.95,
          "bbox": { "x": 10, "y": 10, "width": 80, "height": 12 }
        }
      ],
      "raw_text": "full transcription for this question",
      "overall_ocr_confidence": 0.95,
      "has_diagram": false
    }
  ]
}
CRITICAL RULES:
1. Report the exact 1-based PDF "page_number" of the page on which each question's solution STARTS, and read the page header/label ("anchor_text") to be certain. Pages are numbered in file order starting at 1.
2. "question_bbox" is the region (percent of that page, 0-100) that holds the answer.
3. Never invent or copy content from another question. If a question is blank/unanswered, set 1 step with content "No answer found" and ocr_confidence: 0.4.`;

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (ext === ".docx") {
      const docxText = await extractDocxText(params.filePath);
      if (!docxText) {
        for (const q of params.questions) {
          map.set(q.questionNumber, buildUnreadablePlaceholder(q.questionNumber, "Empty DOCX file."));
        }
        return map;
      }
      parts.push({ text: `${prompt}\n\nDocument Text:\n${docxText}` });
    } else if (ext === ".doc") {
      for (const q of params.questions) {
        map.set(q.questionNumber, buildUnreadablePlaceholder(q.questionNumber, "Legacy .doc requires manual review."));
      }
      return map;
    } else {
      const mimeType = MIME_BY_EXT[ext] ?? "image/png";
      const fileBytes = await fs.readFile(params.filePath);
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

    const parsedJson = parseGeminiJson(response.text ?? "{}");
    const parsed = batchExtractionOutputSchema.safeParse(parsedJson);
    if (!parsed.success) {
      console.error("Batch extraction Zod mismatch:", parsed.error.flatten());
      // Fallback per-question so we still preserve partial extractions if needed
      for (const q of params.questions) {
        const single = await extractHandwrittenSolution({
          imagePath: params.filePath,
          questionContext: q.questionText,
          questionNumber: q.questionNumber,
        });
        map.set(q.questionNumber, single);
      }
      return map;
    }

    for (const item of parsed.data.questions) {
      map.set(item.question_number, {
        ...item,
      });
    }

    // Ensure every expected question has an entry
    for (const q of params.questions) {
      if (!map.has(q.questionNumber)) {
        map.set(
          q.questionNumber,
          buildUnreadablePlaceholder(q.questionNumber, "Question not located on sheet.")
        );
      }
    }

    return map;
  } catch (err) {
    console.error("Batch extraction error:", err);
    for (const q of params.questions) {
      map.set(
        q.questionNumber,
        buildUnreadablePlaceholder(
          q.questionNumber,
          err instanceof Error ? err.message : "Vision extraction failed."
        )
      );
    }
    return map;
  }
}
