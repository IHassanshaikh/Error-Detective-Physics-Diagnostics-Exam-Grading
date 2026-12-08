"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { readApiJson } from "@/lib/safeFetchJson";
import { appendUploads } from "@/lib/clientUpload";
import { Upload, Sparkles } from "lucide-react";

interface StudentOption {
  id: string;
  rollNumber: string | null;
  user: { name: string };
}

export default function UploadAnswerSheetPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const examId = params.id;

  const [students, setStudents] = useState<StudentOption[]>([]);
  const [studentId, setStudentId] = useState("auto");
  const [checkingMode, setCheckingMode] = useState<"STRICT" | "BALANCED" | "LENIENT">("BALANCED");
  const [files, setFiles] = useState<File[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch(`/api/examiner/exams/${examId}`)
      .then((r) => (r.ok ? readApiJson<{ students?: StudentOption[]; exam?: { checkingMode?: "STRICT" | "BALANCED" | "LENIENT" } }>(r, "Failed to load exam") : null))
      .then((d) => {
        if (d?.students?.length) {
          setStudents(d.students);
          setStudentId(d.students[0].id);
        }
        if (d?.exam?.checkingMode) {
          setCheckingMode(d.exam.checkingMode);
        }
      })
      .catch(() => setError("Could not load examination student roster."));
  }, [examId]);

  async function handleBulkUploadAndEvaluate(e: React.FormEvent) {
    e.preventDefault();
    if (files.length === 0 || busy) return;
    setError("");
    setBusy(true);
    setStatusMsg(`Uploading ${files.length} answer sheet(s) and running AI + SymPy evaluation...`);

    try {
      const form = new FormData();
      form.append("examId", examId);
      form.append("studentId", studentId);
      form.append("checkingMode", checkingMode);
      await appendUploads(form, "files", files);

      const res = await fetch("/api/examiner/bulk-upload", {
        method: "POST",
        body: form,
      });
      const data = await readApiJson<{
        error?: string;
        results?: Array<{ answerSheetId: string }>;
      }>(res, "Bulk upload & evaluation failed");
      if (!res.ok) {
        setError(data.error || "Bulk upload & evaluation failed");
        setBusy(false);
        return;
      }

      if (data.results?.length === 1) {
        router.push(`/examiner/evaluation/${data.results[0].answerSheetId}`);
      } else {
        router.push(`/examiner/exams/${examId}/results`);
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Network error during bulk upload/evaluation.");
      setBusy(false);
    }
  }

  return (
    <AppShell
      role="EXAMINER"
      title="Bulk Upload Answer Sheets"
      subtitle="Upload one or multiple student answer sheets (PDF, DOC/DOCX, JPG, PNG) and start AI checking"
    >
      <div className="max-w-xl bg-white rounded-xl border border-[#E4E8ED] p-5 sm:p-8 space-y-6">
        {error && (
          <div role="alert" className="rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-3.5 py-2.5 text-xs font-medium text-[#D94B4B]">
            {error}
          </div>
        )}

        <form onSubmit={handleBulkUploadAndEvaluate} className="space-y-5">
          <div>
            <label htmlFor="upload-student" className="block text-xs font-semibold text-[#17212B] mb-1.5">
              Student Record (applies to uploaded batch)
            </label>
            <select
              id="upload-student"
              name="studentId"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm bg-white"
            >
              {students.length === 0 ? (
                <option value="auto">Default Registered Student (auto)</option>
              ) : (
                students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.user.name} ({s.rollNumber || "Student Profile"})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label htmlFor="upload-mode" className="block text-xs font-semibold text-[#17212B] mb-1.5">
              Checking Mode for Evaluation
            </label>
            <select
              id="upload-mode"
              name="checkingMode"
              value={checkingMode}
              onChange={(e) => setCheckingMode(e.target.value as "STRICT" | "BALANCED" | "LENIENT")}
              className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm bg-white"
            >
              <option value="STRICT">Strict</option>
              <option value="BALANCED">Balanced (Default)</option>
              <option value="LENIENT">Lenient</option>
            </select>
          </div>

          <div>
            <label htmlFor="upload-files" className="block text-xs font-semibold text-[#17212B] mb-1.5">
              Answer Sheet Files (Multiple PDF, DOC/DOCX, JPG, PNG · Max 15 MB each)
            </label>
            <label
              htmlFor="upload-files"
              className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#E4E8ED] hover:border-[#1E293B] focus-within:border-[#1E293B] focus-within:ring-2 focus-within:ring-[#1E293B] bg-[#F7F8FA] p-6 sm:p-8 cursor-pointer transition-colors"
            >
              <Upload className="h-6 w-6 text-[#1E293B] mb-2" aria-hidden="true" />
              <span className="text-sm font-semibold text-[#17212B] text-center">
                {files.length > 0
                  ? `${files.length} file(s) selected`
                  : "Select one or multiple answer sheet PDFs / images"}
              </span>
              {files.length > 0 && (
                <span className="text-xs text-[#697586] mt-1 text-center break-all">
                  {files.map((f) => f.name).join(", ")}
                </span>
              )}
              <input
                id="upload-files"
                name="files"
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.pdf,.doc,.docx"
                className="sr-only"
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
            </label>
          </div>

          {statusMsg && busy && (
            <div role="status" className="rounded-lg bg-[#17232D] text-[#E4E8ED] px-4 py-3 text-xs font-mono-tech">
              {statusMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || files.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            {busy
              ? "Evaluating Batch..."
              : `Upload ${files.length || ""} Sheet(s) & Start AI Checking`}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
