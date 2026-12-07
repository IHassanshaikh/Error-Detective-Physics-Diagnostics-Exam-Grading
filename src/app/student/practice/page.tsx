"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { readApiJson } from "@/lib/safeFetchJson";

interface PracticeItem {
  id: string;
  title: string;
  topic: string;
  targetCategory: string;
  difficulty: string;
  questionText: string;
  expectedFormula: string;
  hint: string;
}

export default function StudentPracticePage() {
  const [questions, setQuestions] = useState<PracticeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetch("/api/student/practice")
      .then((r) => readApiJson<{ questions?: PracticeItem[]; error?: string }>(r, "Failed to load practice").then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) setError(d.error || "Could not load practice questions.");
        else setQuestions(d.questions || []);
        setLoading(false);
      })
      .catch(() => {
        setError("Network error loading practice questions.");
        setLoading(false);
      });
  }, []);

  return (
    <AppShell
      role="STUDENT"
      title="Targeted Practice"
      subtitle="Problems prioritized by your Mistake DNA profile"
    >
      {loading ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          Loading targeted practice problems...
        </div>
      ) : error ? (
        <div role="alert" className="bg-white rounded-xl border border-[#F4C2C2] p-8 text-sm text-[#D94B4B]">
          {error}
        </div>
      ) : questions.length === 0 ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          No practice questions available yet.
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {questions.map((q) => (
            <div key={q.id} className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <StatusBadge variant="accent">{q.targetCategory}</StatusBadge>
                <span className="text-xs font-mono-tech text-[#697586]">{q.difficulty}</span>
              </div>
              <h2 className="text-base font-bold text-[#17212B]">{q.title}</h2>
              <p className="text-sm text-[#697586] leading-relaxed">{q.questionText}</p>

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setRevealed((r) => ({ ...r, [q.id]: !r[q.id] }))}
                  className="text-xs font-semibold text-[#1E293B] hover:underline cursor-pointer"
                >
                  {revealed[q.id] ? "Hide Hint & Formula" : "Show Hint & Formula"}
                </button>
                <Link
                  href="/student/check"
                  className="text-xs font-semibold text-[#21865B] hover:underline"
                >
                  Solve &amp; Check →
                </Link>
              </div>

              {revealed[q.id] && (
                <div className="rounded-lg bg-[#17232D] text-[#E4E8ED] p-4 space-y-1.5 text-xs">
                  <div className="font-mono-tech text-[#5ED3DF]">Formula: {q.expectedFormula}</div>
                  <div>{q.hint}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
