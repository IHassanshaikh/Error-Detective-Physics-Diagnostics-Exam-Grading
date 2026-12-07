"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { readApiJson } from "@/lib/safeFetchJson";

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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/student/submissions")
      .then((r) => readApiJson<{ submissions?: SubmissionItem[]; error?: string }>(r, "Failed to load history").then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) {
          setError(d.error || "Failed to load submissions.");
        } else {
          setItems(d.submissions || []);
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Network error while loading submission history.");
        setLoading(false);
      });
  }, []);

  async function handleDelete(id: string) {
    if (!window.confirm("Delete this submission permanently?")) return;
    setDeletingId(id);
    setError("");
    try {
      const res = await fetch(`/api/student/submissions/${id}`, { method: "DELETE" });
      const data = await readApiJson<{ error?: string }>(res, "Delete failed");
      if (!res.ok) {
        setError(data.error || "Could not delete submission.");
      } else {
        setItems((prev) => prev.filter((item) => item.id !== id));
      }
    } catch {
      setError("Network error deleting submission.");
    }
    setDeletingId(null);
  }

  return (
    <AppShell
      role="STUDENT"
      title="Submission History"
      subtitle="Review past physics solutions and step-by-step evaluations"
    >
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-4 py-3 text-xs font-medium text-[#D94B4B]">
          {error}
        </div>
      )}

      <div className="bg-white rounded-xl border border-[#E4E8ED] overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-[#697586]">Loading submission history...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#F7F8FA] text-[#697586] text-xs">
                <tr>
                  <th className="text-left font-semibold px-6 py-3">Topic</th>
                  <th className="text-left font-semibold px-4 py-3">Mode</th>
                  <th className="text-left font-semibold px-4 py-3">First Error</th>
                  <th className="text-left font-semibold px-4 py-3">Submitted</th>
                  <th className="text-right font-semibold px-4 py-3">Score</th>
                  <th className="text-right font-semibold px-6 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E8ED]">
                {items.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F7F8FA]/60">
                    <td className="px-6 py-4 font-semibold text-[#17212B]">{s.topic}</td>
                    <td className="px-4 py-4">
                      <StatusBadge variant="dark">{s.checkingMode}</StatusBadge>
                    </td>
                    <td className="px-4 py-4 font-mono-tech text-xs">
                      {s.evaluationResult?.firstErrorStep
                        ? `Step ${s.evaluationResult.firstErrorStep}`
                        : "None"}
                    </td>
                    <td className="px-4 py-4 text-xs text-[#697586]">
                      {new Date(s.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-4 text-right font-mono-tech">
                      {s.evaluationResult
                        ? `${s.evaluationResult.aiAwardedMarks} / ${s.evaluationResult.maximumMarks}`
                        : "—"}
                    </td>
                    <td className="px-6 py-4 text-right space-x-3 whitespace-nowrap">
                      <Link
                        href={`/student/analysis/${s.id}`}
                        className="text-xs font-semibold text-[#1E293B] hover:underline"
                      >
                        View Analysis
                      </Link>
                      <button
                        type="button"
                        disabled={deletingId === s.id}
                        onClick={() => handleDelete(s.id)}
                        className="text-xs font-semibold text-[#D94B4B] hover:underline disabled:opacity-50 cursor-pointer"
                      >
                        {deletingId === s.id ? "Deleting..." : "Delete"}
                      </button>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-xs text-[#697586]">
                      No submissions yet.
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
