"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { readApiJson } from "@/lib/safeFetchJson";

interface ExaminerSettingsPayload {
  user?: {
    name: string;
    examinerProfile?: {
      department: string | null;
      institution: string | null;
      defaultMode: "STRICT" | "BALANCED" | "LENIENT";
    } | null;
  };
  environment?: {
    storageMode: string;
    pythonEngineConfigured: boolean;
  };
  error?: string;
}

export default function ExaminerSettingsPage() {
  const [defaultMode, setDefaultMode] = useState<"STRICT" | "BALANCED" | "LENIENT">("BALANCED");
  const [department, setDepartment] = useState("");
  const [institution, setInstitution] = useState("");
  const [userName, setUserName] = useState<string | undefined>(undefined);
  const [storageMode, setStorageMode] = useState("local-sqlite");
  const [pythonConfigured, setPythonConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => readApiJson<ExaminerSettingsPayload>(r, "Failed to load settings").then((d) => ({ ok: r.ok, d })))
      .then(({ ok, d }) => {
        if (!ok || !d.user) {
          setError(d.error || "Sign in as an Examiner to manage settings.");
        } else {
          setUserName(d.user.name);
          if (d.user.examinerProfile) {
            setDefaultMode(d.user.examinerProfile.defaultMode || "BALANCED");
            setDepartment(d.user.examinerProfile.department || "");
            setInstitution(d.user.examinerProfile.institution || "");
          }
          if (d.environment) {
            setStorageMode(d.environment.storageMode);
            setPythonConfigured(d.environment.pythonEngineConfigured);
          }
        }
        setLoading(false);
      })
      .catch(() => {
        setError("Network error loading examiner settings.");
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
          defaultMode,
          department: department.trim() || null,
          institution: institution.trim() || null,
        }),
      });
      const data = await readApiJson<{ error?: string }>(res, "Failed to save settings");
      if (!res.ok) {
        setError(data.error || "Failed to save settings.");
      } else {
        setMessage("Examiner preferences saved.");
      }
    } catch {
      setError("Network error saving examiner settings.");
    }
    setSaving(false);
  }

  return (
    <AppShell
      role="EXAMINER"
      userName={userName}
      title="Examiner Settings"
      subtitle="Default checking mode, department metadata, and runtime storage diagnostics"
    >
      <div className="max-w-2xl space-y-6">
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-5">
          {loading ? (
            <div className="text-sm text-[#697586]">Loading examiner settings...</div>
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
                  <label htmlFor="ex-default-mode" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                    Default Checking Mode
                  </label>
                  <select
                    id="ex-default-mode"
                    name="defaultMode"
                    value={defaultMode}
                    onChange={(e) => setDefaultMode(e.target.value as "STRICT" | "BALANCED" | "LENIENT")}
                    className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2 text-sm bg-white"
                  >
                    <option value="STRICT">Strict (Formal Exam)</option>
                    <option value="BALANCED">Balanced (Recommended)</option>
                    <option value="LENIENT">Lenient (Formative)</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="ex-dept" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                      Department
                    </label>
                    <input
                      id="ex-dept"
                      name="department"
                      type="text"
                      maxLength={80}
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="e.g., Department of Physics"
                      className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="ex-inst" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                      Institution
                    </label>
                    <input
                      id="ex-inst"
                      name="institution"
                      type="text"
                      maxLength={120}
                      value={institution}
                      onChange={(e) => setInstitution(e.target.value)}
                      placeholder="e.g., Institute of Applied Mechanics"
                      className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                >
                  {saving ? "Saving..." : "Save Examiner Settings"}
                </button>
              </form>
            </>
          )}
        </div>

        <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4 text-sm text-[#697586]">
          <div>
            <div className="font-semibold text-[#17212B]">Database &amp; Storage Runtime</div>
            <p className="mt-1 text-xs">
              {storageMode === "temporary-sqlite" ? (
                <>
                  Running in serverless temporary SQLite mode (<code className="font-mono-tech">/tmp/error-detective.db</code> and <code className="font-mono-tech">/tmp/error-detective-storage</code>). Data persists per warm instance and resets on cold starts unless backed by an external database.
                </>
              ) : (
                <>
                  Running in local SQLite mode (<code className="font-mono-tech">data/error-detective.db</code>) with uploaded answer sheets stored outside the public web root under <code className="font-mono-tech">storage/answer-sheets</code>.
                </>
              )}
            </p>
          </div>
          <div>
            <div className="font-semibold text-[#17212B]">Mathematical Verification</div>
            <p className="mt-1 text-xs">
              {pythonConfigured
                ? "Independent algebraic and SI unit checks run fail-closed via Python SymPy & Pint."
                : "Python verification service (PYTHON_ENGINE_URL) is not configured in this serverless environment; symbolic checks fail closed to manual review."}
            </p>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
