import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { parseJsonBody, updateExamSchema } from "@/lib/validation";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth("EXAMINER");
    const { id } = await context.params;

    const exam = await prisma.exam.findFirst({
      where: { id, examinerId: session.examinerProfileId! },
      include: {
        questions: {
          orderBy: { questionNumber: "asc" },
          include: { rubrics: true },
        },
        answerSheets: {
          orderBy: { uploadedAt: "desc" },
          include: {
            student: { include: { user: { select: { name: true, email: true } } } },
            questionAnswers: {
              include: {
                question: true,
                evaluationResult: {
                  include: { criteria: true, detectedErrors: true },
                },
              },
            },
          },
        },
      },
    });

    if (!exam) {
      return NextResponse.json({ error: "Examination not found" }, { status: 404 });
    }

    const students = await prisma.studentProfile.findMany({
      select: {
        id: true,
        rollNumber: true,
        user: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ exam, students });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to load exam" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth("EXAMINER");
    const { id } = await context.params;
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = updateExamSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const exam = await prisma.exam.findFirst({
      where: { id, examinerId: session.examinerProfileId! },
    });
    if (!exam) {
      return NextResponse.json({ error: "Examination not found" }, { status: 404 });
    }

    const d = parsed.data;
    const updated = await prisma.exam.update({
      where: { id },
      data: {
        ...(d.title !== undefined ? { title: d.title } : {}),
        ...(d.subject !== undefined ? { subject: d.subject } : {}),
        ...(d.batch !== undefined ? { batch: d.batch } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.totalMarks !== undefined ? { totalMarks: d.totalMarks } : {}),
        ...(d.checkingMode !== undefined ? { checkingMode: d.checkingMode } : {}),
        ...(d.status !== undefined ? { status: d.status } : {}),
        ...(d.negativeMarking !== undefined ? { negativeMarking: d.negativeMarking } : {}),
        ...(d.negativeMarkFraction !== undefined ? { negativeMarkFraction: d.negativeMarkFraction } : {}),
        ...(d.roundingTolerance !== undefined ? { roundingTolerance: d.roundingTolerance } : {}),
      },
    });

    return NextResponse.json({ exam: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to update exam" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth("EXAMINER");
    const { id } = await context.params;

    const exam = await prisma.exam.findFirst({
      where: { id, examinerId: session.examinerProfileId! },
      select: { id: true },
    });
    if (!exam) {
      return NextResponse.json({ error: "Examination not found" }, { status: 404 });
    }

    await prisma.exam.delete({ where: { id } });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to delete exam" }, { status: 500 });
  }
}
