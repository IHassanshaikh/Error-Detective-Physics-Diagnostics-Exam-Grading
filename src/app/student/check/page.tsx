"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { readApiJson } from "@/lib/safeFetchJson";
import { Upload, Sparkles } from "lucide-react";

export default function StudentCheckSolutionPage() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [problemStatement, setProblemStatement] = useState("");
  const [expectedFormula, setExpectedFormula] = useState("");
  const [expectedAnswer, setExpectedAnswer] = useState("");
  const [checkingMode, setCheckingMode] = useState<"STRICT" | "BALANCED" | "LENIENT">("BALANCED");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file || busy) return;
    setError("");
    setBusy(true);

    try {
      const form = new FormData();
      form.append("topic", topic);
      form.append("problemStatement", problemStatement);
      form.append("expectedFormula", expectedFormula);
      form.append("expectedAnswer", expectedAnswer);
      form.append("checkingMode", checkingMode);
      form.append("action", "analyze");
      form.append("file", file);

      const res = await fetch("/api/student/submissions", {
        method: "POST",
        body: form,
      });
      const data = await readApiJson<{ error?: string; submission?: { id: string } }>(
        res,
        "Analysis failed"
      );
      if (!res.ok || !data.submission) {
        setError(data.error || "Analysis failed");
        setBusy(false);
        return;
      }

      router.push(`/student/analysis/${data.submission.id}`);
    } catch {
      setError("Network error submitting solution.");
      setBusy(false);
    }
  }

  return (
    <AppShell
      role="STUDENT"
      title="Check Handwritten Solution"
      subtitle="Upload your physics working to detect the earliest mistake and verify equations with SymPy"
    >
      <div className="max-w-2xl bg-white rounded-xl border border-[#E4E8ED] p-5 sm:p-8 space-y-6">
        {error && (
          <div role="alert" className="rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-3.5 py-2.5 text-xs font-medium text-[#D94B4B]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="check-topic" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Topic / Subject
              </label>
              <input
                id="check-topic"
                name="topic"
                list="topic-suggestions"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Kinematics, Probability, Calculus"
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm bg-white"
              />
              <datalist id="topic-suggestions">
                <option value="Mechanics" />
                <option value="Kinematics" />
                <option value="Electricity & Magnetism" />
                <option value="Calculus" />
                <option value="Algebra" />
                <option value="Probability" />
                <option value="Statistics" />
              </datalist>
            </div>
            <div>
              <label htmlFor="check-mode" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Checking Mode
              </label>
              <select
                id="check-mode"
                name="checkingMode"
                value={checkingMode}
                onChange={(e) => setCheckingMode(e.target.value as "STRICT" | "BALANCED" | "LENIENT")}
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm bg-white"
              >
                <option value="STRICT">Strict</option>
                <option value="BALANCED">Balanced (Recommended)</option>
                <option value="LENIENT">Lenient (Practice)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="check-problem" className="block text-xs font-semibold text-[#17212B] mb-1.5">
              Problem Statement
            </label>
            <textarea
              id="check-problem"
              name="problemStatement"
              required
              minLength={5}
              rows={2}
              value={problemStatement}
              onChange={(e) => setProblemStatement(e.target.value)}
              placeholder="Enter the physics or math question you solved (min 5 characters)..."
              className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="check-formula" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Reference Formula (Optional)
              </label>
              <input
                id="check-formula"
                name="expectedFormula"
                type="text"
                value={expectedFormula}
                onChange={(e) => setExpectedFormula(e.target.value)}
                placeholder="e.g. F = m*a"
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2 text-sm font-mono-tech"
              />
            </div>
            <div>
              <label htmlFor="check-answer" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Expected Answer (Optional)
              </label>
              <input
                id="check-answer"
                name="expectedAnswer"
                type="text"
                value={expectedAnswer}
                onChange={(e) => setExpectedAnswer(e.target.value)}
                placeholder="e.g. 5 m/s^2"
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2 text-sm font-mono-tech"
              />
            </div>
          </div>

          <div>
            <label htmlFor="check-file" className="block text-xs font-semibold text-[#17212B] mb-1.5">
              Handwritten Solution (JPG, JPEG, PNG, PDF)
            </label>
            <label
              htmlFor="check-file"
              className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#E4E8ED] hover:border-[#1E293B] focus-within:border-[#1E293B] focus-within:ring-2 focus-within:ring-[#1E293B] bg-[#F7F8FA] p-6 sm:p-8 cursor-pointer transition-colors"
            >
              <Upload className="h-6 w-6 text-[#1E293B] mb-2" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#17212B] text-center">
                {file ? file.name : "Choose solution image or PDF"}
              </span>
              <span className="text-xs text-[#697586] mt-1 text-center">
                Preprocessed with OpenCV deskew &amp; contrast enhancement
              </span>
              <input
                id="check-file"
                name="file"
                type="file"
                accept=".jpg,.jpeg,.png,.pdf"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={busy || !file}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {busy ? "Analyzing Steps & Verifying Math..." : "Analyze Solution"}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
