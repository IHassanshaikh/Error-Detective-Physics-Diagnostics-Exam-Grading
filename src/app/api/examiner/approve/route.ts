import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { approveEvaluationSchema } from "@/lib/validation";

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const body = await req.json();
    const parsed = approveEvaluationSchema.safeParse(body);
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
            answerSheet: { include: { exam: true } },
          },
        },
      },
    });

    if (
      !existing ||
      existing.questionAnswer?.answerSheet.exam.examinerId !== session.examinerProfileId
    ) {
      return NextResponse.json({ error: "Evaluation record not found" }, { status: 404 });
    }

    const previousMarks =
      existing.examinerAdjustedMarks ?? existing.aiAwardedMarks;
    const boundedAdjusted =
      typeof adjustedMarks === "number"
        ? Math.min(existing.maximumMarks, Math.max(0, adjustedMarks))
        : existing.examinerAdjustedMarks;

    const finalMarks = approve
      ? (boundedAdjusted ?? existing.aiAwardedMarks)
      : existing.finalApprovedMarks;

    const updated = await prisma.evaluationResult.update({
      where: { id: evaluationId },
      data: {
        // NEVER overwrite aiAwardedMarks!
        examinerAdjustedMarks: boundedAdjusted,
        finalApprovedMarks: finalMarks,
        examinerComment: comment ?? existing.examinerComment,
        examinerApproved: approve ? true : existing.examinerApproved,
        status: approve ? "APPROVED" : "REVIEWED",
      },
    });

    await prisma.auditLog.create({
      data: {
        evaluationId,
        examinerUserId: session.userId,
        action:
          typeof adjustedMarks === "number" && adjustedMarks !== previousMarks
            ? "ADJUST_MARKS"
            : "APPROVE_QUESTION",
        previousMarks,
        newMarks: boundedAdjusted ?? previousMarks,
        reason: comment || (approve ? "Examiner approved result" : "Examiner reviewed marks"),
      },
    });

    // Check if all questions on this answer sheet are now approved
    if (existing.questionAnswer) {
      const sheetId = existing.questionAnswer.answerSheetId;
      const allQas = await prisma.questionAnswer.findMany({
        where: { answerSheetId: sheetId },
        include: { evaluationResult: true },
      });
      const allApproved =
        allQas.length > 0 &&
        allQas.every((qa) => qa.evaluationResult?.examinerApproved);
      if (allApproved) {
        await prisma.answerSheet.update({
          where: { id: sheetId },
          data: { status: "APPROVED" },
        });
        await prisma.studentExam.updateMany({
          where: {
            studentId: existing.questionAnswer.answerSheet.studentId,
            examId: existing.questionAnswer.answerSheet.examId,
          },
          data: { status: "APPROVED" },
        });
      }
    }

    return NextResponse.json({ evaluation: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Approve error:", err);
    return NextResponse.json({ error: "Approval failed" }, { status: 500 });
  }
}
