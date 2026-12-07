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

    const sheet = await prisma.answerSheet.findUnique({
      where: { id },
      include: {
        exam: {
          include: {
            questions: { orderBy: { questionNumber: "asc" }, include: { rubrics: true } },
          },
        },
        student: { include: { user: { select: { name: true, email: true } } } },
        questionAnswers: {
          include: {
            question: true,
            evaluationResult: {
              include: {
                criteria: true,
                detectedErrors: true,
                auditLogs: {
                  orderBy: { createdAt: "desc" },
                  include: { examiner: { select: { name: true } } },
                },
              },
            },
          },
          orderBy: { question: { questionNumber: "asc" } },
        },
      },
    });

    if (!sheet || sheet.exam.examinerId !== session.examinerProfileId) {
      return NextResponse.json({ error: "Answer sheet not found" }, { status: 404 });
    }

    return NextResponse.json({ answerSheet: sheet });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to load evaluation" }, { status: 500 });
  }
}
