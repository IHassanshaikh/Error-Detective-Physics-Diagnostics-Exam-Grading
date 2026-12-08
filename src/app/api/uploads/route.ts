import { NextRequest, NextResponse } from "next/server";
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { getCurrentSession } from "@/lib/auth";
import { INCOMING_BLOB_PREFIX, isDirectUploadEnabled } from "@/lib/storage";

/**
 * Direct browser -> Vercel Blob uploads. Serverless requests are capped at ~4.5 MB,
 * so large answer sheets are uploaded straight to private Blob storage and the API
 * routes receive only a reference to them.
 */

const ALLOWED_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/octet-stream",
];

export async function GET() {
  return NextResponse.json({ enabled: isDirectUploadEnabled() });
}

export async function POST(req: NextRequest) {
  if (!isDirectUploadEnabled()) {
    return NextResponse.json({ error: "Direct uploads are not configured" }, { status: 501 });
  }
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as HandleUploadBody;
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const prefix = `${INCOMING_BLOB_PREFIX}${session.userId}/`;
        if (!pathname.startsWith(prefix) || pathname.includes("..")) {
          throw new Error("Invalid upload path");
        }
        return {
          allowedContentTypes: ALLOWED_CONTENT_TYPES,
          maximumSizeInBytes: 15 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Upload failed";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
