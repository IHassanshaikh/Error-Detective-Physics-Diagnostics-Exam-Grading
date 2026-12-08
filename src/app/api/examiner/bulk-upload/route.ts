import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { resolveUploadValues, saveUploadedFile } from "@/lib/storage";
import { checkingModeSchema } from "@/lib/validation";
import { evaluateSheetsConcurrently } from "@/services/evaluation/evaluateSheet";
import type { CheckingMode } from "@/types";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const formData = await req.formData();

    const examId = String(formData.get("examId") ?? "");
    const selectedStudentId = String(formData.get("studentId") ?? "");
    const parsedMode = checkingModeSchema.safeParse(String(formData.get("checkingMode") ?? "BALANCED"));
    if (!parsedMode.success) {
      return NextResponse.json({ error: "Invalid checkingMode" }, { status: 400 });
    }
    const checkingMode: CheckingMode = parsedMode.data;
    const files = await resolveUploadValues(formData.getAll("files"), session.userId);

    if (!examId || files.length === 0) {
      return NextResponse.json(
        { error: "examId and at least one answer sheet file are required." },
        { status: 400 }
      );
    }

    const exam = await prisma.exam.findFirst({
      where: { id: examId, examinerId: session.examinerProfileId! },
      include: { questions: true },
    });
    if (!exam) {
      return NextResponse.json({ error: "Examination not found" }, { status: 404 });
    }
    if (exam.questions.length === 0) {
      return NextResponse.json(
        { error: "Please add at least one question to the exam before evaluating sheets." },
        { status: 400 }
      );
    }

    let defaultStudentId = selectedStudentId;
    if (!defaultStudentId || defaultStudentId === "auto") {
      const firstStudent = await prisma.studentProfile.findFirst();
      if (!firstStudent) {
        return NextResponse.json({ error: "No student record found." }, { status: 400 });
      }
      defaultStudentId = firstStudent.id;
    } else {
      const studentExists = await prisma.studentProfile.findUnique({
        where: { id: defaultStudentId },
        select: { id: true },
      });
      if (!studentExists) {
        return NextResponse.json({ error: "Selected student record was not found." }, { status: 404 });
      }
    }

    const uploaded: Array<{ answerSheetId: string; fileName: string }> = [];
    for (const file of files) {
      const saved = await saveUploadedFile(file, "answerSheets");

      await prisma.studentExam.upsert({
        where: { studentId_examId: { studentId: defaultStudentId, examId } },
        create: { studentId: defaultStudentId, examId, status: "SUBMITTED" },
        update: { status: "SUBMITTED" },
      });

      const sheet = await prisma.answerSheet.create({
        data: {
          examId,
          studentId: defaultStudentId,
          filePath: saved.relativePath,
          originalName: saved.originalName,
          mimeType: saved.mimeType,
          fileSize: saved.fileSize,
          pageCount: saved.pageCount,
          status: "UPLOADED",
        },
      });

      uploaded.push({ answerSheetId: sheet.id, fileName: saved.originalName });
    }

    const outcomes = await evaluateSheetsConcurrently(uploaded.map((u) => u.answerSheetId), checkingMode);
    const results = uploaded.map((u, i) => ({ ...u, ...outcomes[i] }));
    if (results.every((r) => !r.ok)) {
      return NextResponse.json(
        { error: `Upload saved, but evaluation failed: ${results[0]?.error ?? "unknown error"}`, examId, results },
        { status: 502 }
      );
    }

    return NextResponse.json({
      examId,
      processedCount: results.length,
      results,
    }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Bulk upload error:", err);
    const safeMsg =
      msg.includes("File size") || msg.includes("allowed") || msg.includes("File contents") || msg.includes("upload")
        ? msg
        : "Bulk upload failed";
    return NextResponse.json({ error: safeMsg }, { status: 400 });
  }
}
