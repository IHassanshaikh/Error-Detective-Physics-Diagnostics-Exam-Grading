import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { aggregateMistakeProfiles } from "@/lib/mistakeAggregation";

export async function GET() {
  try {
    const session = await requireAuth("STUDENT");
    const studentId = session.studentProfileId!;

    const profiles = await prisma.mistakeProfile.findMany({
      where: { studentId },
    });

    const submissions = await prisma.studentSubmission.findMany({
      where: { studentId, status: "ANALYZED" },
      include: { evaluationResult: { include: { detectedErrors: true } } },
      orderBy: { createdAt: "asc" },
    });

    const aggregated = aggregateMistakeProfiles(profiles);
    const totalErrors = aggregated.reduce((acc, p) => acc + p.errorCount, 0);

    const distribution = aggregated.map((p) => ({
      ...p,
      shareOfErrors: totalErrors > 0 ? Math.round((p.errorCount / totalErrors) * 100) : 0,
    }));

    const trend = submissions.map((s, idx) => {
      const ev = s.evaluationResult;
      const pct = ev && ev.maximumMarks > 0 ? Math.round((ev.aiAwardedMarks / ev.maximumMarks) * 100) : 0;
      return {
        attempt: `#${idx + 1}`,
        accuracy: pct,
        errors: ev?.detectedErrors.length ?? 0,
      };
    });

    const recommendations: string[] = [];
    for (const item of distribution.filter((d) => d.errorCount > 0).slice(0, 3)) {
      recommendations.push(
        `You made ${item.label.toLowerCase()} mistakes in ${item.errorCount} of ${item.opportunities} evaluated problems (${item.errorRate}% error rate). Focus on targeted ${item.label.toLowerCase()} drills.`
      );
    }

    return NextResponse.json({
      distribution,
      trend,
      recommendations,
      totalSubmissions: submissions.length,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to load Mistake DNA" }, { status: 500 });
  }
}
