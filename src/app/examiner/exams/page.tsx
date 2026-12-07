"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { readApiJson } from "@/lib/safeFetchJson";
import { Plus } from "lucide-react";

interface ExamItem {
  id: string;
  title: string;
  subject: string;
  batch: string | null;
  totalMarks: number;
  checkingMode: string;
  status: string;
  questions: Array<{ id: string }>;
  answerSheets: Array<{ id: string }>;
}

export default function ExaminerExamsPage() {
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/examiner/exams")
      .then((r) => readApiJson<{ exams?: ExamItem[]; error?: string }>(r, "Failed to load exams").then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) setError(d.error || "Could not load examinations.");
        else setExams(d.exams || []);
        setLoading(false);
      })
      .catch(() => {
        setError("Network error loading examinations.");
        setLoading(false);
      });
  }, []);

  async function handleDelete(id: string, title: string) {
    if (!window.confirm(`Delete "${title}" and all its questions/answer sheets?`)) return;
    setDeletingId(id);
    setError("");
    try {
      const res = await fetch(`/api/examiner/exams/${id}`, { method: "DELETE" });
      const data = await readApiJson<{ error?: string }>(res, "Failed to delete examination");
      if (!res.ok) {
        setError(data.error || "Could not delete examination.");
      } else {
        setExams((prev) => prev.filter((e) => e.id !== id));
      }
    } catch {
      setError("Network error deleting examination.");
    }
    setDeletingId(null);
  }

  return (
    <AppShell
      role="EXAMINER"
      title="Examinations"
      subtitle="Configure questions, marking rubrics, and evaluate student answer sheets"
      actions={
        <Link
          href="/examiner/exams/create"
          className="inline-flex items-center gap-2 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Create Exam
        </Link>
      }
    >
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-4 py-3 text-xs font-medium text-[#D94B4B]">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-[#E4E8ED] overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-[#697586]">Loading examinations...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F7F8FA] text-[#697586] text-xs">
                <tr>
                  <th className="text-left font-semibold px-6 py-3">Title &amp; Subject</th>
                  <th className="text-left font-semibold px-4 py-3">Batch</th>
                  <th className="text-left font-semibold px-4 py-3">Checking Mode</th>
                  <th className="text-right font-semibold px-4 py-3">Total Marks</th>
                  <th className="text-right font-semibold px-4 py-3">Questions</th>
                  <th className="text-right font-semibold px-4 py-3">Sheets</th>
                  <th className="text-right font-semibold px-6 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E8ED]">
                {exams.map((exam) => (
                  <tr key={exam.id} className="hover:bg-[#F7F8FA]/60">
                    <td className="px-6 py-4">
                      <div className="font-semibold text-[#17212B]">{exam.title}</div>
                      <div className="text-xs text-[#697586]">{exam.subject}</div>
                    </td>
                    <td className="px-4 py-4 text-xs text-[#697586]">{exam.batch || "—"}</td>
                    <td className="px-4 py-4">
                      <StatusBadge variant="dark">{exam.checkingMode}</StatusBadge>
                    </td>
                    <td className="px-4 py-4 text-right font-mono-tech">{exam.totalMarks}</td>
                    <td className="px-4 py-4 text-right font-mono-tech">{exam.questions.length}</td>
                    <td className="px-4 py-4 text-right font-mono-tech">{exam.answerSheets.length}</td>
                    <td className="px-6 py-4 text-right space-x-3 whitespace-nowrap">
                      <Link
                        href={`/examiner/exams/${exam.id}`}
                        className="text-xs font-semibold text-[#1E293B] hover:underline"
                      >
                        Questions &amp; Rubric
                      </Link>
                      <Link
                        href={`/examiner/exams/${exam.id}/upload`}
                        className="text-xs font-semibold text-[#17212B] hover:underline"
                      >
                        Upload Sheets
                      </Link>
                      <Link
                        href={`/examiner/exams/${exam.id}/results`}
                        className="text-xs font-semibold text-[#21865B] hover:underline"
                      >
                        Results
                      </Link>
                      <button
                        type="button"
                        disabled={deletingId === exam.id}
                        onClick={() => handleDelete(exam.id, exam.title)}
                        className="text-xs font-semibold text-[#D94B4B] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === exam.id ? "Deleting..." : "Delete"}
                      </button>
                    </td>
                  </tr>
                ))}
                {exams.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-6 py-8 text-center text-xs text-[#697586]">
                      No examinations created yet. Click &ldquo;Create Exam&rdquo; to set up your first assessment.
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
