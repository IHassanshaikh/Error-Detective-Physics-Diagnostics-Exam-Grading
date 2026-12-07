import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { getCurrentSession, resolveSessionInDatabase } from "@/lib/auth";
import { resolveStoragePath } from "@/lib/storage";
import { isVercelTemporaryDb, prisma } from "@/lib/prisma";

const MIME_MAP: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const rawSession = await getCurrentSession();
  if (!rawSession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const session = isVercelTemporaryDb()
    ? await resolveSessionInDatabase(rawSession)
    : rawSession;

  const { path: segments } = await context.params;
  const relPath = segments.join("/");

  // Authorization check: students may only access files belonging to their own submissions or answer sheets
  if (session.role === "STUDENT") {
    const ownedSubmission = await prisma.studentSubmission.findFirst({
      where: {
        studentId: session.studentProfileId,
        OR: [{ imagePath: relPath }, { processedImagePath: relPath }],
      },
      select: { id: true },
    });
    const ownedSheet = await prisma.answerSheet.findFirst({
      where: {
        studentId: session.studentProfileId,
        OR: [{ filePath: relPath }, { processedPath: relPath }],
      },
      select: { id: true },
    });
    if (!ownedSubmission && !ownedSheet) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  // Examiners may only open files that belong to their own exams.
  if (session.role === "EXAMINER") {
    const sheet = await prisma.answerSheet.findFirst({
      where: {
        exam: { examinerId: session.examinerProfileId },
        OR: [{ filePath: relPath }, { processedPath: relPath }],
      },
      select: { id: true },
    });
    const processed = sheet
      ? true
      : Boolean(
          await prisma.questionAnswer.findFirst({
            where: {
              croppedImagePath: relPath,
              answerSheet: { exam: { examinerId: session.examinerProfileId } },
            },
            select: { id: true },
          })
        );
    // Question-sheet uploads (extracted-images) are only referenced transiently; allow the owner's session.
    if (!processed && !relPath.startsWith("extracted-images/")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  try {
    const absPath = resolveStoragePath(relPath);
    const data = await fs.readFile(absPath);
    const ext = path.extname(absPath).toLowerCase();
    const contentType = MIME_MAP[ext] ?? "application/octet-stream";

    return new NextResponse(data, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}
