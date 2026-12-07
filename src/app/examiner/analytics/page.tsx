"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";

export default function ExaminerAnalyticsPage() {
  const [examSummaries, setExamSummaries] = useState<
    Array<{ title: string; avgPercent: number; sheets: number }>
  >([]);
  const [errorChart, setErrorChart] = useState<Array<{ category: string; count: number }>>([]);

  useEffect(() => {
    fetch("/api/examiner/analytics")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setExamSummaries(d.examSummaries || []);
          setErrorChart(d.errorChart || []);
        }
      });
  }, []);

  return (
    <AppShell
      role="EXAMINER"
      title="Class Performance Analytics"
      subtitle="Aggregated score distributions and recurring physics error categories across examinations"
    >
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#17212B]">Average Score by Examination (%)</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={examSummaries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E8ED" />
                <XAxis dataKey="title" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="avgPercent" fill="#1E293B" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
          <h2 className="text-sm font-bold text-[#17212B]">Detected Error Categories</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={errorChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E4E8ED" />
                <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#17232D" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
