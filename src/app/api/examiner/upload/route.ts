import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { resolveUploadValue, saveUploadedFile } from "@/lib/storage";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const formData = await req.formData();

    const examId = String(formData.get("examId") ?? "");
    const studentId = String(formData.get("studentId") ?? "");
    const file = await resolveUploadValue(formData.get("file"), session.userId);

    if (!examId || !studentId || !(file instanceof File)) {
      return NextResponse.json(
        { error: "examId, studentId, and file are required." },
        { status: 400 }
      );
    }

    const exam = await prisma.exam.findFirst({
      where: { id: examId, examinerId: session.examinerProfileId! },
    });
    if (!exam) {
      return NextResponse.json({ error: "Examination not found" }, { status: 404 });
    }

    const student = await prisma.studentProfile.findUnique({ where: { id: studentId } });
    if (!student) {
      return NextResponse.json({ error: "Student not found" }, { status: 404 });
    }

    const saved = await saveUploadedFile(file, "answerSheets");

    await prisma.studentExam.upsert({
      where: { studentId_examId: { studentId, examId } },
      create: { studentId, examId, status: "SUBMITTED" },
      update: { status: "SUBMITTED" },
    });

    const answerSheet = await prisma.answerSheet.create({
      data: {
        examId,
        studentId,
        filePath: saved.relativePath,
        originalName: saved.originalName,
        mimeType: saved.mimeType,
        fileSize: saved.fileSize,
          pageCount: saved.pageCount,
        status: "UPLOADED",
      },
    });

    return NextResponse.json({ answerSheet }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Examiner upload error:", err);
    return NextResponse.json({ error: msg || "Upload failed" }, { status: 400 });
  }
}
