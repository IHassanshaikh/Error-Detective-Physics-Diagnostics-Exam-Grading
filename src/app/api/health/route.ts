import { NextResponse } from "next/server";
import { prisma, isPersistentHostedDb, isVercelTemporaryDb } from "@/lib/prisma";
import { isBlobStorageEnabled, isDirectUploadEnabled } from "@/lib/storage";
import { isAuthSecretConfigured } from "@/lib/auth";

export async function GET() {
  let dbOk = true;
  let dbError: string | undefined;
  try {
    await prisma.user.count();
  } catch (err) {
    dbOk = false;
    dbError = err instanceof Error ? err.message.slice(0, 300) : "Database check failed";
  }

  const authSecretConfigured = isAuthSecretConfigured();
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const pythonEngineConfigured = Boolean(process.env.PYTHON_ENGINE_URL?.trim());
  const ok = dbOk && authSecretConfigured;

  return NextResponse.json(
    {
      status: ok ? "ok" : "degraded",
      db: dbOk ? "connected" : "error",
      dbMode: isPersistentHostedDb() ? "hosted-libsql" : isVercelTemporaryDb() ? "temporary-sqlite" : "configured",
      // "temporary" = per-instance /tmp on Vercel: uploads can vanish between requests.
      largeUploads: isDirectUploadEnabled() ? "direct-to-blob" : "limited-to-4.5MB",
      fileStorage: isBlobStorageEnabled() ? "vercel-blob" : process.env.VERCEL === "1" ? "temporary" : "local-disk",
      dbError,
      authSecretConfigured,
      geminiConfigured,
      pythonEngineConfigured,
    },
    { status: ok ? 200 : 503 }
  );
}
