"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";

export default function CreateExamPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [batch, setBatch] = useState("");
  const [description, setDescription] = useState("");
  const [totalMarks, setTotalMarks] = useState(40);
  const [checkingMode, setCheckingMode] = useState<"STRICT" | "BALANCED" | "LENIENT">("BALANCED");
  const [negativeMarking, setNegativeMarking] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/examiner/exams", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          subject,
          batch,
          description,
          totalMarks: Number(totalMarks),
          checkingMode,
          negativeMarking,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create exam");
        setLoading(false);
        return;
      }
      router.push(`/examiner/exams/${data.exam.id}`);
    } catch {
      setError("Network error creating examination.");
      setLoading(false);
    }
  }

  return (
    <AppShell
      role="EXAMINER"
      title="Create Examination"
      subtitle="Define examination metadata and default checking policy"
    >
      <div className="max-w-2xl bg-white rounded-xl border border-[#E4E8ED] p-8">
        {error && (
          <div className="mb-4 rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-3.5 py-2.5 text-xs font-medium text-[#D94B4B]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label className="block text-xs font-semibold text-[#17212B] mb-1.5">
              Examination Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Midterm Assessment: Newtonian Mechanics"
              className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#1E293B]"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Subject
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#1E293B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Class / Batch
              </label>
              <input
                type="text"
                value={batch}
                onChange={(e) => setBatch(e.target.value)}
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#1E293B]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Total Marks
              </label>
              <input
                type="number"
                min={1}
                required
                value={totalMarks}
                onChange={(e) => setTotalMarks(Number(e.target.value))}
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm font-mono-tech focus:outline-none focus:border-[#1E293B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Checking Mode
              </label>
              <select
                value={checkingMode}
                onChange={(e) => setCheckingMode(e.target.value as "STRICT" | "BALANCED" | "LENIENT")}
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#1E293B]"
              >
                <option value="STRICT">Strict (Formal Exam)</option>
                <option value="BALANCED">Balanced (Recommended)</option>
                <option value="LENIENT">Lenient (Formative)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#17212B] mb-1.5">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Topics covered, rounding tolerances, or special instructions..."
              className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#1E293B]"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs font-medium text-[#17212B] cursor-pointer">
            <input
              type="checkbox"
              checked={negativeMarking}
              onChange={(e) => setNegativeMarking(e.target.checked)}
              className="rounded border-[#E4E8ED]"
            />
            Enable optional negative marking for completely incorrect responses (disabled by default)
          </label>

          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            {loading ? "Creating..." : "Create Examination & Configure Questions"}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
