"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { readApiJson } from "@/lib/safeFetchJson";
import { Plus, ArrowRight, ClipboardCheck, AlertCircle, Zap } from "lucide-react";

interface DashboardData {
  stats: {
    totalExams: number;
    totalStudentsEvaluated: number;
    pendingEvaluations: number;
    completedEvaluations: number;
    averageClassScore: number;
  };
  highErrorQuestions: Array<{ label: string; errorRate: number; attempts: number }>;
  recentExams: Array<{
    id: string;
    title: string;
    subject: string;
    checkingMode: string;
    totalMarks: number;
    questionCount: number;
    sheetCount: number;
    status: string;
  }>;
}

export default function ExaminerDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/examiner/dashboard")
      .then((r) => (r.ok ? readApiJson<DashboardData>(r, "Failed to load dashboard") : null))
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  return (
    <AppShell
      role="EXAMINER"
      title="Examiner Overview"
      subtitle="Manage examinations, inspect AI evaluations, and approve final grades"
      actions={
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/examiner/quick-check"
            className="inline-flex items-center gap-2 rounded-lg border border-[#E4E8ED] bg-white hover:border-[#1E293B] px-4 py-2 text-xs font-semibold text-[#17212B] transition-colors"
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            Quick Paper Check
          </Link>
          <Link
            href="/examiner/exams/create"
            className="inline-flex items-center gap-2 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white transition-colors"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Examination
          </Link>
        </div>
      }
    >
      {loading ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          Loading examination overview...
        </div>
      ) : !data ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#D94B4B]">
          Please sign in as an Examiner to view this workspace.
        </div>
      ) : (
        <div className="space-y-6">
          {/* KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: "Total Examinations", value: data.stats.totalExams },
              { label: "Students Evaluated", value: data.stats.totalStudentsEvaluated },
              { label: "Pending Review", value: data.stats.pendingEvaluations },
              { label: "Approved Sheets", value: data.stats.completedEvaluations },
              { label: "Avg Class Score", value: `${data.stats.averageClassScore}%` },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-white rounded-xl border border-[#E4E8ED] p-5"
              >
                <div className="text-xs font-medium text-[#697586]">{kpi.label}</div>
                <div className="text-2xl font-bold font-mono-tech text-[#17212B] mt-1">
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            {/* Recent Examinations */}
            <div className="lg:col-span-8 bg-white rounded-xl border border-[#E4E8ED] overflow-hidden min-w-0">
              <div className="px-6 py-4 border-b border-[#E4E8ED] flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#17212B]">Examinations</h2>
                <Link
                  href="/examiner/exams"
                  className="text-xs font-semibold text-[#1E293B] hover:underline flex items-center gap-1"
                >
                  View all <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#F7F8FA] text-[#697586] text-xs">
                    <tr>
                      <th className="text-left font-semibold px-6 py-3">Examination</th>
                      <th className="text-left font-semibold px-4 py-3">Mode</th>
                      <th className="text-right font-semibold px-4 py-3">Questions</th>
                      <th className="text-right font-semibold px-4 py-3">Sheets</th>
                      <th className="text-right font-semibold px-6 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4E8ED]">
                    {data.recentExams.map((exam) => (
                      <tr key={exam.id} className="hover:bg-[#F7F8FA]/60">
                        <td className="px-6 py-3.5">
                          <div className="font-semibold text-[#17212B]">{exam.title}</div>
                          <div className="text-xs text-[#697586]">{exam.subject}</div>
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge variant="dark">{exam.checkingMode}</StatusBadge>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono-tech">
                          {exam.questionCount}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono-tech">
                          {exam.sheetCount}
                        </td>
                        <td className="px-6 py-3.5 text-right whitespace-nowrap">
                          <Link
                            href={`/examiner/exams/${exam.id}`}
                            className="text-xs font-semibold text-[#1E293B] hover:underline"
                          >
                            Manage
                          </Link>
                        </td>
                      </tr>
                    ))}
                    {data.recentExams.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-6 py-8 text-center text-xs text-[#697586]">
                          No examinations created yet. Click &ldquo;New Examination&rdquo; to begin.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Highest Error Rate Questions */}
            <div className="lg:col-span-4 bg-[#17232D] text-[#E4E8ED] rounded-xl border border-[#22313D] p-6 space-y-4 min-w-0">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-[#D89532]" aria-hidden="true" />
                <h2 className="text-sm font-bold text-white">High Error-Rate Questions</h2>
              </div>
              {data.highErrorQuestions.length === 0 ? (
                <div className="text-xs text-[#8FA0B2] py-4 flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-[#5ED3DF] shrink-0" aria-hidden="true" />
                  Evaluate answer sheets to see question-level error patterns.
                </div>
              ) : (
                <div className="space-y-3">
                  {data.highErrorQuestions.map((q, idx) => (
                    <div key={`${q.label}-${idx}`} className="bg-[#22313D] rounded-lg p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white truncate pr-2">{q.label}</span>
                        <span className="font-mono-tech text-[#D89532] font-semibold">
                          {q.errorRate}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-[#17232D] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#D89532]"
                          style={{ width: `${q.errorRate}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
