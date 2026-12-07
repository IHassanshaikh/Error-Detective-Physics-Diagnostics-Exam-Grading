"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";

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
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    fetch("/api/student/practice")
      .then((r) => (r.ok ? r.json() : { questions: [] }))
      .then((d) => setQuestions(d.questions || []));
  }, []);

  return (
    <AppShell
      role="STUDENT"
      title="Targeted Practice"
      subtitle="Problems prioritized by your Mistake DNA profile"
    >
      <div className="grid md:grid-cols-2 gap-6">
        {questions.map((q) => (
          <div key={q.id} className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <StatusBadge variant="accent">{q.targetCategory}</StatusBadge>
              <span className="text-xs font-mono-tech text-[#697586]">{q.difficulty}</span>
            </div>
            <h2 className="text-base font-bold text-[#17212B]">{q.title}</h2>
            <p className="text-sm text-[#697586] leading-relaxed">{q.questionText}</p>

            <button
              onClick={() => setRevealed((r) => ({ ...r, [q.id]: !r[q.id] }))}
              className="text-xs font-semibold text-[#1E293B] hover:underline cursor-pointer"
            >
              {revealed[q.id] ? "Hide Hint & Formula" : "Show Hint & Formula"}
            </button>

            {revealed[q.id] && (
              <div className="rounded-lg bg-[#17232D] text-[#E4E8ED] p-4 space-y-1.5 text-xs">
                <div className="font-mono-tech text-[#5ED3DF]">Formula: {q.expectedFormula}</div>
                <div>{q.hint}</div>
              </div>
            )}
          </div>
        ))}
      </div>
    </AppShell>
  );
}
