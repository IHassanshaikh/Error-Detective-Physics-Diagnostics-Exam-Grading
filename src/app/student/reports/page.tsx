"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/ui/AppShell";

export default function StudentReportsPage() {
  const [summary, setSummary] = useState<{
    totalSubmissions: number;
    distribution: Array<{ label: string; errorCount: number; opportunities: number; errorRate: number }>;
  } | null>(null);

  useEffect(() => {
    fetch("/api/student/mistake-profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setSummary(d));
  }, []);

  return (
    <AppShell
      role="STUDENT"
      title="Learning Progress Reports"
      subtitle="Structured summary of recorded mistake categories and opportunities"
    >
      <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
        <div className="text-sm font-bold text-[#17212B]">
          Evaluated Submissions: {summary?.totalSubmissions ?? 0}
        </div>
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
              <tr key={row.label}>
                <td className="px-4 py-3 font-medium text-[#17212B]">{row.label}</td>
                <td className="px-4 py-3 text-right font-mono-tech">{row.errorCount}</td>
                <td className="px-4 py-3 text-right font-mono-tech">{row.opportunities}</td>
                <td className="px-4 py-3 text-right font-mono-tech font-semibold">
                  {row.errorRate}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
