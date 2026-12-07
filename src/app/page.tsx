import Link from "next/link";
import { PublicNavbar } from "@/components/ui/PublicNavbar";
import { CheckCircle2, AlertTriangle, ArrowRight, ShieldCheck, Cpu, Layers } from "lucide-react";

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA]">
      <PublicNavbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="max-w-6xl mx-auto px-6 pt-16 pb-14 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-[#EEF2F6] px-3 py-1 text-xs font-mono-tech font-medium text-[#1E293B]">
              PHYSICS ASSESSMENT & DIAGNOSTICS PLATFORM
            </div>
            <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#17212B] leading-[1.12]">
              Pinpoint the exact step where physics reasoning breaks down.
            </h1>
            <p className="text-base sm:text-lg text-[#697586] leading-relaxed max-w-2xl">
              Error Detective combines handwriting recognition, independent SymPy &amp; Pint
              verification, and deterministic rubric scoring — giving students Mistake DNA
              analytics and examiners transparent, question-wise marking control.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] text-white text-sm font-semibold transition-colors"
              >
                Launch Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/features"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white border border-[#E4E8ED] hover:border-[#1E293B] text-[#17212B] text-sm font-semibold transition-colors"
              >
                Explore Pipeline
              </Link>
            </div>
          </div>

          {/* Dark Equation & Diagnostic Preview Panel */}
          <div className="lg:col-span-5 bg-[#17232D] text-[#E4E8ED] rounded-xl border border-[#22313D] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#22313D] pb-3">
              <span className="text-xs font-mono-tech uppercase tracking-wider text-[#8FA0B2]">
                Step-by-Step Diagnostic Preview
              </span>
              <span className="text-xs font-mono-tech px-2 py-0.5 rounded bg-[#22313D] text-[#5ED3DF]">
                BALANCED MODE
              </span>
            </div>

            <div className="space-y-2.5 font-mono-tech text-sm">
              <div className="flex items-center justify-between rounded-lg bg-[#22313D] px-3.5 py-2.5 border-l-4 border-[#21865B]">
                <div>
                  <div className="text-[11px] text-[#8FA0B2]">STEP 1 · FORMULA</div>
                  <div className="text-white">F = m · a</div>
                </div>
                <CheckCircle2 className="h-4 w-4 text-[#21865B]" />
              </div>

              <div className="flex items-center justify-between rounded-lg bg-[#22313D] px-3.5 py-2.5 border-l-4 border-[#21865B]">
                <div>
                  <div className="text-[11px] text-[#8FA0B2]">STEP 2 · SUBSTITUTION</div>
                  <div className="text-white">10 = 2 · a</div>
                </div>
                <CheckCircle2 className="h-4 w-4 text-[#21865B]" />
              </div>

              <div className="flex items-center justify-between rounded-lg bg-[#2B1D22] px-3.5 py-2.5 border-l-4 border-[#D94B4B]">
                <div>
                  <div className="text-[11px] text-[#F4A6A6]">STEP 3 · FIRST ERROR (CALCULATION)</div>
                  <div className="text-white">a = 10  →  Expected: a = 10 / 2 = 5 m/s²</div>
                </div>
                <AlertTriangle className="h-4 w-4 text-[#D94B4B]" />
              </div>
            </div>

            <div className="pt-2 border-t border-[#22313D] flex items-center justify-between text-xs">
              <span className="text-[#8FA0B2]">SymPy + Pint Verification</span>
              <span className="font-mono-tech font-semibold text-white">6.0 / 10 Marks</span>
            </div>
          </div>
        </section>

        {/* Three Pillars */}
        <section className="max-w-6xl mx-auto px-6 py-12 grid md:grid-cols-3 gap-6">
          <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-2.5">
            <Cpu className="h-5 w-5 text-[#1E293B]" />
            <h2 className="text-base font-bold text-[#17212B]">AI + SymPy Verification</h2>
            <p className="text-sm text-[#697586] leading-relaxed">
              Vision models extract handwritten steps with bounding boxes, while SymPy and Pint
              independently verify algebraic equivalence and SI units.
            </p>
          </div>
          <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-2.5">
            <Layers className="h-5 w-5 text-[#1E293B]" />
            <h2 className="text-base font-bold text-[#17212B]">Three Checking Modes</h2>
            <p className="text-sm text-[#697586] leading-relaxed">
              One deterministic scoring engine driven by Strict, Balanced, or Lenient policies —
              preventing repeated deductions for a single upstream mistake.
            </p>
          </div>
          <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-2.5">
            <ShieldCheck className="h-5 w-5 text-[#1E293B]" />
            <h2 className="text-base font-bold text-[#17212B]">Examiner Authority</h2>
            <p className="text-sm text-[#697586] leading-relaxed">
              Original AI marks are never overwritten. Examiners review criterion-wise evidence,
              adjust marks with audit logs, and approve final results.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
