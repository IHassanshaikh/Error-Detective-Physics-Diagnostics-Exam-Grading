import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { createQuestionSchema } from "@/lib/validation";
import { buildDefaultRubric } from "@/services/ai/rubric";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const body = await req.json();
    const parsed = createQuestionSchema.safeParse(body);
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
        ? d.rubrics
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
    const body = await req.json();
    const examId = String(body.examId ?? "");
    const items = Array.isArray(body.questions) ? body.questions : [];

    if (!examId || items.length === 0) {
      return NextResponse.json({ error: "examId and questions array required" }, { status: 400 });
    }

    const exam = await prisma.exam.findFirst({
      where: { id: examId, examinerId: session.examinerProfileId! },
    });
    if (!exam) {
      return NextResponse.json({ error: "Examination not found" }, { status: 404 });
    }

    const created = [];
    for (const q of items) {
      const maxMarks = Number(q.maximumMarks);
      if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
        return NextResponse.json(
          { error: `Please enter valid marks (> 0) for Question ${q.questionNumber}.` },
          { status: 400 }
        );
      }

      const questionText = String(q.questionText ?? "");
      const expectedFormula = String(q.expectedFormula ?? "");
      const expectedAnswer = String(q.expectedAnswer ?? "");
      const question = await prisma.examQuestion.create({
        data: {
          examId,
          questionNumber: Number(q.questionNumber),
          questionText,
          maximumMarks: maxMarks,
          expectedFormula,
          expectedAnswer,
          topic: String(q.topic || exam.subject || "General"),
          difficulty: "MEDIUM",
          rubrics: {
            create: buildDefaultRubric({ questionText, expectedFormula, expectedAnswer, maximumMarks: maxMarks }),
          },
        },
      });
      created.push(question);
    }

    return NextResponse.json({ questions: created }, { status: 201 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Batch create questions error:", err);
    return NextResponse.json({ error: "Failed to save extracted questions" }, { status: 500 });
  }
}
