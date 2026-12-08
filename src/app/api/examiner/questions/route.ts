import { NextRequest, NextResponse } from "next/server";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  batchQuestionsSchema,
  createQuestionSchema,
  parseJsonBody,
  updateQuestionSchema,
} from "@/lib/validation";
import { buildDefaultRubric, normalizeRubricToMax } from "@/services/ai/rubric";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = createQuestionSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const exam = await prisma.exam.findFirst({
      where: { id: d.examId, examinerId: session.examinerProfileId! },
    });
    if (!exam) {
      return NextResponse.json({ error: "Examination not found" }, { status: 404 });
    }

    const defaultRubrics =
      d.rubrics && d.rubrics.length > 0
        ? normalizeRubricToMax(d.rubrics, d.maximumMarks)
        : buildDefaultRubric({
            questionText: d.questionText,
            expectedFormula: d.expectedFormula,
            expectedAnswer: d.expectedAnswer,
            maximumMarks: d.maximumMarks,
          });

    const question = await prisma.examQuestion.create({
      data: {
        examId: d.examId,
        questionNumber: d.questionNumber,
        questionText: d.questionText,
        maximumMarks: d.maximumMarks,
        expectedAnswer: d.expectedAnswer,
        expectedFormula: d.expectedFormula,
        expectedStepsJson: JSON.stringify(d.expectedSteps),
        alternativeMethods: JSON.stringify(d.alternativeMethods),
        topic: d.topic,
        difficulty: d.difficulty,
        rubrics: {
          create: defaultRubrics,
        },
      },
      include: { rubrics: true },
    });

    return NextResponse.json({ question }, { status: 201 });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      return NextResponse.json(
        { error: "Question number already exists in this examination." },
        { status: 409 }
      );
    }
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Create question error:", err);
    return NextResponse.json({ error: "Failed to create question" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = batchQuestionsSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { examId, questions: items } = parsed.data;
    const exam = await prisma.exam.findFirst({
      where: { id: examId, examinerId: session.examinerProfileId! },
    });
    if (!exam) {
      return NextResponse.json({ error: "Examination not found" }, { status: 404 });
    }

    const nums = items.map((q) => q.questionNumber);
    if (new Set(nums).size !== nums.length) {
      return NextResponse.json(
        { error: "Duplicate question numbers in batch." },
        { status: 400 }
      );
    }

    const created = await prisma.$transaction(async (tx) => {
      const out = [];
      for (const q of items) {
        const question = await tx.examQuestion.create({
          data: {
            examId,
            questionNumber: q.questionNumber,
            questionText: q.questionText,
            maximumMarks: q.maximumMarks,
            expectedFormula: q.expectedFormula,
            expectedAnswer: q.expectedAnswer,
            topic: q.topic || exam.subject || "General",
            difficulty: q.difficulty,
            rubrics: {
              create: buildDefaultRubric({
                questionText: q.questionText,
                expectedFormula: q.expectedFormula,
                expectedAnswer: q.expectedAnswer,
                maximumMarks: q.maximumMarks,
              }),
            },
          },
          include: { rubrics: true },
        });
        out.push(question);
      }
      return out;
    }, TX_OPTIONS);

    return NextResponse.json({ questions: created }, { status: 201 });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      return NextResponse.json(
        { error: "One or more question numbers already exist in this examination." },
        { status: 409 }
      );
    }
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Batch create questions error:", err);
    return NextResponse.json({ error: "Failed to save extracted questions" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = updateQuestionSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const existing = await prisma.examQuestion.findUnique({
      where: { id: d.questionId },
      include: { exam: true, rubrics: true },
    });
    if (!existing || existing.exam.examinerId !== session.examinerProfileId) {
      return NextResponse.json({ error: "Question not found" }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const q = await tx.examQuestion.update({
        where: { id: d.questionId },
        data: {
          ...(d.questionNumber !== undefined ? { questionNumber: d.questionNumber } : {}),
          ...(d.questionText !== undefined ? { questionText: d.questionText } : {}),
          ...(d.maximumMarks !== undefined ? { maximumMarks: d.maximumMarks } : {}),
          ...(d.expectedAnswer !== undefined ? { expectedAnswer: d.expectedAnswer } : {}),
          ...(d.expectedFormula !== undefined ? { expectedFormula: d.expectedFormula } : {}),
          ...(d.topic !== undefined ? { topic: d.topic } : {}),
          ...(d.difficulty !== undefined ? { difficulty: d.difficulty } : {}),
        },
      });

      if (d.maximumMarks !== undefined && d.maximumMarks !== existing.maximumMarks && existing.rubrics.length > 0) {
        const rescaled = normalizeRubricToMax(existing.rubrics, d.maximumMarks);
        for (let i = 0; i < existing.rubrics.length; i++) {
          await tx.markingRubric.update({
            where: { id: existing.rubrics[i].id },
            data: { maximumMarks: rescaled[i].maximumMarks },
          });
        }
      }

      return tx.examQuestion.findUnique({
        where: { id: q.id },
        include: { rubrics: true },
      });
    }, TX_OPTIONS);

    return NextResponse.json({ question: updated });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") {
      return NextResponse.json(
        { error: "Question number already exists in this examination." },
        { status: 409 }
      );
    }
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Update question error:", err);
    return NextResponse.json({ error: "Failed to update question" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const questionId = req.nextUrl.searchParams.get("questionId") ?? "";
    if (!questionId) {
      return NextResponse.json({ error: "questionId is required" }, { status: 400 });
    }

    const existing = await prisma.examQuestion.findUnique({
      where: { id: questionId },
      include: { exam: { select: { examinerId: true } } },
    });
    if (!existing || existing.exam.examinerId !== session.examinerProfileId) {
      return NextResponse.json({ error: "Question not found" }, { status: 404 });
    }

    await prisma.examQuestion.delete({ where: { id: questionId } });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Delete question error:", err);
    return NextResponse.json({ error: "Failed to delete question" }, { status: 500 });
  }
}
