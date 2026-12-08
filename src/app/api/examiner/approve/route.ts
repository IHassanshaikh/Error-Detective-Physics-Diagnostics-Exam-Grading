import { NextRequest, NextResponse } from "next/server";
import { prisma, TX_OPTIONS } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { approveEvaluationSchema, parseJsonBody } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = approveEvaluationSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { evaluationId, adjustedMarks, comment, approve } = parsed.data;

    const existing = await prisma.evaluationResult.findUnique({
      where: { id: evaluationId },
      include: {
        questionAnswer: {
          include: {
            answerSheet: {
              include: {
                exam: { include: { questions: { select: { id: true } } } },
              },
            },
          },
        },
      },
    });

    if (
      !existing ||
      !existing.questionAnswer ||
      !session.examinerProfileId ||
      existing.questionAnswer.answerSheet.exam.examinerId !== session.examinerProfileId
    ) {
      return NextResponse.json({ error: "Evaluation record not found" }, { status: 404 });
    }

    const allowNegative = Boolean(existing.questionAnswer.answerSheet.exam.negativeMarking);
    const minMarks = allowNegative ? -existing.maximumMarks : 0;

    if (typeof adjustedMarks === "number" && (adjustedMarks < minMarks || adjustedMarks > existing.maximumMarks)) {
      return NextResponse.json(
        {
          error: `Adjusted marks must be between ${minMarks} and ${existing.maximumMarks}.`,
        },
        { status: 400 }
      );
    }

    const previousMarks =
      existing.examinerAdjustedMarks ?? existing.aiAwardedMarks;
    const nextAdjusted =
      typeof adjustedMarks === "number" ? adjustedMarks : existing.examinerAdjustedMarks;

    const finalMarks = approve
      ? (nextAdjusted ?? existing.aiAwardedMarks)
      : null;

    const updated = await prisma.$transaction(async (tx) => {
      const evalUpdated = await tx.evaluationResult.update({
        where: { id: evaluationId },
        data: {
          // NEVER overwrite aiAwardedMarks!
          examinerAdjustedMarks: nextAdjusted,
          finalApprovedMarks: finalMarks,
          examinerComment: comment !== undefined ? comment : existing.examinerComment,
          examinerApproved: approve,
          status: approve ? "APPROVED" : "REVIEWED",
        },
      });

      const changedMarks =
        typeof nextAdjusted === "number" && nextAdjusted !== previousMarks;
      await tx.auditLog.create({
        data: {
          evaluationId,
          examinerUserId: session.userId,
          action: changedMarks ? "ADJUST_MARKS" : approve ? "APPROVE_QUESTION" : "ADD_COMMENT",
          previousMarks,
          newMarks: nextAdjusted ?? previousMarks,
          reason: comment || (approve ? "Examiner approved result" : "Examiner reviewed marks"),
        },
      });

      const qa = existing.questionAnswer!;
      const sheetId = qa.answerSheetId;
      const totalExamQuestions = qa.answerSheet.exam.questions.length;
      const allQas = await tx.questionAnswer.findMany({
        where: { answerSheetId: sheetId },
        include: { evaluationResult: true },
      });
      const allApproved =
        allQas.length >= totalExamQuestions &&
        allQas.length > 0 &&
        allQas.every((item) => item.evaluationResult?.examinerApproved);

      const sheetStatus = allApproved ? "APPROVED" : "EVALUATED";
      await tx.answerSheet.update({
        where: { id: sheetId },
        data: { status: sheetStatus },
      });
      await tx.studentExam.updateMany({
        where: {
          studentId: qa.answerSheet.studentId,
          examId: qa.answerSheet.examId,
        },
        data: { status: sheetStatus },
      });

      return evalUpdated;
    }, TX_OPTIONS);

    return NextResponse.json({ evaluation: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Approve error:", err);
    return NextResponse.json({ error: "Approval failed" }, { status: 500 });
  }
}
