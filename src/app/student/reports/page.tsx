"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { readApiJson } from "@/lib/safeFetchJson";

interface ReportsSummary {
  totalSubmissions: number;
  distribution: Array<{
    category: string;
    label: string;
    errorCount: number;
    opportunities: number;
    errorRate: number;
  }>;
}

export default function StudentReportsPage() {
  const [summary, setSummary] = useState<ReportsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/student/mistake-profile")
      .then((r) => readApiJson<ReportsSummary & { error?: string }>(r, "Failed to load report").then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) setError(d.error || "Could not load report.");
        else setSummary(d);
        setLoading(false);
      })
      .catch(() => {
        setError("Network error loading progress report.");
        setLoading(false);
      });
  }, []);

  return (
    <AppShell
      role="STUDENT"
      title="Learning Progress Reports"
      subtitle="Structured summary of recorded mistake categories and opportunities"
    >
      <div className="bg-white rounded-xl border border-[#E4E8ED] p-5 sm:p-6 space-y-4">
        {loading ? (
          <div className="text-sm text-[#697586]">Loading report...</div>
        ) : error ? (
          <div role="alert" className="text-sm text-[#D94B4B]">{error}</div>
        ) : (
          <>
            <div className="text-sm font-bold text-[#17212B]">
              Evaluated Submissions: {summary?.totalSubmissions ?? 0}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F7F8FA] text-[#697586] text-xs">
                  <tr>
                    <th className="text-left font-semibold px-4 py-2.5">Category</th>
                    <th className="text-right font-semibold px-4 py-2.5">Errors</th>
                    <th className="text-right font-semibold px-4 py-2.5">Opportunities</th>
                    <th className="text-right font-semibold px-4 py-2.5">Error Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E8ED]">
                  {(summary?.distribution ?? []).map((row) => (
                    <tr key={row.category}>
                      <td className="px-4 py-3 font-medium text-[#17212B]">{row.label}</td>
                      <td className="px-4 py-3 text-right font-mono-tech">{row.errorCount}</td>
                      <td className="px-4 py-3 text-right font-mono-tech">{row.opportunities}</td>
                      <td className="px-4 py-3 text-right font-mono-tech font-semibold">
                        {row.errorRate}%
                      </td>
                    </tr>
                  ))}
                  {(summary?.distribution ?? []).length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-8 text-center text-xs text-[#697586]">
                        No category breakdown yet. Submit a handwritten solution to generate your progress report.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
