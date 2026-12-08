import { NextResponse } from "next/server";
import { prisma, hostedDbSource, isPersistentHostedDb, isPostgresDb, isVercelTemporaryDb } from "@/lib/prisma";
import { isBlobStorageEnabled, isDirectUploadEnabled } from "@/lib/storage";
import { isAuthSecretConfigured } from "@/lib/auth";
import { errorCode } from "@/lib/errorCode";
import { mathEngineStatus } from "@/services/mathematics/client";

export async function GET() {
  let dbOk = true;
  let dbError: string | undefined;
  const dbStart = performance.now();
  try {
    await prisma.user.count();
  } catch (err) {
    dbOk = false;
    // Code only: the message can contain host names or connection details.
    dbError = errorCode(err);
  }

  const dbMs = performance.now() - dbStart;

  const authSecretConfigured = isAuthSecretConfigured();
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const pythonEngineConfigured = Boolean(process.env.PYTHON_ENGINE_URL?.trim());
  const mathStart = performance.now();
  const mathEngine = await mathEngineStatus();
  const mathMs = performance.now() - mathStart;
  const ok = dbOk && authSecretConfigured;

  return NextResponse.json(
    {
      status: ok ? "ok" : "degraded",
      db: dbOk ? "connected" : "error",
      dbMode: isPostgresDb() ? "postgres" : isPersistentHostedDb() ? "hosted-libsql" : isVercelTemporaryDb() ? "temporary-sqlite" : "configured",
      // Names only (never values) so a mis-named integration variable can be diagnosed.
      dbEnv: hostedDbSource() ?? (Object.keys(process.env).filter((k) => /TURSO|LIBSQL/i.test(k)).join(",") || "none"),
      // "temporary" = per-instance /tmp on Vercel: uploads can vanish between requests.
      largeUploads: isDirectUploadEnabled() ? "direct-to-blob" : "limited-to-4.5MB",
      fileStorage: isBlobStorageEnabled() ? "vercel-blob" : process.env.VERCEL === "1" ? "temporary" : "local-disk",
      dbError,
      authSecretConfigured,
      geminiConfigured,
      pythonEngineConfigured,
      // "unreachable": answers are AI-graded only and every one is flagged for examiner review.
      mathEngine,
    },
    {
      status: ok ? 200 : 503,
      // Durations only (no hosts or values), to tell database latency apart from network latency.
      headers: { "Server-Timing": `db;dur=${dbMs.toFixed(0)}, math;dur=${mathMs.toFixed(0)}` },
    }
  );
}
