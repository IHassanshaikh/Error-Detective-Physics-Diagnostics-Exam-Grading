"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { readApiJson } from "@/lib/safeFetchJson";
import { Upload, Plus, FileCheck2, FileText, Sparkles } from "lucide-react";

interface Rubric {
  id: string;
  criterionName: string;
  maximumMarks: number;
  expectedEvidence: string;
}

interface Question {
  id: string;
  questionNumber: number;
  questionText: string;
  maximumMarks: number;
  expectedFormula: string;
  expectedAnswer: string;
  topic: string;
  rubrics: Rubric[];
}

interface ExtractedDraft {
  questionNumber: number;
  questionText: string;
  maximumMarks: string;
  marksFoundInSheet: boolean;
  expectedFormula: string;
  expectedAnswer: string;
  topic: string;
}

interface ExamDetail {
  id: string;
  title: string;
  subject: string;
  totalMarks: number;
  checkingMode: string;
  questions: Question[];
  answerSheets: Array<{
    id: string;
    originalName: string;
    status: string;
    student: { user: { name: string } };
  }>;
}

export default function ExamDetailsPage() {
  const params = useParams<{ id: string }>();
  const examId = params.id;
  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [loading, setLoading] = useState(true);

  const [qNum, setQNum] = useState(1);
  const [qText, setQText] = useState("");
  const [qMarks, setQMarks] = useState(10);
  const [qFormula, setQFormula] = useState("");
  const [qAnswer, setQAnswer] = useState("");
  const [saving, setSaving] = useState(false);

  // Optional Question Sheet extraction state
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState("");
  const [drafts, setDrafts] = useState<ExtractedDraft[]>([]);
  const [savingDrafts, setSavingDrafts] = useState(false);

  const loadExam = useCallback(async () => {
    const res = await fetch(`/api/examiner/exams/${examId}`);
    if (res.ok) {
      const d = await res.json();
      setExam(d.exam);
      setQNum((d.exam?.questions?.length ?? 0) + 1);
    }
    setLoading(false);
  }, [examId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/examiner/exams/${examId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!active) return;
        if (d) {
          setExam(d.exam);
          setQNum((d.exam?.questions?.length ?? 0) + 1);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [examId]);

  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await fetch("/api/examiner/questions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        examId,
        questionNumber: Number(qNum),
        questionText: qText,
        maximumMarks: Number(qMarks),
        expectedFormula: qFormula,
        expectedAnswer: qAnswer,
      }),
    });
    if (res.ok) {
      setQText("");
      await loadExam();
    }
    setSaving(false);
  }

  async function handleQuestionSheetUpload(file: File) {
    setExtractError("");
    setExtracting(true);
    try {
      const form = new FormData();
      form.append("file", file);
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
      }>(res, "Failed to extract questions from sheet");
      if (!res.ok) {
        setExtractError(data.error || "Failed to extract questions from sheet");
        setExtracting(false);
        return;
      }

      const startNumber = (exam?.questions.length ?? 0) + 1;
      const mapped: ExtractedDraft[] = (data.questions || []).map(
        (
          q: {
            questionText: string;
            maximumMarks: number | null;
            marksFoundInSheet: boolean;
            expectedFormula: string;
            expectedAnswer: string;
            topic: string;
          },
          i: number
        ) => ({
          questionNumber: startNumber + i,
          questionText: q.questionText,
          maximumMarks: q.maximumMarks !== null ? String(q.maximumMarks) : "",
          marksFoundInSheet: Boolean(q.marksFoundInSheet && q.maximumMarks !== null),
          expectedFormula: q.expectedFormula || "",
          expectedAnswer: q.expectedAnswer || "",
          topic: q.topic || exam?.subject || "General",
        })
      );
      setDrafts(mapped);
    } catch {
      setExtractError("Network error extracting question sheet.");
    }
    setExtracting(false);
  }

  async function handleSaveDrafts() {
    setExtractError("");
    const missing = drafts.find((d) => !d.maximumMarks || Number(d.maximumMarks) <= 0);
    if (missing) {
      setExtractError(
        `Question ${missing.questionNumber} does not have marks from the sheet. Please enter marks before saving.`
      );
      return;
    }

    setSavingDrafts(true);
    const res = await fetch("/api/examiner/questions", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        examId,
        questions: drafts.map((d) => ({
          ...d,
          maximumMarks: Number(d.maximumMarks),
        })),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setExtractError(data.error || "Failed to save extracted questions");
      setSavingDrafts(false);
      return;
    }
    setDrafts([]);
    setSavingDrafts(false);
    await loadExam();
  }

  async function handleModeChange(mode: string) {
    await fetch(`/api/examiner/exams/${examId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkingMode: mode }),
    });
    await loadExam();
  }

  return (
    <AppShell
      role="EXAMINER"
      title={exam ? exam.title : "Examination Details"}
      subtitle={exam ? `${exam.subject} · Total ${exam.totalMarks} marks` : "Loading..."}
      actions={
        exam && (
          <div className="flex items-center gap-3">
            <select
              value={exam.checkingMode}
              onChange={(e) => handleModeChange(e.target.value)}
              className="rounded-lg border border-[#E4E8ED] bg-white px-3 py-2 text-xs font-semibold text-[#17212B]"
            >
              <option value="STRICT">STRICT MODE</option>
              <option value="BALANCED">BALANCED MODE</option>
              <option value="LENIENT">LENIENT MODE</option>
            </select>
            <Link
              href={`/examiner/exams/${exam.id}/upload`}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white"
            >
              <Upload className="h-3.5 w-3.5" />
              Bulk Upload Answer Sheets
            </Link>
          </div>
        )
      }
    >
      {loading || !exam ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          Loading examination...
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Questions & Rubrics List */}
          <div className="lg:col-span-7 space-y-4">
            {/* Optional Question Sheet Extraction Card */}
            <div className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-[#17212B]">
                  <FileText className="h-4 w-4 text-[#1E293B]" />
                  Optional: Extract Questions from Question Sheet
                </div>
                <span className="text-[11px] font-mono-tech text-[#697586]">
                  PDF / DOC / Picture
                </span>
              </div>
              <p className="text-xs text-[#697586]">
                If the questions are on a separate paper (and not repeated on student answer sheets),
                upload the question sheet here. Marks written on the sheet are extracted automatically;
                missing marks will be requested below.
              </p>

              <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#E4E8ED] hover:border-[#1E293B] bg-[#F7F8FA] p-4 text-xs font-semibold text-[#17212B] cursor-pointer">
                <Sparkles className="h-4 w-4 text-[#1E293B]" />
                {extracting
                  ? "Extracting questions & marks from sheet..."
                  : "Upload Question Sheet to Extract Questions"}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf,.doc,.docx"
                  className="hidden"
                  disabled={extracting}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleQuestionSheetUpload(f);
                  }}
                />
              </label>

              {extractError && (
                <div className="rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-3.5 py-2 text-xs font-medium text-[#D94B4B]">
                  {extractError}
                </div>
              )}

              {drafts.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-[#E4E8ED]">
                  <div className="text-xs font-bold text-[#17212B]">
                    Review Extracted Questions ({drafts.length})
                  </div>
                  {drafts.map((d, idx) => (
                    <div
                      key={d.questionNumber}
                      className="rounded-lg border border-[#E4E8ED] bg-[#F7F8FA] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-mono-tech font-bold text-[#17212B]">
                          Q{d.questionNumber}
                        </span>
                        {d.marksFoundInSheet ? (
                          <StatusBadge variant="success">Marks extracted from sheet</StatusBadge>
                        ) : (
                          <StatusBadge variant="warning">Marks not in sheet — enter marks</StatusBadge>
                        )}
                      </div>

                      <textarea
                        rows={2}
                        value={d.questionText}
                        onChange={(e) => {
                          const copy = [...drafts];
                          copy[idx].questionText = e.target.value;
                          setDrafts(copy);
                        }}
                        className="w-full rounded-lg border border-[#E4E8ED] bg-white px-3 py-1.5 text-xs"
                      />

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#697586] mb-1">
                            Marks *
                          </label>
                          <input
                            type="number"
                            min={0.5}
                            step="0.5"
                            placeholder="Enter marks"
                            value={d.maximumMarks}
                            onChange={(e) => {
                              const copy = [...drafts];
                              copy[idx].maximumMarks = e.target.value;
                              setDrafts(copy);
                            }}
                            className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-mono-tech ${
                              !d.maximumMarks ? "border-[#D89532]" : "border-[#E4E8ED]"
                            }`}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#697586] mb-1">
                            Expected Formula
                          </label>
                          <input
                            type="text"
                            value={d.expectedFormula}
                            onChange={(e) => {
                              const copy = [...drafts];
                              copy[idx].expectedFormula = e.target.value;
                              setDrafts(copy);
                            }}
                            className="w-full rounded-lg border border-[#E4E8ED] bg-white px-2.5 py-1.5 text-xs font-mono-tech"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#697586] mb-1">
                            Optional Answer
                          </label>
                          <input
                            type="text"
                            value={d.expectedAnswer}
                            onChange={(e) => {
                              const copy = [...drafts];
                              copy[idx].expectedAnswer = e.target.value;
                              setDrafts(copy);
                            }}
                            placeholder="e.g., 5 m/s^2"
                            className="w-full rounded-lg border border-[#E4E8ED] bg-white px-2.5 py-1.5 text-xs font-mono-tech"
                          />
                        </div>
                      </div>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={handleSaveDrafts}
                    disabled={savingDrafts}
                    className="rounded-lg bg-[#1E293B] hover:bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                  >
                    {savingDrafts ? "Saving Questions..." : "Save Extracted Questions to Exam"}
                  </button>
                </div>
              )}
            </div>

            {exam.questions.map((q) => (
              <div key={q.id} className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <StatusBadge variant="accent">Q{q.questionNumber}</StatusBadge>
                      <span className="text-xs font-mono-tech text-[#697586]">{q.topic}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#17212B] mt-2">{q.questionText}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold font-mono-tech text-[#17212B]">
                      {q.maximumMarks} marks
                    </div>
                  </div>
                </div>

                <div className="bg-[#17232D] text-[#E4E8ED] rounded-lg px-4 py-2.5 text-xs font-mono-tech flex flex-wrap gap-6">
                  <span>Formula: <strong className="text-white">{q.expectedFormula}</strong></span>
                  <span>Expected: <strong className="text-[#5ED3DF]">{q.expectedAnswer}</strong></span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {q.rubrics.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-lg border border-[#E4E8ED] bg-[#F7F8FA] px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between font-semibold text-[#17212B]">
                        <span>{r.criterionName}</span>
                        <span className="font-mono-tech">{r.maximumMarks}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            {/* Add Question Form */}
            <form
              onSubmit={handleAddQuestion}
              className="bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-bold text-[#17212B]">
                <Plus className="h-4 w-4 text-[#1E293B]" />
                Add Question Manually
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#17212B] mb-1">
                    Question #
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={qNum}
                    onChange={(e) => setQNum(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17212B] mb-1">
                    Maximum Marks
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={qMarks}
                    onChange={(e) => setQMarks(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#17212B] mb-1">
                  Question Statement
                </label>
                <textarea
                  rows={2}
                  required
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                  placeholder="Enter physics problem statement..."
                  className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#17212B] mb-1">
                    Expected Formula
                  </label>
                  <input
                    type="text"
                    required
                    value={qFormula}
                    onChange={(e) => setQFormula(e.target.value)}
                    className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#17212B] mb-1">
                    Expected Answer (with units)
                  </label>
                  <input
                    type="text"
                    required
                    value={qAnswer}
                    onChange={(e) => setQAnswer(e.target.value)}
                    className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#1E293B] hover:bg-[#0F172A] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {saving ? "Adding..." : "Add Question"}
              </button>
            </form>
          </div>

          {/* Uploaded Answer Sheets */}
          <div className="lg:col-span-5 bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[#17212B]">Uploaded Answer Sheets</h2>
              <Link
                href={`/examiner/exams/${exam.id}/results`}
                className="text-xs font-semibold text-[#1E293B] hover:underline"
              >
                View Results
              </Link>
            </div>
            {exam.answerSheets.length === 0 ? (
              <div className="text-xs text-[#697586] py-4">
                No student answer sheets uploaded yet.
              </div>
            ) : (
              <div className="space-y-2.5">
                {exam.answerSheets.map((sheet) => (
                  <div
                    key={sheet.id}
                    className="flex items-center justify-between rounded-lg border border-[#E4E8ED] p-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#17212B]">
                        {sheet.student.user.name}
                      </div>
                      <div className="text-xs text-[#697586]">{sheet.originalName}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge
                        variant={
                          sheet.status === "APPROVED"
                            ? "success"
                            : sheet.status === "EVALUATED"
                            ? "accent"
                            : "neutral"
                        }
                      >
                        {sheet.status}
                      </StatusBadge>
                      <Link
                        href={`/examiner/evaluation/${sheet.id}`}
                        className="inline-flex items-center gap-1 rounded-md bg-[#17232D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#22313D]"
                      >
                        <FileCheck2 className="h-3.5 w-3.5" />
                        Review
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
