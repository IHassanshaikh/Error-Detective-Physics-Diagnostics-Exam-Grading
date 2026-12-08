import fs from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { resolveUploadValue, saveUploadedFile } from "@/lib/storage";
import { extractQuestionsFromPaper } from "@/services/ai/extractQuestions";
import { GeminiResponseFormatError, GeminiUnavailableError } from "@/services/ai/geminiHelper";

export const maxDuration = 120;

/**
 * Read the problem statement from an uploaded photo / PDF / Word file so students
 * don't have to retype it. The text is returned for the student to review and edit;
 * the file itself is not stored.
 */
export async function POST(req: NextRequest) {
  let savedPath: string | null = null;
  try {
    const session = await requireAuth("STUDENT");
    const formData = await req.formData();
    const file = await resolveUploadValue(formData.get("file"), session.userId);
    if (!file) {
      return NextResponse.json({ error: "Please attach the problem as a photo, PDF or Word file." }, { status: 400 });
    }

    const saved = await saveUploadedFile(file, "extractedImages", { persist: false });
    savedPath = saved.absolutePath;
    const result = await extractQuestionsFromPaper(saved.absolutePath);
    const questions = result.questions.filter((q) => q.questionText.trim());
    if (questions.length === 0) {
      return NextResponse.json({ error: "No question text could be read from this file. Please type it instead." }, { status: 422 });
    }

    const problemStatement =
      questions.length === 1
        ? questions[0].questionText.trim()
        : questions.map((q) => `Q${q.questionNumber}. ${q.questionText.trim()}`).join("\n\n");

    // Only the question text is returned: an AI-guessed "expected answer" could bias grading.
    return NextResponse.json({
      problemStatement: problemStatement.slice(0, 4000),
      questionCount: questions.length,
      // Lets the student pick the one question they solved from a multi-question paper.
      questions: questions.map((q) => ({ number: q.questionNumber, text: q.questionText.trim().slice(0, 4000) })),
      topic: questions[0].topic || "",
    });
  } catch (err) {
    if (err instanceof GeminiUnavailableError) {
      return NextResponse.json({ error: err.message }, { status: 503 });
    }
    if (err instanceof GeminiResponseFormatError) {
      console.error("Unreadable AI response:", err);
      return NextResponse.json({ error: "The AI could not read this file this time. Please try again." }, { status: 502 });
    }
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Problem statement extraction error:", err);
    return NextResponse.json({ error: msg || "Could not read the problem statement from this file." }, { status: 400 });
  } finally {
    if (savedPath) await fs.unlink(savedPath).catch(() => undefined);
  }
}
