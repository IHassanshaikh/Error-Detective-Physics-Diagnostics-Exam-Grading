import { PublicNavbar } from "@/components/ui/PublicNavbar";

export default function AboutPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA]">
      <PublicNavbar />
      <main className="max-w-4xl mx-auto px-6 py-12 space-y-6">
        <h1 className="text-3xl font-bold text-[#17212B]">Architecture &amp; Principles</h1>
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4 text-sm text-[#697586] leading-relaxed">
          <p>
            <strong className="text-[#17212B]">1. Transparent Marking:</strong> Every awarded mark
            is tied to a rubric criterion and explicit evidence. Examiners can inspect why the
            system awarded partial credit and override any score without losing the original AI
            evaluation.
          </p>
          <p>
            <strong className="text-[#17212B]">2. First-Error Detection:</strong> Rather than
            penalizing a student repeatedly for one upstream arithmetic or sign error, the engine
            identifies the earliest incorrect step and marks downstream consequences as propagated.
          </p>
          <p>
            <strong className="text-[#17212B]">3. Local SQL Persistence:</strong> User accounts,
            examinations, rubrics, evaluations, Mistake DNA, and audit logs live in a local SQLite
            database via Prisma, while uploaded answer sheets remain in local server storage outside
            the public web root.
          </p>
        </div>
      </main>
    </div>
  );
}
