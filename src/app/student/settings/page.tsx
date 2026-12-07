"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { readApiJson } from "@/lib/safeFetchJson";

interface SettingsPayload {
  user?: {
    name: string;
    email: string;
    studentProfile?: {
      rollNumber: string | null;
      gradeLevel: string | null;
      targetSubject: string;
      preferredMode: "STRICT" | "BALANCED" | "LENIENT";
    } | null;
  };
  error?: string;
}

export default function StudentSettingsPage() {
  const [targetSubject, setTargetSubject] = useState("Newtonian Mechanics");
  const [preferredMode, setPreferredMode] = useState<"STRICT" | "BALANCED" | "LENIENT">("BALANCED");
  const [rollNumber, setRollNumber] = useState("");
  const [gradeLevel, setGradeLevel] = useState("");
  const [userName, setUserName] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => readApiJson<SettingsPayload>(r, "Failed to load settings").then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok || !d.user) {
          setError(d.error || "Sign in as a Student to manage settings.");
        } else {
          setUserName(d.user.name);
          if (d.user.studentProfile) {
            setTargetSubject(d.user.studentProfile.targetSubject || "Newtonian Mechanics");
            setPreferredMode(d.user.studentProfile.preferredMode || "BALANCED");
            setRollNumber(d.user.studentProfile.rollNumber || "");
            setGradeLevel(d.user.studentProfile.gradeLevel || "");
          }
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Network error loading settings.");
        setLoading(false);
      });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetSubject: targetSubject.trim(),
          preferredMode,
          rollNumber: rollNumber.trim() || null,
          gradeLevel: gradeLevel.trim() || null,
        }),
      });
      const data = await readApiJson<{ error?: string }>(res, "Failed to save settings");
      if (!res.ok) {
        setError(data.error || "Failed to save settings.");
      } else {
        setMessage("Student preferences saved.");
      }
    } catch {
      setError("Network error saving settings.");
    }
    setSaving(false);
  }

  return (
    <AppShell
      role="STUDENT"
      userName={userName}
      title="Student Settings"
      subtitle="Default physics subject, academic profile, and preferred checking mode"
    >
      <div className="max-w-xl bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-5">
        {loading ? (
          <div className="text-sm text-[#697586]">Loading student settings...</div>
        ) : (
          <>
            {error && (
              <div role="alert" className="rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-3.5 py-2.5 text-xs font-medium text-[#D94B4B]">
                {error}
              </div>
            )}
            {message && (
              <div role="status" className="rounded-lg border border-[#BCE3D0] bg-[#EAF6F0] px-3.5 py-2.5 text-xs font-medium text-[#21865B]">
                {message}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label htmlFor="stu-subject" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                  Target Subject / Focus Topic
                </label>
                <input
                  id="stu-subject"
                  name="targetSubject"
                  type="text"
                  required
                  minLength={2}
                  maxLength={100}
                  value={targetSubject}
                  onChange={(e) => setTargetSubject(e.target.value)}
                  className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="stu-mode" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                  Preferred Checking Mode
                </label>
                <select
                  id="stu-mode"
                  name="preferredMode"
                  value={preferredMode}
                  onChange={(e) => setPreferredMode(e.target.value as "STRICT" | "BALANCED" | "LENIENT")}
                  className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2 text-sm bg-white"
                >
                  <option value="STRICT">Strict</option>
                  <option value="BALANCED">Balanced (Default)</option>
                  <option value="LENIENT">Lenient (Practice)</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="stu-roll" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                    Roll Number
                  </label>
                  <input
                    id="stu-roll"
                    name="rollNumber"
                    type="text"
                    maxLength={40}
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="e.g., PHY-2026-042"
                    className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2 text-sm font-mono-tech"
                  />
                </div>
                <div>
                  <label htmlFor="stu-grade" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                    Grade / Year Level
                  </label>
                  <input
                    id="stu-grade"
                    name="gradeLevel"
                    type="text"
                    maxLength={40}
                    value={gradeLevel}
                    onChange={(e) => setGradeLevel(e.target.value)}
                    placeholder="e.g., Undergraduate Year 1"
                    className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                {saving ? "Saving..." : "Save Preferences"}
              </button>
            </form>
          </>
        )}
      </div>
    </AppShell>
  );
}
