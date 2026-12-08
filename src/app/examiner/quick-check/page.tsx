"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { readApiJson } from "@/lib/safeFetchJson";
import { appendUpload, appendUploads } from "@/lib/clientUpload";
import { Upload, Sparkles, FileText } from "lucide-react";

export default function ExaminerQuickCheckPage() {
  const router = useRouter();

  const [files, setFiles] = useState<File[]>([]);
  const [questionSheetName, setQuestionSheetName] = useState("");
  const [extractingQuestions, setExtractingQuestions] = useState(false);

  const [totalMarks, setTotalMarks] = useState(40);
  const [totalMarksInput, setTotalMarksInput] = useState("40");
  const [totalMarksTouched, setTotalMarksTouched] = useState(false);
  const [questionCount, setQuestionCount] = useState(4);
  const [questionCountInput, setQuestionCountInput] = useState("4");
  const [topic, setTopic] = useState("");
  const [checkingMode, setCheckingMode] = useState<"STRICT" | "BALANCED" | "LENIENT">("BALANCED");

  const [questionTexts, setQuestionTexts] = useState<string[]>(["", "", "", ""]);
  const [questionMarks, setQuestionMarks] = useState<string[]>(["10", "10", "10", "10"]);
  const [marksExtractedFlags, setMarksExtractedFlags] = useState<boolean[]>([
    false,
    false,
    false,
    false,
  ]);
  const [marksMissingFlags, setMarksMissingFlags] = useState<boolean[]>([
    false,
    false,
    false,
    false,
  ]);
  const [expectedFormulas, setExpectedFormulas] = useState<string[]>(["", "", "", ""]);
  const [optionalAnswers, setOptionalAnswers] = useState<string[]>(["", "", "", ""]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function syncQuestionArrays(count: number, total: number) {
    const clamped = Math.max(1, Math.min(25, count));
    const each = String(Math.round((total / clamped) * 4) / 4);
    setQuestionCount(clamped);
    setQuestionCountInput(String(clamped));
    setQuestionTexts((prev) => Array.from({ length: clamped }, (_, i) => prev[i] ?? ""));
    setQuestionMarks((prev) => Array.from({ length: clamped }, (_, i) => prev[i] ?? each));
    setMarksExtractedFlags((prev) => Array.from({ length: clamped }, (_, i) => prev[i] ?? false));
    setMarksMissingFlags((prev) => Array.from({ length: clamped }, (_, i) => prev[i] ?? false));
    setExpectedFormulas((prev) => Array.from({ length: clamped }, (_, i) => prev[i] ?? ""));
    setOptionalAnswers((prev) => Array.from({ length: clamped }, (_, i) => prev[i] ?? ""));
  }

  function distributeEvenly() {
    const each = String(Math.round((totalMarks / questionCount) * 4) / 4);
    setQuestionMarks(Array.from({ length: questionCount }, () => each));
    setMarksMissingFlags(Array.from({ length: questionCount }, () => false));
  }

  async function handleQuestionSheetUpload(file: File) {
    setError("");
    setQuestionSheetName(file.name);
    setExtractingQuestions(true);

    try {
      const form = new FormData();
      await appendUpload(form, "file", file);
      const res = await fetch("/api/examiner/extract-questions", {
        method: "POST",
        body: form,
      });
      const data = await readApiJson<{
        error?: string;
        questions?: Array<{
          questionText: string;
          maximumMarks: number | null;
          marksFoundInSheet: boolean;
          expectedFormula: string;
          expectedAnswer: string;
          topic: string;
        }>;
        detectedTotalMarks?: number | null;
      }>(res, "Could not extract questions from the uploaded question sheet.");
      if (!res.ok) {
        setError(data.error || "Could not extract questions from the uploaded question sheet.");
        setExtractingQuestions(false);
        return;
      }

      const qs: Array<{
        questionText: string;
        maximumMarks: number | null;
        marksFoundInSheet: boolean;
        expectedFormula: string;
        expectedAnswer: string;
        topic: string;
      }> = data.questions || [];

      if (qs.length > 0) {
        setQuestionCount(qs.length);
        setQuestionCountInput(String(qs.length));
        // Single-line inputs drop line breaks (gluing "twice.Let"), so join lines with a space.
        setQuestionTexts(qs.map((q) => q.questionText.replace(/\s*\n+\s*/g, " ").trim()));
        setQuestionMarks(
          qs.map((q) => (q.maximumMarks !== null ? String(q.maximumMarks) : ""))
        );
        setMarksExtractedFlags(
          qs.map((q) => Boolean(q.marksFoundInSheet && q.maximumMarks !== null))
        );
        setMarksMissingFlags(qs.map((q) => q.maximumMarks === null));
        setExpectedFormulas(qs.map((q) => q.expectedFormula || ""));
        setOptionalAnswers(qs.map((q) => q.expectedAnswer || ""));

        if (!topic && qs[0]?.topic) {
          setTopic(qs[0].topic);
        }

        const sumExtracted = qs.reduce((acc, q) => acc + (q.maximumMarks ?? 0), 0);
        if (!totalMarksTouched) {
          if (data.detectedTotalMarks) {
            setTotalMarks(data.detectedTotalMarks);
            setTotalMarksInput(String(data.detectedTotalMarks));
          } else if (sumExtracted > 0 && qs.every((q) => q.maximumMarks !== null)) {
            setTotalMarks(sumExtracted);
            setTotalMarksInput(String(sumExtracted));
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Network error while extracting question sheet.");
    }
    setExtractingQuestions(false);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (files.length === 0) return;
    setError("");

    const missingIdx = questionMarks.findIndex((m) => !m || Number(m) <= 0);
    if (missingIdx !== -1) {
      setError(
        `Please enter marks for Question ${missingIdx + 1} (no marks were found on the sheet for this question).`
      );
      return;
    }

    setBusy(true);
    const numericMarks = questionMarks.map((m) => Number(m));
    const computedTotal = numericMarks.reduce((a, b) => a + b, 0);
    const effectiveTotal = totalMarksTouched
      ? totalMarks
      : computedTotal > 0
      ? computedTotal
      : totalMarks;

    try {
      const form = new FormData();
      form.append("totalMarks", String(effectiveTotal));
      form.append("questionCount", String(questionCount));
      form.append("topic", topic);
      form.append("checkingMode", checkingMode);
      form.append("questionMarks", JSON.stringify(numericMarks));
      form.append("questionTexts", JSON.stringify(questionTexts));
      form.append("expectedFormulas", JSON.stringify(expectedFormulas));
      form.append("optionalAnswers", JSON.stringify(optionalAnswers));
      await appendUploads(form, "files", files);

      const res = await fetch("/api/examiner/quick-check", {
        method: "POST",
        body: form,
      });
      const data = await readApiJson<{
        error?: string;
        examId?: string;
        answerSheets?: Array<{ id: string }>;
      }>(res, "Quick check failed");
      if (!res.ok) {
        setError(data.error || "Quick check failed");
        setBusy(false);
        return;
      }

      if (data.answerSheets?.length === 1) {
        router.push(`/examiner/evaluation/${data.answerSheets[0].id}`);
      } else {
        router.push(`/examiner/exams/${data.examId}/results`);
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Network error during quick paper check.");
      setBusy(false);
    }
  }

  return (
    <AppShell
      role="EXAMINER"
      title="Quick Paper Check"
      subtitle="Upload answer sheet(s) + optional question sheet — AI extracts questions, marks (if present), and scores every question"
    >
      <div className="max-w-3xl bg-white rounded-xl border border-[#E4E8ED] p-8 space-y-6">
        {error && (
          <div className="rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-3.5 py-2.5 text-xs font-medium text-[#D94B4B]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Optional Question Sheet Upload */}
          <div className="rounded-xl border border-[#E4E8ED] bg-[#F7F8FA] p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#17212B]">
                <FileText className="h-4 w-4 text-[#1E293B]" />
                Optional: Upload Question Sheet (if questions are not on the answer sheet)
              </div>
              <span className="text-[11px] font-mono-tech text-[#697586]">
                Auto-extracts questions &amp; marks
              </span>
            </div>

            <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#CBD5E1] hover:border-[#1E293B] bg-white px-4 py-3.5 text-xs font-semibold text-[#17212B] cursor-pointer focus-within:ring-2 focus-within:ring-[#1E293B]">
              <Sparkles className="h-4 w-4 text-[#1E293B]" />
              {extractingQuestions
                ? "Extracting questions & marks..."
                : questionSheetName
                ? `Question Sheet: ${questionSheetName} (click to replace)`
                : "Attach Question Sheet (PDF, DOC/DOCX, or Picture)"}
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.pdf,.doc,.docx"
                className="sr-only"
                disabled={extractingQuestions}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleQuestionSheetUpload(f);
                }}
              />
            </label>
          </div>

          {/* Answer Sheet Upload */}
          <div>
            <label htmlFor="qc-answer-sheets" className="block text-xs font-semibold text-[#17212B] mb-1.5">
              Upload Student Answer Sheet(s) — PDF, DOC/DOCX, or Picture (JPG, PNG)
            </label>
            <label className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-[#E4E8ED] hover:border-[#1E293B] bg-[#F7F8FA] p-7 cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-[#1E293B]">
              <Upload className="h-6 w-6 text-[#1E293B] mb-2" />
              <span className="text-sm font-semibold text-[#17212B]">
                {files.length > 0
                  ? `${files.length} answer sheet(s) selected`
                  : "Drop or choose student answer sheet(s)"}
              </span>
              {files.length > 0 && (
                <span className="text-xs text-[#697586] mt-1 text-center">
                  {files.map((f) => f.name).join(", ")}
                </span>
              )}
              <input
                id="qc-answer-sheets"
                type="file"
                multiple
                accept=".jpg,.jpeg,.png,.pdf,.doc,.docx"
                className="sr-only"
                onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
              />
            </label>
          </div>

          {/* Core Quick Check Config */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="qc-total-marks" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Total Marks
              </label>
              <input
                id="qc-total-marks"
                type="number"
                min={0.25}
                step="0.25"
                required
                value={totalMarksInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setTotalMarksInput(raw);
                  setTotalMarksTouched(true);
                  const n = Number(raw);
                  if (Number.isFinite(n) && n > 0) {
                    setTotalMarks(n);
                  }
                }}
                onBlur={() => {
                  const n = Number(totalMarksInput);
                  if (!Number.isFinite(n) || n <= 0) {
                    setTotalMarksInput(String(totalMarks));
                  }
                }}
                className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm font-mono-tech"
              />
            </div>

            <div>
              <label htmlFor="qc-question-count" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                How Many Questions
              </label>
              <input
                id="qc-question-count"
                type="number"
                min={1}
                max={25}
                required
                value={questionCountInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setQuestionCountInput(raw);
                  const parsed = parseInt(raw, 10);
                  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 25) {
                    syncQuestionArrays(parsed, totalMarks);
                  }
                }}
                onBlur={() => setQuestionCountInput(String(questionCount))}
                className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm font-mono-tech"
              />
            </div>

            <div>
              <label htmlFor="qc-topic" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Topic Name <span className="text-[#697586] font-normal">(Optional)</span>
              </label>
              <input
                id="qc-topic"
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g., Newtonian Mechanics"
                className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label htmlFor="qc-checking-mode" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Checking Mode
              </label>
              <select
                id="qc-checking-mode"
                value={checkingMode}
                onChange={(e) => setCheckingMode(e.target.value as "STRICT" | "BALANCED" | "LENIENT")}
                className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm bg-white"
              >
                <option value="STRICT">Strict</option>
                <option value="BALANCED">Balanced</option>
                <option value="LENIENT">Lenient</option>
              </select>
            </div>
          </div>

          {/* Per-Question Marks, Extracted Text & Optional Answer */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-[#17212B]">
                Questions, Marks &amp; Optional Reference Answers
              </div>
              <button
                type="button"
                onClick={distributeEvenly}
                className="text-xs font-semibold text-[#1E293B] hover:underline cursor-pointer"
              >
                Auto-split {totalMarks} marks evenly
              </button>
            </div>

            <div className="space-y-2.5">
              {Array.from({ length: questionCount }, (_, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[#E4E8ED] bg-[#F7F8FA] p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono-tech font-bold text-[#17212B]">
                      Question {idx + 1}
                    </span>
                    {marksExtractedFlags[idx] && (
                      <StatusBadge variant="success">Marks extracted from sheet</StatusBadge>
                    )}
                    {marksMissingFlags[idx] && (
                      <StatusBadge variant="warning">Marks missing in sheet — enter marks</StatusBadge>
                    )}
                  </div>

                  <div>
                    <label htmlFor={`qc-qtext-${idx}`} className="sr-only">
                      Question {idx + 1} statement
                    </label>
                    <input
                      id={`qc-qtext-${idx}`}
                      type="text"
                      value={questionTexts[idx] ?? ""}
                      onChange={(e) =>
                        setQuestionTexts((prev) =>
                          prev.map((val, i) => (i === idx ? e.target.value : val))
                        )
                      }
                      placeholder="Optional question statement (extracted automatically if uploaded)"
                      className="w-full rounded-lg border border-[#E4E8ED] bg-white px-3 py-1.5 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-3">
                      <label htmlFor={`qc-qmarks-${idx}`} className="sr-only">
                        Question {idx + 1} marks
                      </label>
                      <input
                        id={`qc-qmarks-${idx}`}
                        type="number"
                        min={0.25}
                        step="0.25"
                        required
                        value={questionMarks[idx] ?? ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setQuestionMarks((prev) =>
                            prev.map((item, i) => (i === idx ? val : item))
                          );
                          if (Number(val) > 0) {
                            setMarksMissingFlags((prev) =>
                              prev.map((flag, i) => (i === idx ? false : flag))
                            );
                          }
                        }}
                        placeholder="Enter marks *"
                        className={`w-full rounded-lg border bg-white px-3 py-1.5 text-xs font-mono-tech ${
                          marksMissingFlags[idx] && !questionMarks[idx]
                            ? "border-[#D89532]"
                            : "border-[#E4E8ED]"
                        }`}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label htmlFor={`qc-qformula-${idx}`} className="sr-only">
                        Question {idx + 1} expected formula
                      </label>
                      <input
                        id={`qc-qformula-${idx}`}
                        type="text"
                        value={expectedFormulas[idx] ?? ""}
                        onChange={(e) =>
                          setExpectedFormulas((prev) =>
                            prev.map((item, i) => (i === idx ? e.target.value : item))
                          )
                        }
                        placeholder="Optional formula (e.g., F = m*a)"
                        className="w-full rounded-lg border border-[#E4E8ED] bg-white px-3 py-1.5 text-xs font-mono-tech"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <label htmlFor={`qc-qans-${idx}`} className="sr-only">
                        Question {idx + 1} expected answer
                      </label>
                      <input
                        id={`qc-qans-${idx}`}
                        type="text"
                        value={optionalAnswers[idx] ?? ""}
                        onChange={(e) =>
                          setOptionalAnswers((prev) =>
                            prev.map((item, i) => (i === idx ? e.target.value : item))
                          )
                        }
                        placeholder="Optional expected answer (e.g., 5 m/s^2)"
                        className="w-full rounded-lg border border-[#E4E8ED] bg-white px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || files.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 px-5 py-3 text-sm font-semibold text-white cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            {busy ? "AI Checking & Scoring Paper..." : "Check & Score Paper with AI"}
          </button>
        </form>
      </div>
    </AppShell>
  );
}
