import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { aggregateMistakeProfiles } from "@/lib/mistakeAggregation";

export async function GET() {
  try {
    const session = await requireAuth("STUDENT");
    const profiles = await prisma.mistakeProfile.findMany({
      where: { studentId: session.studentProfileId! },
    });

    const topCategories = aggregateMistakeProfiles(profiles)
      .filter((p) => p.errorCount > 0)
      .slice(0, 2)
      .map((p) => p.category);

    const questions = await prisma.practiceQuestion.findMany({
      orderBy: { difficulty: "asc" },
    });

    const prioritized = questions.sort((a, b) => {
      const aMatch = topCategories.includes(a.targetCategory) ? 0 : 1;
      const bMatch = topCategories.includes(b.targetCategory) ? 0 : 1;
      return aMatch - bMatch;
    });

    return NextResponse.json({ questions: prioritized, focusCategories: topCategories });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return NextResponse.json({ error: "Failed to load practice questions" }, { status: 500 });
  }
}
