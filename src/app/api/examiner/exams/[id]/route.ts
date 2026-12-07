import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";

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
      include: { user: { select: { name: true, email: true } } },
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
    const body = await req.json();

    const exam = await prisma.exam.findFirst({
      where: { id, examinerId: session.examinerProfileId! },
    });
    if (!exam) {
      return NextResponse.json({ error: "Examination not found" }, { status: 404 });
    }

    const updated = await prisma.exam.update({
      where: { id },
      data: {
        checkingMode: body.checkingMode ?? exam.checkingMode,
        status: body.status ?? exam.status,
        negativeMarking:
          typeof body.negativeMarking === "boolean"
            ? body.negativeMarking
            : exam.negativeMarking,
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
