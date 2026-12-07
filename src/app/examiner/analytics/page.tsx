"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { readApiJson } from "@/lib/safeFetchJson";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

interface AnalyticsPayload {
  examSummaries?: Array<{ title: string; avgPercent: number; sheets: number }>;
  errorChart?: Array<{ category: string; count: number }>;
  error?: string;
}

export default function ExaminerAnalyticsPage() {
  const [examSummaries, setExamSummaries] = useState<
    Array<{ title: string; avgPercent: number; sheets: number }>
  >([]);
  const [errorChart, setErrorChart] = useState<Array<{ category: string; count: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/examiner/analytics")
      .then((r) => readApiJson<AnalyticsPayload>(r, "Failed to load analytics").then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok) {
          setError(d.error || "Could not load analytics.");
        } else {
          setExamSummaries(d.examSummaries || []);
          setErrorChart(d.errorChart || []);
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Network error loading analytics.");
        setLoading(false);
      });
  }, []);

  return (
    <AppShell
      role="EXAMINER"
      title="Class Performance Analytics"
      subtitle="Aggregated score distributions and recurring physics error categories across examinations"
    >
      {loading ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          Loading analytics...
        </div>
      ) : error ? (
        <div role="alert" className="bg-white rounded-xl border border-[#F4C2C2] p-8 text-sm text-[#D94B4B]">
          {error}
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
            <h2 className="text-sm font-bold text-[#17212B]">Average Score by Examination (%)</h2>
            {examSummaries.length === 0 ? (
              <div className="h-64 rounded-lg border border-dashed border-[#E4E8ED] bg-[#F7F8FA] flex items-center justify-center p-6 text-center text-xs text-[#697586]">
                No examinations available yet. Create an exam and evaluate answer sheets to view class averages.
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={examSummaries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E8ED" />
                    <XAxis
                      dataKey="title"
                      tick={{ fontSize: 10 }}
                      tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 20)}…` : v)}
                    />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="avgPercent" fill="#1E293B" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
            <h2 className="text-sm font-bold text-[#17212B]">Detected Error Categories</h2>
            {errorChart.length === 0 ? (
              <div className="h-64 rounded-lg border border-dashed border-[#E4E8ED] bg-[#F7F8FA] flex items-center justify-center p-6 text-center text-xs text-[#697586]">
                No detected error categories yet. Evaluate student answer sheets to see cohort error patterns.
              </div>
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={errorChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E8ED" />
                    <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#17232D" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
