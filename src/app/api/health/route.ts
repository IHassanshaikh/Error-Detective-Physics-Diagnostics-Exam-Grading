import { NextResponse } from "next/server";
import { prisma, isVercelTemporaryDb } from "@/lib/prisma";
import { isAuthSecretConfigured } from "@/lib/auth";

export async function GET() {
  let dbOk = true;
  let dbError: string | undefined;
  let userCount = 0;

  try {
    userCount = await prisma.user.count();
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
      dbMode: isVercelTemporaryDb() ? "temporary-sqlite" : "configured",
      userCount,
      dbError,
      authSecretConfigured,
      geminiConfigured,
      pythonEngineConfigured,
    },
    { status: ok ? 200 : 503 }
  );
}
