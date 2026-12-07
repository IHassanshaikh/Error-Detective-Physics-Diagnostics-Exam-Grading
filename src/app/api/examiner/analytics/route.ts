import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  try {
    const session = await requireAuth("EXAMINER");
    const exams = await prisma.exam.findMany({
      where: { examinerId: session.examinerProfileId! },
      include: {
        questions: true,
        answerSheets: {
          include: {
            student: { include: { user: { select: { name: true } } } },
            questionAnswers: {
              include: {
                question: true,
                evaluationResult: { include: { detectedErrors: true } },
              },
            },
          },
        },
      },
    });

    const errorDistribution: Record<string, number> = {};
    const examSummaries = exams.map((exam) => {
      let totalAwarded = 0;
      let totalMax = 0;
      for (const sheet of exam.answerSheets) {
        for (const qa of sheet.questionAnswers) {
          const ev = qa.evaluationResult;
          if (!ev) continue;
          totalAwarded += ev.finalApprovedMarks ?? ev.examinerAdjustedMarks ?? ev.aiAwardedMarks;
          totalMax += ev.maximumMarks;
          for (const err of ev.detectedErrors) {
            errorDistribution[err.errorCategory] =
              (errorDistribution[err.errorCategory] ?? 0) + 1;
          }
        }
      }
      return {
        examId: exam.id,
        title: exam.title,
        sheets: exam.answerSheets.length,
        avgPercent: totalMax > 0 ? Math.round((totalAwarded / totalMax) * 100) : 0,
      };
    });

    const errorChart = Object.entries(errorDistribution).map(([category, count]) => ({
      category,
      count,
    }));

    return NextResponse.json({ examSummaries, errorChart });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to load analytics" }, { status: 500 });
  }
}
