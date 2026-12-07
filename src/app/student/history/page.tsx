"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface SubmissionItem {
  id: string;
  topic: string;
  checkingMode: string;
  status: string;
  createdAt: string;
  evaluationResult: {
    aiAwardedMarks: number;
    maximumMarks: number;
    firstErrorStep: number | null;
  } | null;
}

export default function StudentHistoryPage() {
  const [items, setItems] = useState<SubmissionItem[]>([]);

  useEffect(() => {
    fetch("/api/student/submissions")
      .then((r) => (r.ok ? r.json() : { submissions: [] }))
      .then((d) => setItems(d.submissions || []));
  }, []);

  return (
    <AppShell
      role="STUDENT"
      title="Submission History"
      subtitle="Review past physics solutions and step-by-step evaluations"
    >
      <div className="bg-white rounded-xl border border-[#E4E8ED] overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-[#F7F8FA] text-[#697586] text-xs">
            <tr>
              <th className="text-left font-semibold px-6 py-3">Topic</th>
              <th className="text-left font-semibold px-4 py-3">Mode</th>
              <th className="text-left font-semibold px-4 py-3">First Error</th>
              <th className="text-right font-semibold px-4 py-3">Score</th>
              <th className="text-right font-semibold px-6 py-3">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E8ED]">
            {items.map((s) => (
              <tr key={s.id}>
                <td className="px-6 py-4 font-semibold text-[#17212B]">{s.topic}</td>
                <td className="px-4 py-4">
                  <StatusBadge variant="dark">{s.checkingMode}</StatusBadge>
                </td>
                <td className="px-4 py-4 font-mono-tech text-xs">
                  {s.evaluationResult?.firstErrorStep
                    ? `Step ${s.evaluationResult.firstErrorStep}`
                    : "None"}
                </td>
                <td className="px-4 py-4 text-right font-mono-tech">
                  {s.evaluationResult
                    ? `${s.evaluationResult.aiAwardedMarks} / ${s.evaluationResult.maximumMarks}`
                    : "—"}
                </td>
                <td className="px-6 py-4 text-right">
                  <Link
                    href={`/student/analysis/${s.id}`}
                    className="text-xs font-semibold text-[#1E293B] hover:underline"
                  >
                    View Analysis
                  </Link>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-xs text-[#697586]">
                  No submissions yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
