"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { readApiJson } from "@/lib/safeFetchJson";

interface SheetResult {
  id: string;
  status: string;
  student: { user: { name: string; email: string } };
  questionAnswers: Array<{
    question: { questionNumber: number; maximumMarks: number };
    evaluationResult: {
      aiAwardedMarks: number;
      examinerAdjustedMarks: number | null;
      finalApprovedMarks: number | null;
      examinerApproved: boolean;
    } | null;
  }>;
}

export default function ExamResultsPage() {
  const params = useParams<{ id: string }>();
  const [title, setTitle] = useState("Examination Results");
  const [sheets, setSheets] = useState<SheetResult[]>([]);
  const [totalMarks, setTotalMarks] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/examiner/exams/${params.id}`)
      .then((r) =>
        readApiJson<{
          error?: string;
          exam?: { title: string; answerSheets?: SheetResult[]; totalMarks: number };
        }>(r, "Failed to load results").then((d) => ({ ok: r.ok, d }))
      )
      .then(({ ok, d }) => {
        if (!ok || !d.exam) {
          setError(d.error || "Examination results not found.");
        } else {
          setTitle(`${d.exam.title} — Results`);
          setSheets(d.exam.answerSheets || []);
          setTotalMarks(d.exam.totalMarks);
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Network error loading examination results.");
        setLoading(false);
      });
  }, [params.id]);

  return (
    <AppShell
      role="EXAMINER"
      title={title}
      subtitle="Only examiner-approved scores are finalized"
    >
      <div className="bg-white rounded-xl border border-[#E4E8ED] overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-[#697586]">Loading examination results...</div>
        ) : error ? (
          <div role="alert" className="p-8 text-sm text-[#D94B4B]">{error}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F7F8FA] text-[#697586] text-xs">
                <tr>
                  <th className="text-left font-semibold px-6 py-3">Student</th>
                  <th className="text-right font-semibold px-4 py-3">AI Total</th>
                  <th className="text-right font-semibold px-4 py-3">Approved Total</th>
                  <th className="text-left font-semibold px-4 py-3">Status</th>
                  <th className="text-right font-semibold px-6 py-3">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E8ED]">
                {sheets.map((s) => {
                  const aiTotal = s.questionAnswers.reduce(
                    (acc, q) => acc + (q.evaluationResult?.aiAwardedMarks ?? 0),
                    0
                  );
                  const finalTotal = s.questionAnswers.reduce(
                    (acc, q) =>
                      acc +
                      (q.evaluationResult?.finalApprovedMarks ??
                        q.evaluationResult?.examinerAdjustedMarks ??
                        q.evaluationResult?.aiAwardedMarks ??
                        0),
                    0
                  );
                  return (
                    <tr key={s.id}>
                      <td className="px-6 py-4">
                        <div className="font-semibold text-[#17212B]">{s.student.user.name}</div>
                        <div className="text-xs text-[#697586]">{s.student.user.email}</div>
                      </td>
                      <td className="px-4 py-4 text-right font-mono-tech">
                        {aiTotal} / {totalMarks}
                      </td>
                      <td className="px-4 py-4 text-right font-mono-tech font-bold">
                        {finalTotal} / {totalMarks}
                      </td>
                      <td className="px-4 py-4">
                        <StatusBadge variant={s.status === "APPROVED" ? "success" : "warning"}>
                          {s.status}
                        </StatusBadge>
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <Link
                          href={`/examiner/evaluation/${s.id}`}
                          className="text-xs font-semibold text-[#1E293B] hover:underline"
                        >
                          Open Review
                        </Link>
                      </td>
                    </tr>
                  );
                })}
                {sheets.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-xs text-[#697586]">
                      No answer sheets evaluated yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
