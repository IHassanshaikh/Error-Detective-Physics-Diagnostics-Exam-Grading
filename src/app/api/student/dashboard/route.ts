import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { aggregateMistakeProfiles } from "@/lib/mistakeAggregation";

export async function GET() {
  try {
    const session = await requireAuth("STUDENT");
    const studentId = session.studentProfileId!;

    const submissions = await prisma.studentSubmission.findMany({
      where: { studentId },
      include: {
        evaluationResult: {
          include: { detectedErrors: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const rawProfiles = await prisma.mistakeProfile.findMany({
      where: { studentId },
    });
    const mistakeProfiles = aggregateMistakeProfiles(rawProfiles);

    const totalSolved = submissions.length;
    let accuracySum = 0;
    let accuracyCount = 0;

    const recentAccuracies: number[] = [];
    for (const sub of submissions) {
      const ev = sub.evaluationResult;
      if (ev && ev.maximumMarks > 0) {
        const pct = (ev.aiAwardedMarks / ev.maximumMarks) * 100;
        accuracySum += pct;
        accuracyCount++;
        recentAccuracies.push(pct);
      }
    }

    const averageAccuracy = accuracyCount > 0 ? Math.round(accuracySum / accuracyCount) : 0;

    // Compare recent half vs older half for improvement percentage
    let improvementPercent = 0;
    if (recentAccuracies.length >= 2) {
      const mid = Math.floor(recentAccuracies.length / 2);
      const recentAvg =
        recentAccuracies.slice(0, mid).reduce((a, b) => a + b, 0) / mid;
      const olderAvg =
        recentAccuracies.slice(mid).reduce((a, b) => a + b, 0) /
        (recentAccuracies.length - mid);
      improvementPercent = Math.round(recentAvg - olderAvg);
    }

    // Only a category with at least one recorded error is a "top mistake".
    const topMistake = mistakeProfiles.find((p) => p.errorCount > 0);
    const topCategoryLabel = topMistake ? topMistake.label : "None recorded yet";

    const practiceQuestions = await prisma.practiceQuestion.findMany({
      where: topMistake ? { targetCategory: topMistake.category } : undefined,
      take: 3,
    });

    return NextResponse.json({
      stats: {
        totalSolved,
        averageAccuracy,
        improvementPercent,
        topMistakeCategory: topCategoryLabel,
        topMistakeRate: topMistake ? topMistake.errorRate : 0,
      },
      mistakeProfiles,
      recentSubmissions: submissions.slice(0, 6).map((s) => ({
        id: s.id,
        topic: s.topic,
        checkingMode: s.checkingMode,
        status: s.status,
        createdAt: s.createdAt,
        awardedMarks: s.evaluationResult?.aiAwardedMarks ?? null,
        maximumMarks: s.evaluationResult?.maximumMarks ?? null,
        primaryError:
          s.evaluationResult?.detectedErrors.find((e) => e.isFirstError)?.errorCategory ??
          null,
      })),
      recommendedPractice: practiceQuestions,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Student dashboard error:", err);
    return NextResponse.json({ error: "Failed to load dashboard" }, { status: 500 });
  }
}
