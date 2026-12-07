"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { readApiJson } from "@/lib/safeFetchJson";
import { Upload, ArrowRight, Dna, BookOpen } from "lucide-react";

interface StudentDashboardData {
  stats: {
    totalSolved: number;
    averageAccuracy: number;
    improvementPercent: number;
    topMistakeCategory: string;
    topMistakeRate: number;
  };
  mistakeProfiles: Array<{
    category: string;
    label: string;
    errorCount: number;
    opportunities: number;
    errorRate: number;
  }>;
  recentSubmissions: Array<{
    id: string;
    topic: string;
    checkingMode: string;
    status: string;
    createdAt: string;
    awardedMarks: number | null;
    maximumMarks: number | null;
    primaryError: string | null;
  }>;
  recommendedPractice: Array<{
    id: string;
    title: string;
    targetCategory: string;
    difficulty: string;
    questionText: string;
  }>;
}

export default function StudentDashboardPage() {
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/student/dashboard")
      .then((r) => (r.ok ? readApiJson<StudentDashboardData>(r, "Failed to load dashboard") : null))
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <AppShell
      role="STUDENT"
      title="Student Learning Lab"
      subtitle="Upload handwritten physics solutions, inspect step-by-step diagnostics, and track your Mistake DNA"
      actions={
        <Link
          href="/student/check"
          className="inline-flex items-center gap-2 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          Check Solution
        </Link>
      }
    >
      {loading ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          Loading student workspace...
        </div>
      ) : !data ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#D94B4B]">
          Please sign in as a Student to view this workspace.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-[#E4E8ED] p-5">
              <div className="text-xs font-medium text-[#697586]">Problems Solved</div>
              <div className="text-2xl font-bold font-mono-tech text-[#17212B] mt-1">
                {data.stats.totalSolved}
              </div>
            </div>
            <div className="bg-white rounded-xl border border-[#E4E8ED] p-5">
              <div className="text-xs font-medium text-[#697586]">Average Accuracy</div>
              <div className="text-2xl font-bold font-mono-tech text-[#17212B] mt-1">
                {data.stats.averageAccuracy}%
              </div>
            </div>
            <div className="bg-white rounded-xl border border-[#E4E8ED] p-5">
              <div className="text-xs font-medium text-[#697586]">Top Mistake Pattern</div>
              <div className="text-sm font-bold text-[#17212B] mt-2 truncate">
                {data.stats.topMistakeCategory}
              </div>
              <div className="text-xs font-mono-tech text-[#D94B4B]">
                {data.stats.topMistakeRate}% rate
              </div>
            </div>
            <div className="bg-white rounded-xl border border-[#E4E8ED] p-5">
              <div className="text-xs font-medium text-[#697586]">Recent Improvement</div>
              <div className="text-2xl font-bold font-mono-tech text-[#21865B] mt-1">
                {data.stats.improvementPercent >= 0
                  ? `+${data.stats.improvementPercent}%`
                  : `${data.stats.improvementPercent}%`}
              </div>
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Recent Submissions */}
            <div className="lg:col-span-7 bg-white rounded-xl border border-[#E4E8ED] overflow-hidden min-w-0">
              <div className="px-6 py-4 border-b border-[#E4E8ED] flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#17212B]">Recent Submissions</h2>
                <Link
                  href="/student/history"
                  className="text-xs font-semibold text-[#1E293B] hover:underline flex items-center gap-1"
                >
                  History <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F7F8FA] text-[#697586] text-xs">
                    <tr>
                      <th className="text-left font-semibold px-6 py-3">Topic</th>
                      <th className="text-left font-semibold px-4 py-3">Mode</th>
                      <th className="text-left font-semibold px-4 py-3">Primary Error</th>
                      <th className="text-right font-semibold px-4 py-3">Score</th>
                      <th className="text-right font-semibold px-6 py-3">Analysis</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E8ED]">
                    {data.recentSubmissions.map((s) => (
                      <tr key={s.id} className="hover:bg-[#F7F8FA]/60">
                        <td className="px-6 py-3.5 font-semibold text-[#17212B]">{s.topic}</td>
                        <td className="px-4 py-3.5">
                          <StatusBadge variant="dark">{s.checkingMode}</StatusBadge>
                        </td>
                        <td className="px-4 py-3.5">
                          {s.primaryError ? (
                            <StatusBadge variant="error">{s.primaryError}</StatusBadge>
                          ) : (
                            <StatusBadge variant="success">Verified</StatusBadge>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono-tech">
                          {s.awardedMarks !== null ? `${s.awardedMarks}/${s.maximumMarks}` : "—"}
                        </td>
                        <td className="px-6 py-3.5 text-right">
                          <Link
                            href={`/student/analysis/${s.id}`}
                            className="text-xs font-semibold text-[#1E293B] hover:underline"
                          >
                            Inspect
                          </Link>
                        </td>
                      </tr>
                    ))}
                    {data.recentSubmissions.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-xs text-[#697586]">
                          No solutions checked yet. Click &ldquo;Check Solution&rdquo; to upload your first working.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mistake DNA & Recommended Practice */}
            <div className="lg:col-span-5 space-y-6 min-w-0">
              <div className="bg-[#17232D] text-[#E4E8ED] rounded-xl border border-[#22313D] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Dna className="h-4 w-4 text-[#5ED3DF]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-white">Mistake DNA Snapshot</h2>
                  </div>
                  <Link href="/student/mistake-profile" className="text-xs text-[#5ED3DF] hover:underline">
                    Full DNA
                  </Link>
                </div>
                {data.mistakeProfiles.length === 0 ? (
                  <p className="text-xs text-[#8FA0B2]">
                    Submit solutions to build your normalized error-rate profile.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {data.mistakeProfiles.slice(0, 4).map((m) => (
                      <div key={m.category} className="space-y-1">
                        <div className="flex justify-between text-xs gap-2">
                          <span className="truncate">{m.label}</span>
                          <span className="font-mono-tech text-[#5ED3DF] shrink-0">
                            {m.errorRate}% ({m.errorCount}/{m.opportunities})
                          </span>
                        </div>
                        <div className="h-1.5 bg-[#22313D] rounded-full overflow-hidden">
                          <div className="h-full bg-[#5ED3DF]" style={{ width: `${m.errorRate}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-[#1E293B]" aria-hidden="true" />
                    <h2 className="text-sm font-bold text-[#17212B]">Recommended Practice</h2>
                  </div>
                  <Link href="/student/practice" className="text-xs font-semibold text-[#1E293B] hover:underline">
                    View all
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {data.recommendedPractice.map((q) => (
                    <Link
                      key={q.id}
                      href="/student/practice"
                      className="block rounded-lg border border-[#E4E8ED] hover:border-[#1E293B] bg-[#F7F8FA] p-3 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#17212B]">{q.title}</span>
                        <StatusBadge variant="accent">{q.targetCategory}</StatusBadge>
                      </div>
                      <p className="text-xs text-[#697586] mt-1 line-clamp-2">{q.questionText}</p>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
