import { PublicNavbar } from "@/components/ui/PublicNavbar";
import Link from "next/link";

export default function FeaturesPage() {
  const rows = [
    {
      module: "Student Workspace",
      items: [
        "Handwritten solution upload (JPG, PNG, PDF) with OpenCV contrast & deskew preprocessing",
        "Three-column analysis view: Original image with step bounding box, extracted LaTeX steps, and AI + SymPy diagnostics",
        "Mistake DNA profile tracking error rates normalized by opportunities",
        "Targeted practice recommendations grounded in recorded error categories",
      ],
    },
    {
      module: "Examiner Workspace",
      items: [
        "Exam & question-wise rubric builder with alternative method support",
        "Answer sheet upload mapped to student records",
        "Three checking policies: Strict, Balanced (default), and Lenient",
        "Question-wise review, mark adjustment with immutable audit logs, and final approval",
      ],
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA]">
      <PublicNavbar />
      <main className="max-w-5xl mx-auto px-6 py-12 space-y-8">
        <div>
          <h1 className="text-3xl font-bold text-[#17212B]">Platform Capabilities</h1>
          <p className="text-sm text-[#697586] mt-2">
            Built as a structured physics assessment system with local SQLite persistence.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {rows.map((r) => (
            <div key={r.module} className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#17212B]">{r.module}</h2>
              <ul className="space-y-2.5 text-sm text-[#697586]">
                {r.items.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#1E293B] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div>
          <Link
            href="/login"
            className="inline-flex px-5 py-2.5 rounded-lg bg-[#1E293B] text-white text-sm font-semibold hover:bg-[#0F172A]"
          >
            Sign in to try it
          </Link>
        </div>
      </main>
    </div>
  );
}
