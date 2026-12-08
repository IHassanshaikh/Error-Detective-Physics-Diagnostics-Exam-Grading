import fs from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { resolveUploadValue, saveUploadedFile } from "@/lib/storage";
import { extractQuestionsFromPaper } from "@/services/ai/extractQuestions";
import { GeminiResponseFormatError, GeminiUnavailableError } from "@/services/ai/geminiHelper";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  let savedPath: string | null = null;
  try {
    const session = await requireAuth("EXAMINER");
    const formData = await req.formData();
    const file = await resolveUploadValue(formData.get("file"), session.userId);

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a question sheet (PDF, DOC/DOCX, JPG, or PNG)." },
        { status: 400 }
      );
    }

    // Question sheets are parsed once and discarded, so they are not kept in persistent storage.
    const saved = await saveUploadedFile(file, "extractedImages", { persist: false });
    savedPath = saved.absolutePath;
    const result = await extractQuestionsFromPaper(saved.absolutePath);

    return NextResponse.json({
      fileName: saved.originalName,
      ...result,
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
    console.error("Extract questions error:", err);
    return NextResponse.json({ error: msg || "Question extraction failed" }, { status: 400 });
  } finally {
    if (savedPath) {
      await fs.unlink(savedPath).catch(() => undefined);
    }
  }
}
