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
  LineChart,
  Line,
} from "recharts";
import { Dna, Lightbulb } from "lucide-react";

interface MistakeDnaData {
  distribution: Array<{
    category: string;
    label: string;
    errorCount: number;
    opportunities: number;
    errorRate: number;
    shareOfErrors: number;
  }>;
  trend: Array<{ attempt: string; accuracy: number; errors: number }>;
  recommendations: string[];
  totalSubmissions: number;
}

export default function MistakeProfilePage() {
  const [data, setData] = useState<MistakeDnaData | null>(null);

  useEffect(() => {
    fetch("/api/student/mistake-profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setData(d));
  }, []);

  return (
    <AppShell
      role="STUDENT"
      title="Mistake DNA"
      subtitle="Normalized error rates across opportunities and accuracy progression over time"
    >
      {!data ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          Loading Mistake DNA...
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Dna className="h-4 w-4 text-[#1E293B]" />
                <h2 className="text-sm font-bold text-[#17212B]">
                  Error Rate per Category (%)
                </h2>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.distribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E8ED" />
                    <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="errorRate" fill="#1E293B" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
              <h2 className="text-sm font-bold text-[#17212B]">
                Accuracy Progression (%)
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.trend}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E4E8ED" />
                    <XAxis dataKey="attempt" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line
                      type="monotone"
                      dataKey="accuracy"
                      stroke="#21865B"
                      strokeWidth={2.5}
                      dot={{ r: 4 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="bg-[#17232D] text-[#E4E8ED] rounded-xl border border-[#22313D] p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Lightbulb className="h-4 w-4 text-[#5ED3DF]" />
              Data-Driven Recommendations
            </div>
            {data.recommendations.length === 0 ? (
              <p className="text-xs text-[#8FA0B2]">
                Submit more solutions to generate personalized error-rate recommendations.
              </p>
            ) : (
              <ul className="space-y-2 text-xs text-[#E4E8ED]">
                {data.recommendations.map((rec) => (
                  <li key={rec} className="rounded-lg bg-[#22313D] px-4 py-2.5">
                    {rec}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
