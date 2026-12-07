import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { createExamSchema, parseJsonBody } from "@/lib/validation";

export async function GET() {
  try {
    const session = await requireAuth("EXAMINER");
    const exams = await prisma.exam.findMany({
      where: { examinerId: session.examinerProfileId! },
      include: {
        questions: { orderBy: { questionNumber: "asc" } },
        answerSheets: {
          include: {
            student: { include: { user: { select: { name: true, email: true } } } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ exams });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to load exams" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = createExamSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const exam = await prisma.exam.create({
      data: {
        examinerId: session.examinerProfileId!,
        title: d.title,
        subject: d.subject,
        batch: d.batch,
        description: d.description,
        examDate: d.examDate ? new Date(d.examDate) : new Date(),
        totalMarks: d.totalMarks,
        checkingMode: d.checkingMode,
        negativeMarking: d.negativeMarking,
        negativeMarkFraction: d.negativeMarkFraction,
        roundingTolerance: d.roundingTolerance,
        status: "ACTIVE",
      },
    });

    return NextResponse.json({ exam }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Create exam error:", err);
    return NextResponse.json({ error: "Failed to create exam" }, { status: 500 });
  }
}
