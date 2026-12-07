import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  try {
    const session = await requireAuth("EXAMINER");
    const examinerId = session.examinerProfileId!;

    const exams = await prisma.exam.findMany({
      where: { examinerId },
      include: {
        questions: true,
        answerSheets: {
          include: {
            student: { include: { user: { select: { name: true, email: true } } } },
            questionAnswers: {
              include: {
                evaluationResult: {
                  include: { detectedErrors: true },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const totalExams = exams.length;
    let totalStudentsEvaluated = 0;
    let pendingEvaluations = 0;
    let completedEvaluations = 0;
    let scoreSum = 0;
    let scoreCount = 0;

    const questionErrorStats: Record<string, { label: string; errors: number; total: number }> = {};

    for (const exam of exams) {
      for (const sheet of exam.answerSheets) {
        if (sheet.status === "APPROVED" || sheet.status === "EVALUATED") {
          totalStudentsEvaluated++;
        }
        if (sheet.status === "APPROVED") {
          completedEvaluations++;
        } else {
          pendingEvaluations++;
        }

        for (const qa of sheet.questionAnswers) {
          const ev = qa.evaluationResult;
          if (!ev) continue;
          const finalScore = ev.finalApprovedMarks ?? ev.examinerAdjustedMarks ?? ev.aiAwardedMarks;
          if (ev.maximumMarks > 0) {
            scoreSum += (finalScore / ev.maximumMarks) * 100;
            scoreCount++;
          }
          const q = exam.questions.find((qq) => qq.id === qa.questionId);
          const qKey = qa.questionId;
          if (!questionErrorStats[qKey]) {
            questionErrorStats[qKey] = {
              label: `${exam.title} · Q${q?.questionNumber ?? "?"}`,
              errors: 0,
              total: 0,
            };
          }
          questionErrorStats[qKey].total++;
          if (ev.detectedErrors.length > 0) {
            questionErrorStats[qKey].errors++;
          }
        }
      }
    }

    const highErrorQuestions = Object.values(questionErrorStats)
      .map((q) => ({
        label: q.label,
        errorRate: q.total > 0 ? Math.round((q.errors / q.total) * 100) : 0,
        attempts: q.total,
      }))
      .sort((a, b) => b.errorRate - a.errorRate)
      .slice(0, 5);

    const recentActivity = await prisma.auditLog.findMany({
      where: { examinerUserId: session.userId },
      orderBy: { createdAt: "desc" },
      take: 6,
      include: {
        evaluation: {
          include: {
            questionAnswer: {
              include: {
                question: { select: { questionNumber: true } },
                answerSheet: { include: { exam: { select: { title: true } } } },
              },
            },
          },
        },
      },
    });

    return NextResponse.json({
      stats: {
        totalExams,
        totalStudentsEvaluated,
        pendingEvaluations,
        completedEvaluations,
        averageClassScore: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : 0,
      },
      highErrorQuestions,
      recentExams: exams.slice(0, 5).map((e) => ({
        id: e.id,
        title: e.title,
        subject: e.subject,
        checkingMode: e.checkingMode,
        totalMarks: e.totalMarks,
        questionCount: e.questions.length,
        sheetCount: e.answerSheets.length,
        status: e.status,
      })),
      recentActivity,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Examiner dashboard error:", err);
    return NextResponse.json({ error: "Failed to load dashboard" }, { status: 500 });
  }
}
