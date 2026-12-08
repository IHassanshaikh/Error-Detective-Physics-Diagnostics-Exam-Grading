import { NextRequest, NextResponse } from "next/server";
import fs from "fs/promises";
import path from "path";
import { getCurrentSession, resolveSessionInDatabase } from "@/lib/auth";
import { getCanonicalRelativeStoragePath, materializeStorageFile, resolveStoragePath } from "@/lib/storage";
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
  if (!segments || segments.length === 0 || segments.some((s) => s === "." || s === ".." || s.includes("\\"))) {
    return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
  }

  let canonicalRel: string;
  let absPath: string;
  try {
    const joined = segments.join("/");
    absPath = resolveStoragePath(joined);
    canonicalRel = getCanonicalRelativeStoragePath(joined);
  } catch {
    return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
  }

  // Authorization check using canonicalized storage-relative path
  if (session.role === "STUDENT") {
    const ownedSubmission = await prisma.studentSubmission.findFirst({
      where: {
        studentId: session.studentProfileId,
        OR: [{ imagePath: canonicalRel }, { processedImagePath: canonicalRel }],
      },
      select: { id: true },
    });
    const ownedSheet = await prisma.answerSheet.findFirst({
      where: {
        studentId: session.studentProfileId,
        OR: [{ filePath: canonicalRel }, { processedPath: canonicalRel }],
      },
      select: { id: true },
    });
    if (!ownedSubmission && !ownedSheet) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  } else if (session.role === "EXAMINER") {
    const sheet = await prisma.answerSheet.findFirst({
      where: {
        exam: { examinerId: session.examinerProfileId },
        OR: [{ filePath: canonicalRel }, { processedPath: canonicalRel }],
      },
      select: { id: true },
    });
    const processed = sheet
      ? true
      : Boolean(
          await prisma.questionAnswer.findFirst({
            where: {
              croppedImagePath: canonicalRel,
              answerSheet: { exam: { examinerId: session.examinerProfileId } },
            },
            select: { id: true },
          })
        );
    if (!processed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  } else {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const data = await fs.readFile(await materializeStorageFile(canonicalRel));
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
