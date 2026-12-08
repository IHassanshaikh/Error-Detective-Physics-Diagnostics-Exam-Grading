import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { checkingModeSchema } from "@/lib/validation";
import { evaluateAnswerSheetById } from "@/services/evaluation/evaluateSheet";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const body = await req.json().catch(() => ({}));
    const answerSheetId = String(body.answerSheetId ?? "");
    if (!answerSheetId) {
      return NextResponse.json({ error: "answerSheetId is required" }, { status: 400 });
    }

    const mode = body.checkingMode ? checkingModeSchema.safeParse(body.checkingMode) : null;
    if (mode && !mode.success) {
      return NextResponse.json({ error: "Invalid checkingMode" }, { status: 400 });
    }

    const sheet = await prisma.answerSheet.findUnique({
      where: { id: answerSheetId },
      include: { exam: { select: { examinerId: true } } },
    });
    if (!sheet || sheet.exam.examinerId !== session.examinerProfileId) {
      return NextResponse.json({ error: "Answer sheet not found" }, { status: 404 });
    }

    // Single source of truth for evaluation (batch OCR -> page mapping -> verify -> grade -> persist).
    const result = await evaluateAnswerSheetById(answerSheetId, {
      overrideMode: mode?.success ? mode.data : undefined,
      force: body.force === true,
      onlyQuestionNumbers: Array.isArray(body.questionNumbers)
        ? body.questionNumbers.map(Number).filter(Number.isFinite)
        : undefined,
    });

    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (msg === "ANSWER_SHEET_FILE_MISSING") {
      return NextResponse.json(
        { error: "The uploaded answer sheet file is no longer available on the server. Please upload it again." },
        { status: 409 }
      );
    }
    console.error("Examiner evaluate error:", err);
    return NextResponse.json({ error: "Evaluation failed" }, { status: 500 });
  }
}
