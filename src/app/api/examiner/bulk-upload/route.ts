import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { saveUploadedFile } from "@/lib/storage";
import { evaluateAnswerSheetById } from "@/services/evaluation/evaluateSheet";
import type { CheckingMode } from "@/types";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const formData = await req.formData();

    const examId = String(formData.get("examId") ?? "");
    const selectedStudentId = String(formData.get("studentId") ?? "");
    const checkingMode = (String(formData.get("checkingMode") ?? "BALANCED") as CheckingMode);
    const files = formData.getAll("files").filter((f): f is File => f instanceof File);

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

    // Fallback student if examiner didn't pick one for bulk upload
    let defaultStudentId = selectedStudentId;
    if (!defaultStudentId || defaultStudentId === "auto") {
      const firstStudent = await prisma.studentProfile.findFirst();
      if (!firstStudent) {
        return NextResponse.json({ error: "No student record found." }, { status: 400 });
      }
      defaultStudentId = firstStudent.id;
    }

    const results = [];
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

      const evaluated = await evaluateAnswerSheetById(sheet.id, checkingMode);
      results.push({
        answerSheetId: sheet.id,
        fileName: saved.originalName,
        evaluatedQuestionsCount: evaluated.evaluatedQuestions.length,
      });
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
    return NextResponse.json({ error: msg || "Bulk upload failed" }, { status: 400 });
  }
}
