import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { clampPage } from "@/lib/pdf";
import { pageMappingSchema, parseJsonBody } from "@/lib/validation";

/** Examiner manually corrects which PDF page holds a question's answer. Survives re-evaluation. */
export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth("EXAMINER");
    const raw = await parseJsonBody(req);
    if (!raw.ok) {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
    const parsed = pageMappingSchema.safeParse(raw.data);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "questionAnswerId and a positive integer pageNumber are required." },
        { status: 400 }
      );
    }

    const { questionAnswerId, pageNumber: requested } = parsed.data;
    const qa = await prisma.questionAnswer.findUnique({
      where: { id: questionAnswerId },
      include: { answerSheet: { include: { exam: true } }, evaluationResult: true },
    });
    if (!qa || qa.answerSheet.exam.examinerId !== session.examinerProfileId) {
      return NextResponse.json({ error: "Question answer not found" }, { status: 404 });
    }

    const pageNumber = clampPage(requested, qa.answerSheet.pageCount);
    const updated = await prisma.questionAnswer.update({
      where: { id: qa.id },
      data: {
        pageNumber,
        pageSource: "EXAMINER",
        boundingBoxJson: pageNumber === qa.pageNumber ? qa.boundingBoxJson : null,
      },
    });

    if (qa.evaluationResult) {
      await prisma.auditLog.create({
        data: {
          evaluationId: qa.evaluationResult.id,
          examinerUserId: session.userId,
          action: "REMAP_PAGE",
          reason: `Answer page changed from ${qa.pageNumber} to ${pageNumber}`,
        },
      });
    }
    return NextResponse.json({ questionAnswer: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "UNAUTHORIZED") return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (msg === "FORBIDDEN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    console.error("Page mapping error:", err);
    return NextResponse.json({ error: "Failed to update page mapping" }, { status: 500 });
  }
}
