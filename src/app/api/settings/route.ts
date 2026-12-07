import { NextRequest, NextResponse } from "next/server";
import { prisma, isVercelTemporaryDb } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { parseJsonBody, settingsUpdateSchema } from "@/lib/validation";

export async function GET() {
  try {
    const session = await requireAuth();
    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        studentProfile: {
          select: {
            rollNumber: true,
            gradeLevel: true,
            targetSubject: true,
            preferredMode: true,
          },
        },
        examinerProfile: {
          select: {
            department: true,
            institution: true,
            defaultMode: true,
          },
        },
      },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    return NextResponse.json({
      user,
      environment: {
        storageMode: isVercelTemporaryDb() ? "temporary-sqlite" : "local-sqlite",
        pythonEngineConfigured: Boolean(process.env.PYTHON_ENGINE_URL?.trim()) || process.env.VERCEL !== "1",
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireAuth();
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = settingsUpdateSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (session.role === "STUDENT" && session.studentProfileId) {
      const profile = await prisma.studentProfile.update({
        where: { id: session.studentProfileId },
        data: {
          ...(d.preferredMode ? { preferredMode: d.preferredMode } : {}),
          ...(d.targetSubject ? { targetSubject: d.targetSubject } : {}),
          ...(d.rollNumber !== undefined ? { rollNumber: d.rollNumber } : {}),
          ...(d.gradeLevel !== undefined ? { gradeLevel: d.gradeLevel } : {}),
        },
      });
      return NextResponse.json({ profile });
    }

    if (session.role === "EXAMINER" && session.examinerProfileId) {
      const profile = await prisma.examinerProfile.update({
        where: { id: session.examinerProfileId },
        data: {
          ...(d.defaultMode ? { defaultMode: d.defaultMode } : {}),
          ...(d.department !== undefined ? { department: d.department } : {}),
          ...(d.institution !== undefined ? { institution: d.institution } : {}),
        },
      });
      return NextResponse.json({ profile });
    }

    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
