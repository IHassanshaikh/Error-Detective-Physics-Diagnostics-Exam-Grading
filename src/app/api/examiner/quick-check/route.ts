import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { resolveUploadValues, saveUploadedFile } from "@/lib/storage";
import { checkingModeSchema } from "@/lib/validation";
import { buildDefaultRubric } from "@/services/ai/rubric";
import { evaluateSheetsConcurrently } from "@/services/evaluation/evaluateSheet";
import type { CheckingMode } from "@/types";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const formData = await req.formData();

    const files = await resolveUploadValues(formData.getAll("files"), session.userId);
    const totalMarks = Number(formData.get("totalMarks") ?? 10);
    const rawCount = Number(formData.get("questionCount") ?? 1);
    const questionCount = Number.isInteger(rawCount) ? Math.max(1, Math.min(50, rawCount)) : 0;
    const topic = String(formData.get("topic") ?? "").trim().slice(0, 100) || "General";
    const parsedMode = checkingModeSchema.safeParse(String(formData.get("checkingMode") ?? "BALANCED"));
    if (!parsedMode.success) {
      return NextResponse.json({ error: "Invalid checkingMode" }, { status: 400 });
    }
    const checkingMode: CheckingMode = parsedMode.data;
    if (questionCount < 1) {
      return NextResponse.json({ error: "questionCount must be an integer between 1 and 50." }, { status: 400 });
    }

    let questionMarks: number[] = [];
    try {
      const rawMarks = JSON.parse(String(formData.get("questionMarks") ?? "[]"));
      if (Array.isArray(rawMarks)) {
        questionMarks = rawMarks.map((n) => Number(n) || 0);
      }
    } catch {
      questionMarks = [];
    }

    let optionalAnswers: string[] = [];
    try {
      const rawAns = JSON.parse(String(formData.get("optionalAnswers") ?? "[]"));
      if (Array.isArray(rawAns)) {
        optionalAnswers = rawAns.map((s) => String(s ?? "").trim());
      }
    } catch {
      optionalAnswers = [];
    }

    let questionTexts: string[] = [];
    try {
      const rawTexts = JSON.parse(String(formData.get("questionTexts") ?? "[]"));
      if (Array.isArray(rawTexts)) {
        questionTexts = rawTexts.map((s) => String(s ?? "").trim());
      }
    } catch {
      questionTexts = [];
    }

    let expectedFormulas: string[] = [];
    try {
      const rawFormulas = JSON.parse(String(formData.get("expectedFormulas") ?? "[]"));
      if (Array.isArray(rawFormulas)) {
        expectedFormulas = rawFormulas.map((s) => String(s ?? "").trim());
      }
    } catch {
      expectedFormulas = [];
    }

    if (files.length === 0) {
      return NextResponse.json(
        { error: "Please upload at least one PDF, DOC/DOCX, or image file." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(totalMarks) || totalMarks <= 0) {
      return NextResponse.json({ error: "Total marks must be greater than 0." }, { status: 400 });
    }

    const defaultEach = Math.round((totalMarks / questionCount) * 4) / 4;
    const questionsPayload = Array.from({ length: questionCount }, (_, idx) => {
      const qNum = idx + 1;
      const qMax =
        questionMarks[idx] && questionMarks[idx] > 0 ? questionMarks[idx] : defaultEach;
      const optAns = optionalAnswers[idx] || "";
      const qText = questionTexts[idx] || `${topic} — Question ${qNum}`;
      const qFormula = expectedFormulas[idx] || "";
      return {
        questionNumber: qNum,
        questionText: qText,
        maximumMarks: qMax,
        expectedFormula: qFormula,
        expectedAnswer: optAns,
        topic,
        difficulty: "MEDIUM",
        rubrics: {
          create: buildDefaultRubric({
            questionText: qText,
            expectedFormula: qFormula,
            expectedAnswer: optAns,
            maximumMarks: qMax,
          }),
        },
      };
    });

    const firstStudent = await prisma.studentProfile.findFirst();
    if (!firstStudent) {
      return NextResponse.json({ error: "No student record available in database." }, { status: 400 });
    }

    const exam = await prisma.exam.create({
      data: {
        examinerId: session.examinerProfileId!,
        title: `Quick Check: ${topic} (${new Date().toLocaleDateString()})`,
        subject: topic,
        description: `Quick paper check (${questionCount} questions, ${totalMarks} total marks)`,
        totalMarks,
        checkingMode,
        status: "ACTIVE",
        questions: {
          create: questionsPayload,
        },
      },
    });

    const evaluatedSheets = [];
    for (const file of files) {
      const saved = await saveUploadedFile(file, "answerSheets");

      await prisma.studentExam.upsert({
        where: { studentId_examId: { studentId: firstStudent.id, examId: exam.id } },
        create: { studentId: firstStudent.id, examId: exam.id, status: "SUBMITTED" },
        update: { status: "SUBMITTED" },
      });

      const sheet = await prisma.answerSheet.create({
        data: {
          examId: exam.id,
          studentId: firstStudent.id,
          filePath: saved.relativePath,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          fileSize: saved.fileSize,
          pageCount: saved.pageCount,
          status: "UPLOADED",
        },
      });

      evaluatedSheets.push({ id: sheet.id, fileName: saved.originalName });
    }

    const outcomes = await evaluateSheetsConcurrently(evaluatedSheets.map((s) => s.id), checkingMode);
    if (outcomes.every((o) => !o.ok)) {
      return NextResponse.json(
        { error: `Sheets uploaded, but evaluation failed: ${outcomes[0]?.error ?? "unknown error"}`, examId: exam.id },
        { status: 502 }
      );
    }

    return NextResponse.json(
      {
        examId: exam.id,
        answerSheets: evaluatedSheets,
      },
      { status: 201 }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Quick check error:", err);
    const safeMsg =
      msg.includes("File size") || msg.includes("allowed") || msg.includes("File contents") || msg.includes("upload")
        ? msg
        : "Quick check failed";
    return NextResponse.json({ error: safeMsg }, { status: 400 });
  }
}
