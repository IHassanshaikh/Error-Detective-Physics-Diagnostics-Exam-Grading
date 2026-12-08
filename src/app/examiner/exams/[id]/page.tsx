"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { readApiJson } from "@/lib/safeFetchJson";
import { appendUpload } from "@/lib/clientUpload";
import { Upload, Plus, FileCheck2, FileText, Sparkles, Pencil, Trash2, X } from "lucide-react";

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
  const router = useRouter();
  const examId = params.id;
  const [exam, setExam] = useState<ExamDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [deletingExam, setDeletingExam] = useState(false);

  const [qNum, setQNum] = useState(1);
  const [qText, setQText] = useState("");
  const [qMarks, setQMarks] = useState(10);
  const [qFormula, setQFormula] = useState("");
  const [qAnswer, setQAnswer] = useState("");
  const [saving, setSaving] = useState(false);

  // Edit existing question state
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({
    questionNumber: "",
    questionText: "",
    maximumMarks: "",
    expectedFormula: "",
    expectedAnswer: "",
    topic: "",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Optional Question Sheet extraction state
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState("");
  const [drafts, setDrafts] = useState<ExtractedDraft[]>([]);
  const [savingDrafts, setSavingDrafts] = useState(false);

  const loadExam = useCallback(async () => {
    try {
      const res = await fetch(`/api/examiner/exams/${examId}`);
      const d = await readApiJson<{ error?: string; exam?: ExamDetail }>(
        res,
        "Failed to load examination."
      );
      if (!res.ok || !d.exam) {
        setLoadError(d.error || "Examination not found.");
        setExam(null);
      } else {
        setLoadError("");
        setExam(d.exam);
        setQNum((d.exam.questions?.length ?? 0) + 1);
      }
    } catch {
      setLoadError("Network error loading examination.");
    } finally {
      setLoading(false);
    }
  }, [examId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/examiner/exams/${examId}`)
      .then(async (res) => {
        const d = await readApiJson<{ error?: string; exam?: ExamDetail }>(
          res,
          "Failed to load examination."
        );
        if (!active) return;
        if (!res.ok || !d.exam) {
          setLoadError(d.error || "Examination not found.");
          setExam(null);
        } else {
          setLoadError("");
          setExam(d.exam);
          setQNum((d.exam.questions?.length ?? 0) + 1);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setLoadError("Network error loading examination.");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [examId]);

  async function handleAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setActionError("");
    try {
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
      const data = await readApiJson<{ error?: string }>(res, "Failed to add question.");
      if (!res.ok) {
        setActionError(data.error || "Failed to add question.");
      } else {
        setQText("");
        setQFormula("");
        setQAnswer("");
        setQMarks(10);
        await loadExam();
      }
    } catch {
      setActionError("Network error while adding question.");
    } finally {
      setSaving(false);
    }
  }

  function startEditQuestion(q: Question) {
    setActionError("");
    setEditingQuestionId(q.id);
    setEditForm({
      questionNumber: String(q.questionNumber),
      questionText: q.questionText,
      maximumMarks: String(q.maximumMarks),
      expectedFormula: q.expectedFormula || "",
      expectedAnswer: q.expectedAnswer || "",
      topic: q.topic || "",
    });
  }

  async function handleSaveQuestionEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingQuestionId) return;
    setSavingEdit(true);
    setActionError("");
    try {
      const res = await fetch("/api/examiner/questions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: editingQuestionId,
          questionNumber: Number(editForm.questionNumber),
          questionText: editForm.questionText,
          maximumMarks: Number(editForm.maximumMarks),
          expectedFormula: editForm.expectedFormula,
          expectedAnswer: editForm.expectedAnswer,
          topic: editForm.topic,
        }),
      });
      const data = await readApiJson<{ error?: string }>(res, "Failed to update question.");
      if (!res.ok) {
        setActionError(data.error || "Failed to update question.");
      } else {
        setEditingQuestionId(null);
        await loadExam();
      }
    } catch {
      setActionError("Network error while updating question.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteQuestion(questionId: string, qNumber: number) {
    if (!window.confirm(`Delete Question ${qNumber}? Existing evaluations for this question will also be removed.`)) {
      return;
    }
    setActionError("");
    try {
      const res = await fetch(`/api/examiner/questions?questionId=${encodeURIComponent(questionId)}`, {
        method: "DELETE",
      });
      const data = await readApiJson<{ error?: string }>(res, "Failed to delete question.");
      if (!res.ok) {
        setActionError(data.error || "Failed to delete question.");
      } else {
        if (editingQuestionId === questionId) setEditingQuestionId(null);
        await loadExam();
      }
    } catch {
      setActionError("Network error while deleting question.");
    }
  }

  async function handleDeleteExam() {
    if (!exam) return;
    if (!window.confirm(`Delete examination "${exam.title}" and all its questions and answer sheets? This cannot be undone.`)) {
      return;
    }
    setDeletingExam(true);
    setActionError("");
    try {
      const res = await fetch(`/api/examiner/exams/${examId}`, { method: "DELETE" });
      const data = await readApiJson<{ error?: string }>(res, "Failed to delete examination.");
      if (!res.ok) {
        setActionError(data.error || "Failed to delete examination.");
        setDeletingExam(false);
        return;
      }
      router.push("/examiner/exams");
      router.refresh();
    } catch {
      setActionError("Network error while deleting examination.");
      setDeletingExam(false);
    }
  }

  async function handleQuestionSheetUpload(file: File) {
    setExtractError("");
    setExtracting(true);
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
    } catch (err) {
      setExtractError(err instanceof Error && err.message ? err.message : "Network error extracting question sheet.");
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
    try {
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
      const data = await readApiJson<{ error?: string }>(res, "Failed to save extracted questions");
      if (!res.ok) {
        setExtractError(data.error || "Failed to save extracted questions");
        setSavingDrafts(false);
        return;
      }
      setDrafts([]);
      await loadExam();
    } catch {
      setExtractError("Network error while saving extracted questions.");
    } finally {
      setSavingDrafts(false);
    }
  }

  async function handleModeChange(mode: string) {
    setActionError("");
    try {
      const res = await fetch(`/api/examiner/exams/${examId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checkingMode: mode }),
      });
      const data = await readApiJson<{ error?: string }>(res, "Failed to update checking mode.");
      if (!res.ok) {
        setActionError(data.error || "Failed to update checking mode.");
        return;
      }
      await loadExam();
    } catch {
      setActionError("Network error while updating checking mode.");
    }
  }

  return (
    <AppShell
      role="EXAMINER"
      title={exam ? exam.title : loadError ? "Examination Not Found" : "Examination Details"}
      subtitle={exam ? `${exam.subject} · Total ${exam.totalMarks} marks` : loadError || "Loading..."}
      actions={
        exam && (
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Exam checking mode"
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
            <button
              type="button"
              onClick={handleDeleteExam}
              disabled={deletingExam}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F4C2C2] bg-[#FCECEC] hover:bg-[#F9DADA] px-3 py-2 text-xs font-semibold text-[#D94B4B] cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {deletingExam ? "Deleting..." : "Delete Exam"}
            </button>
          </div>
        )
      }
    >
      {actionError && (
        <div role="alert" className="mb-4 rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-4 py-2.5 text-xs font-medium text-[#D94B4B]">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          Loading examination...
        </div>
      ) : loadError || !exam ? (
        <div className="bg-white rounded-xl border border-[#F4C2C2] p-8 space-y-3">
          <div className="text-sm font-semibold text-[#D94B4B]">{loadError || "Examination not found."}</div>
          <Link href="/examiner/exams" className="inline-block text-xs font-semibold text-[#1E293B] hover:underline">
            ← Back to Examinations
          </Link>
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

              <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-[#E4E8ED] hover:border-[#1E293B] bg-[#F7F8FA] p-4 text-xs font-semibold text-[#17212B] cursor-pointer focus-within:ring-2 focus-within:ring-[#1E293B]">
                <Sparkles className="h-4 w-4 text-[#1E293B]" />
                {extracting
                  ? "Extracting questions & marks from sheet..."
                  : "Upload Question Sheet to Extract Questions"}
                <input
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf,.doc,.docx"
                  className="sr-only"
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
                        aria-label={`Question ${d.questionNumber} text`}
                        rows={2}
                        value={d.questionText}
                        onChange={(e) =>
                          setDrafts((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, questionText: e.target.value } : item
                            )
                          )
                        }
                        className="w-full rounded-lg border border-[#E4E8ED] bg-white px-3 py-1.5 text-xs"
                      />

                      <div className="grid sm:grid-cols-3 gap-2">
                        <div>
                          <label htmlFor={`draft-marks-${idx}`} className="block text-[11px] font-semibold text-[#697586] mb-1">
                            Marks *
                          </label>
                          <input
                            id={`draft-marks-${idx}`}
                            type="number"
                            min={0.25}
                            step="0.25"
                            placeholder="Enter marks"
                            value={d.maximumMarks}
                            onChange={(e) =>
                              setDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, maximumMarks: e.target.value } : item
                                )
                              )
                            }
                            className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs font-mono-tech ${
                              !d.maximumMarks ? "border-[#D89532]" : "border-[#E4E8ED]"
                            }`}
                          />
                        </div>
                        <div>
                          <label htmlFor={`draft-formula-${idx}`} className="block text-[11px] font-semibold text-[#697586] mb-1">
                            Expected Formula
                          </label>
                          <input
                            id={`draft-formula-${idx}`}
                            type="text"
                            value={d.expectedFormula}
                            onChange={(e) =>
                              setDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, expectedFormula: e.target.value } : item
                                )
                              )
                            }
                            className="w-full rounded-lg border border-[#E4E8ED] bg-white px-2.5 py-1.5 text-xs font-mono-tech"
                          />
                        </div>
                        <div>
                          <label htmlFor={`draft-answer-${idx}`} className="block text-[11px] font-semibold text-[#697586] mb-1">
                            Optional Answer
                          </label>
                          <input
                            id={`draft-answer-${idx}`}
                            type="text"
                            value={d.expectedAnswer}
                            onChange={(e) =>
                              setDrafts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, expectedAnswer: e.target.value } : item
                                )
                              )
                            }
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
                {editingQuestionId === q.id ? (
                  <form onSubmit={handleSaveQuestionEdit} className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#17212B]">Edit Question #{q.questionNumber}</span>
                      <button
                        type="button"
                        onClick={() => setEditingQuestionId(null)}
                        aria-label="Cancel question edit"
                        className="rounded border border-[#E4E8ED] p-1 text-[#697586] hover:text-[#17212B] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label htmlFor={`edit-qnum-${q.id}`} className="block text-[11px] font-semibold text-[#697586] mb-1">
                          Question #
                        </label>
                        <input
                          id={`edit-qnum-${q.id}`}
                          type="number"
                          min={1}
                          required
                          value={editForm.questionNumber}
                          onChange={(e) => setEditForm((f) => ({ ...f, questionNumber: e.target.value }))}
                          className="w-full rounded-lg border border-[#E4E8ED] px-2.5 py-1.5 text-xs font-mono-tech"
                        />
                      </div>
                      <div>
                        <label htmlFor={`edit-qmarks-${q.id}`} className="block text-[11px] font-semibold text-[#697586] mb-1">
                          Maximum Marks
                        </label>
                        <input
                          id={`edit-qmarks-${q.id}`}
                          type="number"
                          min={0.25}
                          step="0.25"
                          required
                          value={editForm.maximumMarks}
                          onChange={(e) => setEditForm((f) => ({ ...f, maximumMarks: e.target.value }))}
                          className="w-full rounded-lg border border-[#E4E8ED] px-2.5 py-1.5 text-xs font-mono-tech"
                        />
                      </div>
                      <div>
                        <label htmlFor={`edit-qtopic-${q.id}`} className="block text-[11px] font-semibold text-[#697586] mb-1">
                          Topic
                        </label>
                        <input
                          id={`edit-qtopic-${q.id}`}
                          type="text"
                          value={editForm.topic}
                          onChange={(e) => setEditForm((f) => ({ ...f, topic: e.target.value }))}
                          className="w-full rounded-lg border border-[#E4E8ED] px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor={`edit-qtext-${q.id}`} className="block text-[11px] font-semibold text-[#697586] mb-1">
                        Question Statement
                      </label>
                      <textarea
                        id={`edit-qtext-${q.id}`}
                        rows={2}
                        required
                        value={editForm.questionText}
                        onChange={(e) => setEditForm((f) => ({ ...f, questionText: e.target.value }))}
                        className="w-full rounded-lg border border-[#E4E8ED] px-3 py-1.5 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor={`edit-qformula-${q.id}`} className="block text-[11px] font-semibold text-[#697586] mb-1">
                          Expected Formula (Optional)
                        </label>
                        <input
                          id={`edit-qformula-${q.id}`}
                          type="text"
                          value={editForm.expectedFormula}
                          onChange={(e) => setEditForm((f) => ({ ...f, expectedFormula: e.target.value }))}
                          className="w-full rounded-lg border border-[#E4E8ED] px-2.5 py-1.5 text-xs font-mono-tech"
                        />
                      </div>
                      <div>
                        <label htmlFor={`edit-qanswer-${q.id}`} className="block text-[11px] font-semibold text-[#697586] mb-1">
                          Expected Answer (Optional)
                        </label>
                        <input
                          id={`edit-qanswer-${q.id}`}
                          type="text"
                          value={editForm.expectedAnswer}
                          onChange={(e) => setEditForm((f) => ({ ...f, expectedAnswer: e.target.value }))}
                          className="w-full rounded-lg border border-[#E4E8ED] px-2.5 py-1.5 text-xs font-mono-tech"
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={savingEdit}
                        className="rounded-lg bg-[#1E293B] hover:bg-[#0F172A] px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                      >
                        {savingEdit ? "Saving..." : "Save Changes"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingQuestionId(null)}
                        className="rounded-lg border border-[#E4E8ED] px-3.5 py-1.5 text-xs font-semibold text-[#17212B] cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <StatusBadge variant="accent">Q{q.questionNumber}</StatusBadge>
                          <span className="text-xs font-mono-tech text-[#697586]">{q.topic}</span>
                        </div>
                        <p className="text-sm font-semibold text-[#17212B] mt-2">{q.questionText}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-bold font-mono-tech text-[#17212B]">
                          {q.maximumMarks} marks
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditQuestion(q)}
                          aria-label={`Edit question ${q.questionNumber}`}
                          className="rounded border border-[#E4E8ED] p-1.5 text-[#697586] hover:text-[#17212B] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQuestion(q.id, q.questionNumber)}
                          aria-label={`Delete question ${q.questionNumber}`}
                          className="rounded border border-[#F4C2C2] bg-[#FCECEC] p-1.5 text-[#D94B4B] hover:bg-[#F9DADA] cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="bg-[#17232D] text-[#E4E8ED] rounded-lg px-4 py-2.5 text-xs font-mono-tech flex flex-wrap gap-6">
                      <span>Formula: <strong className="text-white">{q.expectedFormula || "Auto-derived"}</strong></span>
                      <span>Expected: <strong className="text-[#5ED3DF]">{q.expectedAnswer || "Auto-derived"}</strong></span>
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
                  </>
                )}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="add-q-num" className="block text-xs font-semibold text-[#17212B] mb-1">
                    Question #
                  </label>
                  <input
                    id="add-q-num"
                    type="number"
                    min={1}
                    required
                    value={qNum}
                    onChange={(e) => setQNum(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
                <div>
                  <label htmlFor="add-q-marks" className="block text-xs font-semibold text-[#17212B] mb-1">
                    Maximum Marks
                  </label>
                  <input
                    id="add-q-marks"
                    type="number"
                    min={0.25}
                    step="0.25"
                    required
                    value={qMarks}
                    onChange={(e) => setQMarks(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="add-q-text" className="block text-xs font-semibold text-[#17212B] mb-1">
                  Question Statement
                </label>
                <textarea
                  id="add-q-text"
                  rows={2}
                  required
                  minLength={3}
                  value={qText}
                  onChange={(e) => setQText(e.target.value)}
                  placeholder="Enter physics problem statement..."
                  className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="add-q-formula" className="block text-xs font-semibold text-[#17212B] mb-1">
                    Expected Formula <span className="text-[#697586] font-normal">(Optional)</span>
                  </label>
                  <input
                    id="add-q-formula"
                    type="text"
                    value={qFormula}
                    onChange={(e) => setQFormula(e.target.value)}
                    placeholder="e.g., F = m * a"
                    className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-sm font-mono-tech"
                  />
                </div>
                <div>
                  <label htmlFor="add-q-answer" className="block text-xs font-semibold text-[#17212B] mb-1">
                    Expected Answer (with units) <span className="text-[#697586] font-normal">(Optional)</span>
                  </label>
                  <input
                    id="add-q-answer"
                    type="text"
                    value={qAnswer}
                    onChange={(e) => setQAnswer(e.target.value)}
                    placeholder="e.g., 20 N"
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
