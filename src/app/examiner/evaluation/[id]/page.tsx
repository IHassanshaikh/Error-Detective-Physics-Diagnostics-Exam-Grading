"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { MathRenderer } from "@/components/equations/MathRenderer";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldCheck, ShieldAlert, Info } from "lucide-react";
import type { BoundingBox, ExtractedStep } from "@/types";

/* ------------------------------------------------------------------ */
/* Types - mirror what /api/examiner/evaluation/[id] returns          */
/* ------------------------------------------------------------------ */
interface VerificationPart {
  label: string;
  expected: string;
  student: string;
  verified: boolean;
  message: string;
}
interface Verification {
  engine?: string;
  status?: string;
  all_parts_verified?: boolean;
  arithmetic_ok?: boolean;
  parts?: VerificationPart[];
}
interface StepAnalysis {
  step: number;
  status: "correct" | "incorrect" | "propagated_error" | "unclear";
  explanation?: string;
  correct_work?: string;
}
interface EvalCriterion {
  id: string;
  criterionName: string;
  maximumMarks: number;
  awardedMarks: number;
  status: string;
  explanation: string;
}
interface EvalError {
  id: string;
  errorCategory: string;
  stepNumber: number;
  isFirstError: boolean;
  isPropagated: boolean;
  studentWork: string;
  correctWork: string;
  explanation: string;
}
interface EvalRecord {
  id: string;
  aiAwardedMarks: number;
  examinerAdjustedMarks: number | null;
  finalApprovedMarks: number | null;
  maximumMarks: number;
  checkingMode: string;
  aiConfidence: number;
  evaluationExplanation: string;
  firstErrorStep: number | null;
  sympyVerified: boolean;
  unitVerified: boolean;
  requiresManualReview: boolean;
  autoGraded: boolean;
  status: string;
  examinerApproved: boolean;
  examinerComment: string | null;
  stepsAnalysisJson: string;
  verificationJson: string;
  reviewReasonsJson: string;
  criteria: EvalCriterion[];
  detectedErrors: EvalError[];
  auditLogs: Array<{
    id: string;
    action: string;
    previousMarks: number | null;
    newMarks: number | null;
    reason: string | null;
    createdAt: string;
    examiner: { name: string };
  }>;
}
interface QuestionEval {
  id: string;
  pageNumber: number;
  pageSource: string;
  anchorText: string | null;
  boundingBoxJson: string | null;
  extractedText: string;
  extractedStepsJson: string;
  ocrConfidence: number;
  question: {
    id: string;
    questionNumber: number;
    questionText: string;
    maximumMarks: number;
    expectedFormula: string;
    expectedAnswer: string;
  };
  evaluationResult: EvalRecord | null;
}
interface SheetDetail {
  id: string;
  filePath: string;
  originalName: string;
  mimeType: string;
  pageCount: number | null;
  status: string;
  exam: { id: string; title: string; checkingMode: string; negativeMarking?: boolean };
  student: { user: { name: string; email: string } };
  questionAnswers: QuestionEval[];
}

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));
const finalMarks = (ev: EvalRecord) => ev.finalApprovedMarks ?? ev.examinerAdjustedMarks ?? ev.aiAwardedMarks;

const STEP_STYLE: Record<StepAnalysis["status"], { box: string; label: string }> = {
  correct: { box: "bg-[#22313D] border-[#21865B]", label: "Correct" },
  incorrect: { box: "bg-[#2B1D22] border-[#D94B4B]", label: "Incorrect" },
  propagated_error: { box: "bg-[#2B2519] border-[#D99A2B]", label: "Carried-over error" },
  unclear: { box: "bg-[#22313D] border-[#697586]", label: "Unclear" },
};

/* ------------------------------------------------------------------ */
/* Page                                                               */
/* ------------------------------------------------------------------ */
export default function ExaminerEvaluationReviewPage() {
  const params = useParams<{ id: string }>();
  const sheetId = params.id;

  const [sheet, setSheet] = useState<SheetDetail | null>(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [selectedQaId, setSelectedQaId] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "reeval" | "bulk">("");
  const [reevalMode, setReevalMode] = useState("BALANCED");
  const modeInitializedRef = useRef(false);

  const loadSheet = useCallback(async () => {
    try {
      const res = await fetch(`/api/examiner/evaluation/${sheetId}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(d.error || "Failed to load evaluation.");
        return;
      }
      setLoadError("");
      setSheet(d.answerSheet);
      if (!modeInitializedRef.current && d.answerSheet?.exam?.checkingMode) {
        setReevalMode(d.answerSheet.exam.checkingMode);
        modeInitializedRef.current = true;
      }
    } catch {
      setLoadError("Network error while loading the evaluation.");
    }
  }, [sheetId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data fetch
    loadSheet();
  }, [loadSheet]);

  // Selection is by id so it survives reloads; fall back to the first question.
  const currentQa = useMemo(() => {
    if (!sheet) return null;
    return sheet.questionAnswers.find((q) => q.id === selectedQaId) ?? sheet.questionAnswers[0] ?? null;
  }, [sheet, selectedQaId]);

  async function handleReevaluate() {
    if (!sheet) return;
    if (!window.confirm("Re-run AI evaluation? Questions you already approved are kept untouched.")) return;
    setBusy("reeval");
    setActionError("");
    try {
      const res = await fetch("/api/examiner/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answerSheetId: sheet.id, checkingMode: reevalMode }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setActionError(d.error || "Re-evaluation failed.");
      }
      await loadSheet();
    } catch {
      setActionError("Network error during re-evaluation.");
    }
    setBusy("");
  }

  async function approveAllClean() {
    if (!sheet) return;
    const clean = sheet.questionAnswers.filter(
      (qa) => qa.evaluationResult && !qa.evaluationResult.examinerApproved && !qa.evaluationResult.requiresManualReview && qa.evaluationResult.autoGraded
    );
    if (clean.length === 0) {
      setActionError("No unflagged, auto-graded questions left to approve.");
      return;
    }
    if (!window.confirm(`Approve ${clean.length} auto-graded question(s) that have no review flags?`)) return;
    setBusy("bulk");
    setActionError("");
    for (const qa of clean) {
      const ev = qa.evaluationResult!;
      const res = await fetch("/api/examiner/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evaluationId: ev.id, adjustedMarks: finalMarks(ev), approve: true }),
      });
      if (!res.ok) {
        setActionError(`Could not approve Q${qa.question.questionNumber}.`);
        break;
      }
    }
    await loadSheet();
    setBusy("");
  }

  const totals = useMemo(() => {
    if (!sheet) return { got: 0, max: 0, approved: 0, count: 0 };
    let got = 0;
    let max = 0;
    let approved = 0;
    for (const qa of sheet.questionAnswers) {
      max += qa.question.maximumMarks;
      const ev = qa.evaluationResult;
      if (ev) {
        got += finalMarks(ev);
        if (ev.examinerApproved) approved += 1;
      }
    }
    return { got, max, approved, count: sheet.questionAnswers.length };
  }, [sheet]);

  return (
    <AppShell
      role="EXAMINER"
      title={sheet ? `Review: ${sheet.student.user.name}` : "Evaluation Review"}
      subtitle={
        sheet
          ? `${sheet.exam.title} · Sheet Status: ${sheet.status} · ${fmt(totals.got)} / ${fmt(totals.max)} marks · ${totals.approved}/${totals.count} approved`
          : loadError || "Loading..."
      }
      actions={
        sheet && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={approveAllClean}
              disabled={busy !== ""}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E4E8ED] bg-white px-3 py-2 text-xs font-semibold text-[#17212B] hover:border-[#1E293B] cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve unflagged
            </button>
            <select
              value={reevalMode}
              onChange={(e) => setReevalMode(e.target.value)}
              aria-label="Checking mode"
              className="rounded-lg border border-[#E4E8ED] bg-white px-3 py-2 text-xs font-semibold"
            >
              <option value="STRICT">STRICT</option>
              <option value="BALANCED">BALANCED</option>
              <option value="LENIENT">LENIENT</option>
            </select>
            <button
              onClick={handleReevaluate}
              disabled={busy !== ""}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#17232D] hover:bg-[#22313D] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busy === "reeval" ? "animate-spin" : ""}`} />
              {busy === "reeval" ? "Re-evaluating…" : "Re-evaluate"}
            </button>
          </div>
        )
      }
    >
      {actionError && (
        <div role="alert" className="mb-4 rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-4 py-2.5 text-xs text-[#D94B4B]">
          {actionError}
        </div>
      )}

      {!sheet ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          {loadError || "Loading evaluation..."}
        </div>
      ) : (
        <div className="space-y-6">
          <QuestionTable sheet={sheet} selectedId={currentQa?.id ?? null} onSelect={setSelectedQaId} />

          {currentQa && (
            <div className="grid lg:grid-cols-12 gap-6">
              <OriginalSheetPanel key={currentQa.id} sheet={sheet} qa={currentQa} onChanged={loadSheet} onError={setActionError} />
              <ExtractedWorkPanel qa={currentQa} />
              <ReviewPanel
                key={currentQa.evaluationResult?.id ?? currentQa.id}
                qa={currentQa}
                negativeMarking={Boolean(sheet.exam.negativeMarking)}
                onChanged={loadSheet}
                onError={setActionError}
              />
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}

/* ------------------------------------------------------------------ */
/* Question table                                                     */
/* ------------------------------------------------------------------ */
function VerificationBadge({ ev }: { ev: EvalRecord | null }) {
  if (!ev) return <StatusBadge variant="neutral">—</StatusBadge>;
  const v = safeJson<Verification>(ev.verificationJson, {});
  if (v.engine === "unavailable" || v.status === "UNAVAILABLE") return <StatusBadge variant="warning">Engine offline</StatusBadge>;
  if (v.status === "NO_REFERENCE") return <StatusBadge variant="neutral">No reference</StatusBadge>;
  if (ev.sympyVerified) return <StatusBadge variant="success">SymPy OK</StatusBadge>;
  if (v.status === "PARTIAL") return <StatusBadge variant="success">Numeric OK</StatusBadge>;
  if (v.status === "UNVERIFIABLE") return <StatusBadge variant="warning">Unverifiable</StatusBadge>;
  return <StatusBadge variant="error">Mismatch</StatusBadge>;
}

function QuestionTable({
  sheet,
  selectedId,
  onSelect,
}: {
  sheet: SheetDetail;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="bg-white rounded-xl border border-[#E4E8ED] overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-[#F7F8FA] text-[#697586] text-xs">
          <tr>
            <th className="text-left font-semibold px-6 py-3">Question</th>
            <th className="text-right font-semibold px-4 py-3">Max</th>
            <th className="text-right font-semibold px-4 py-3">AI Marks</th>
            <th className="text-right font-semibold px-4 py-3">Final / Adjusted</th>
            <th className="text-right font-semibold px-4 py-3">Page</th>
            <th className="text-left font-semibold px-4 py-3">Verification</th>
            <th className="text-left font-semibold px-6 py-3">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E4E8ED]">
          {sheet.questionAnswers.map((qa) => {
            const ev = qa.evaluationResult;
            const active = qa.id === selectedId;
            const text = qa.question.questionText;
            return (
              <tr
                key={qa.id}
                tabIndex={0}
                aria-selected={active}
                onClick={() => onSelect(qa.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(qa.id);
                  }
                }}
                className={`cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] ${
                  active ? "bg-[#EEF2F6]/70" : "hover:bg-[#F7F8FA]"
                }`}
              >
                <td className="px-6 py-3.5 font-semibold text-[#17212B]">
                  Q{qa.question.questionNumber}: {text.length > 60 ? `${text.slice(0, 60)}…` : text}
                </td>
                <td className="px-4 py-3.5 text-right font-mono-tech">{fmt(qa.question.maximumMarks)}</td>
                <td className="px-4 py-3.5 text-right font-mono-tech">{ev ? fmt(ev.aiAwardedMarks) : "—"}</td>
                <td className="px-4 py-3.5 text-right font-mono-tech font-bold">{ev ? fmt(finalMarks(ev)) : "—"}</td>
                <td className="px-4 py-3.5 text-right font-mono-tech">
                  {sheet.mimeType === "application/pdf" ? qa.pageNumber : "—"}
                </td>
                <td className="px-4 py-3.5">
                  <VerificationBadge ev={ev} />
                </td>
                <td className="px-6 py-3.5">
                  <StatusBadge
                    variant={ev?.examinerApproved ? "success" : ev?.requiresManualReview ? "warning" : "neutral"}
                  >
                    {!ev ? "Not evaluated" : ev.examinerApproved ? "Approved" : !ev.autoGraded ? "Needs marking" : ev.status}
                  </StatusBadge>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Left: original sheet viewer - page comes from the SELECTED question */
/* ------------------------------------------------------------------ */
function OriginalSheetPanel({
  sheet,
  qa,
  onChanged,
  onError,
}: {
  sheet: SheetDetail;
  qa: QuestionEval;
  onChanged: () => Promise<void>;
  onError: (m: string) => void;
}) {
  const isPdf = sheet.mimeType === "application/pdf";
  const maxPage = sheet.pageCount && sheet.pageCount > 0 ? sheet.pageCount : null;
  const mappedPage = Math.max(1, qa.pageNumber || 1);
  // Remounted per question (key) so the viewer always opens on THAT question's page.
  const [pdfPage, setPdfPage] = useState(maxPage ? Math.min(mappedPage, maxPage) : mappedPage);
  const [saving, setSaving] = useState(false);
  const bbox = safeJson<BoundingBox | null>(qa.boundingBoxJson, null);
  const dirtyMapping = pdfPage !== mappedPage;

  async function saveMapping() {
    setSaving(true);
    try {
      const res = await fetch("/api/examiner/page-mapping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionAnswerId: qa.id, pageNumber: pdfPage }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        onError(d.error || "Could not save page mapping.");
      } else {
        await onChanged();
      }
    } catch {
      onError("Network error while saving page mapping.");
    }
    setSaving(false);
  }

  return (
    <div className="lg:col-span-4 bg-white rounded-xl border border-[#E4E8ED] p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-[#697586]">Original Answer Sheet</span>
        {isPdf && (
          <div className="flex items-center gap-1.5 text-xs font-mono-tech">
            <button
              type="button"
              disabled={pdfPage <= 1}
              onClick={() => setPdfPage((p) => Math.max(1, p - 1))}
              className="rounded border border-[#E4E8ED] px-2 py-0.5 hover:bg-[#F7F8FA] cursor-pointer disabled:opacity-40"
            >
              Prev
            </button>
            <span className="px-1 text-[#17212B] font-semibold">
              Page {pdfPage}
              {maxPage ? ` / ${maxPage}` : ""}
            </span>
            <button
              type="button"
              disabled={maxPage !== null && pdfPage >= maxPage}
              onClick={() => setPdfPage((p) => (maxPage ? Math.min(maxPage, p + 1) : p + 1))}
              className="rounded border border-[#E4E8ED] px-2 py-0.5 hover:bg-[#F7F8FA] cursor-pointer disabled:opacity-40"
            >
              Next
            </button>
          </div>
        )}
      </div>

      <div className="relative rounded-lg border border-[#E4E8ED] overflow-hidden bg-[#F7F8FA]">
        {isPdf ? (
          <iframe
            key={`${sheet.id}-${qa.id}-p${pdfPage}`}
            src={`/api/files/${sheet.filePath}#page=${pdfPage}&view=FitH`}
            className="w-full h-[460px]"
            title={`Answer sheet, Q${qa.question.questionNumber}, page ${pdfPage}`}
          />
        ) : !sheet.mimeType.startsWith("image/") ? (
          // Word documents cannot be previewed inline by browsers.
          <div className="h-[220px] flex flex-col items-center justify-center gap-2 p-6 text-center">
            <p className="text-sm font-semibold text-[#17212B]">Word document — preview not available</p>
            <p className="text-xs text-[#697586]">The transcribed working is shown alongside. Open the original to compare.</p>
            <a
              href={`/api/files/${sheet.filePath}`}
              download={sheet.originalName}
              className="mt-1 inline-flex items-center rounded-lg border border-[#E4E8ED] bg-white px-3 py-1.5 text-xs font-semibold text-[#17212B] hover:border-[#1E293B]"
            >
              Download {sheet.originalName}
            </a>
          </div>
        ) : (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/files/${sheet.filePath}`} alt="Student answer sheet" className="w-full h-auto object-contain" />
            {bbox && (
              <div
                aria-hidden
                className="absolute border-2 border-[#D99A2B] bg-[#D99A2B]/10 pointer-events-none"
                style={{ left: `${bbox.x}%`, top: `${bbox.y}%`, width: `${bbox.width}%`, height: `${bbox.height}%` }}
              />
            )}
          </div>
        )}
      </div>

      <div className="space-y-1 text-xs font-mono-tech text-[#697586]">
        <div className="flex items-center justify-between">
          <span>OCR confidence: {Math.round(qa.ocrConfidence * 100)}%</span>
          {isPdf && (
            <span>
              Q{qa.question.questionNumber} → page {mappedPage} ({qa.pageSource === "EXAMINER" ? "examiner-set" : "OCR"})
            </span>
          )}
        </div>
        {qa.anchorText && <div>Detected label: “{qa.anchorText}”</div>}
        {bbox && isPdf && (
          <div>
            Region: x {Math.round(bbox.x)}% · y {Math.round(bbox.y)}% · {Math.round(bbox.width)}×{Math.round(bbox.height)}%
          </div>
        )}
      </div>

      {isPdf && dirtyMapping && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-[#F4DBAC] bg-[#FDF5E7] px-3 py-2 text-xs text-[#B87718]">
          <span>Viewing page {pdfPage}, mapped page is {mappedPage}.</span>
          <span className="flex gap-1.5">
            <button type="button" onClick={() => setPdfPage(mappedPage)} className="underline cursor-pointer">
              Reset
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={saveMapping}
              className="rounded bg-[#B87718] px-2 py-0.5 font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              Set as Q{qa.question.questionNumber} page
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Middle: extracted working + criterion breakdown                    */
/* ------------------------------------------------------------------ */
function ExtractedWorkPanel({ qa }: { qa: QuestionEval }) {
  const ev = qa.evaluationResult;
  const steps = safeJson<ExtractedStep[]>(qa.extractedStepsJson, []);
  const analysis = safeJson<StepAnalysis[]>(ev?.stepsAnalysisJson, []);
  const byStep = new Map(analysis.map((a) => [a.step, a]));

  return (
    <div className="lg:col-span-4 bg-[#17232D] text-[#E4E8ED] rounded-xl border border-[#22313D] p-5 space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-[#8FA0B2]">
          Extracted Working · Q{qa.question.questionNumber}
        </span>
        {ev && <StatusBadge variant="dark">{ev.checkingMode}</StatusBadge>}
      </div>

      {steps.length === 0 ? (
        <div className="rounded-lg bg-[#22313D] px-3.5 py-3 text-xs text-[#8FA0B2]">
          No working was extracted for this question.
        </div>
      ) : (
        <ol className="space-y-2">
          {steps.map((s) => {
            const a = byStep.get(s.step);
            const status: StepAnalysis["status"] =
              a?.status ?? (ev?.firstErrorStep === s.step ? "incorrect" : "unclear");
            const style = STEP_STYLE[ev ? status : "unclear"];
            return (
              <li key={s.step} className={`rounded-lg px-3.5 py-2.5 border-l-4 ${style.box}`}>
                <div className="flex items-center justify-between text-[10px] font-mono-tech uppercase text-[#8FA0B2]">
                  <span>
                    Step {s.step} · {s.type}
                  </span>
                  {ev && <span>{style.label}</span>}
                </div>
                <div className="mt-1 text-sm text-white leading-relaxed">
                  {s.content && <div className="font-mono-tech text-xs whitespace-pre-wrap">{s.content}</div>}
                  {s.latex && s.latex !== s.content && /[\\^_{}]/.test(s.latex) && (
                    <div className="mt-1 text-[#CBD5E1]">
                      <MathRenderer latex={s.latex} />
                    </div>
                  )}
                </div>
                {a && status !== "correct" && (
                  <div className="mt-1.5 text-[11px] text-[#F2B8B8]">
                    {a.explanation}
                    {a.correct_work ? <span className="block font-mono-tech text-[#CBD5E1]">Should be: {a.correct_work}</span> : null}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <div className="border-t border-[#22313D] pt-3 space-y-2">
        <div className="text-xs font-bold text-white">Criterion Breakdown</div>
        {!ev || ev.criteria.length === 0 ? (
          <div className="text-xs text-[#8FA0B2]">Not evaluated yet.</div>
        ) : (
          ev.criteria.map((c) => {
            const full = c.awardedMarks >= c.maximumMarks;
            return (
              <div key={c.id} className="bg-[#22313D] rounded px-3 py-2 text-xs">
                <div className="flex items-center justify-between">
                  <span>{c.criterionName}</span>
                  <span className={`font-mono-tech font-semibold ${full ? "text-[#5ED3DF]" : "text-[#F2B8B8]"}`}>
                    {fmt(c.awardedMarks)} / {fmt(c.maximumMarks)}
                  </span>
                </div>
                {!full && c.explanation && <div className="mt-1 text-[11px] text-[#8FA0B2]">{c.explanation}</div>}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Right: review & approval - all values from the selected evaluation */
/* ------------------------------------------------------------------ */
function ReviewPanel({
  qa,
  negativeMarking,
  onChanged,
  onError,
}: {
  qa: QuestionEval;
  negativeMarking: boolean;
  onChanged: () => Promise<void>;
  onError: (m: string) => void;
}) {
  const ev = qa.evaluationResult;
  const max = ev?.maximumMarks ?? qa.question.maximumMarks;
  const minMarks = negativeMarking ? -max : 0;
  const [marks, setMarks] = useState(ev ? String(ev.examinerAdjustedMarks ?? ev.aiAwardedMarks) : "");
  const [comment, setComment] = useState(ev?.examinerComment ?? "");
  const [saving, setSaving] = useState(false);

  if (!ev) {
    return (
      <div className="lg:col-span-4 bg-white rounded-xl border border-[#E4E8ED] p-5 text-sm text-[#697586]">
        <div className="text-xs font-bold uppercase tracking-wider text-[#697586] mb-3">Examiner Review &amp; Approval</div>
        Q{qa.question.questionNumber} has not been evaluated yet. Use <strong>Re-evaluate</strong> to run the AI check.
      </div>
    );
  }

  const parsed = marks.trim() === "" ? NaN : Number(marks);
  const invalid = !Number.isFinite(parsed) || parsed < minMarks || parsed > max;
  const verification = safeJson<Verification>(ev.verificationJson, {});
  const reasons = safeJson<string[]>(ev.reviewReasonsJson, []);
  const hasErrors = ev.detectedErrors.length > 0;
  const fullMarks = ev.aiAwardedMarks >= ev.maximumMarks;

  async function submit(approve: boolean) {
    if (!ev || invalid) return;
    setSaving(true);
    try {
      const res = await fetch("/api/examiner/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evaluationId: ev.id, adjustedMarks: parsed, comment, approve }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        onError(d.error || "Could not save.");
      } else {
        onError("");
        await onChanged();
      }
    } catch {
      onError("Network error while saving.");
    }
    setSaving(false);
  }

  return (
    <div className="lg:col-span-4 bg-white rounded-xl border border-[#E4E8ED] p-5 space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-[#697586]">
          Examiner Review &amp; Approval · Q{qa.question.questionNumber}
        </span>
        {ev.examinerApproved && <StatusBadge variant="success">Approved</StatusBadge>}
      </div>

      {!ev.autoGraded && (
        <div role="status" className="flex gap-2 rounded-lg border border-[#F4DBAC] bg-[#FDF5E7] p-3 text-xs text-[#B87718]">
          <Info className="h-4 w-4 shrink-0" />
          <span>This answer could not be auto-graded. Review the original sheet and enter marks manually.</span>
        </div>
      )}

      <div className="rounded-lg bg-[#F7F8FA] border border-[#E4E8ED] p-3.5 text-xs text-[#17212B] leading-relaxed">
        {ev.evaluationExplanation}
      </div>

      {/* Verification */}
      <div className="rounded-lg border border-[#E4E8ED] p-3 text-xs space-y-1.5">
        <div className="flex items-center gap-1.5 font-semibold text-[#17212B]">
          {ev.sympyVerified ? (
            <ShieldCheck className="h-3.5 w-3.5 text-[#21865B]" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5 text-[#B87718]" />
          )}
          Independent verification: {verification.status ?? (ev.sympyVerified ? "VERIFIED" : "—")}
        </div>
        {(verification.parts ?? []).map((p, i) => (
          <div key={i} className="flex items-start justify-between gap-2 text-[11px]">
            <span className="text-[#697586]">
              {p.label ? `(${p.label})` : "Answer"}: {p.student || "—"} vs {p.expected}
            </span>
            <span className={p.verified ? "text-[#21865B] font-semibold" : "text-[#D94B4B] font-semibold"}>
              {p.verified ? "✓" : "✗"}
            </span>
          </div>
        ))}
      </div>

      {/* Errors, or clean confirmation */}
      {hasErrors ? (
        ev.detectedErrors.map((err) => (
          <div key={err.id} className="rounded-lg border border-[#F4C2C2] bg-[#FCECEC] p-3 space-y-1 text-xs">
            <div className="flex items-center gap-1.5 font-bold text-[#D94B4B]">
              <AlertTriangle className="h-3.5 w-3.5" />
              {err.errorCategory} (Step {err.stepNumber})
            </div>
            {err.studentWork && <div className="font-mono-tech text-[#17212B]">Student: {err.studentWork}</div>}
            {err.correctWork && <div className="font-mono-tech text-[#21865B]">Expected: {err.correctWork}</div>}
            <div className="text-[#17212B]">{err.explanation}</div>
          </div>
        ))
      ) : ev.autoGraded && fullMarks ? (
        <div className="flex items-center gap-2 rounded-lg border border-[#BCE3D0] bg-[#EAF6F0] p-3 text-xs font-semibold text-[#21865B]">
          <CheckCircle2 className="h-4 w-4" />
          No errors detected — full marks.
        </div>
      ) : ev.autoGraded ? (
        <div className="flex gap-2 rounded-lg border border-[#F4DBAC] bg-[#FDF5E7] p-3 text-xs text-[#B87718]">
          <Info className="h-4 w-4 shrink-0" />
          <span>No specific error was flagged, but marks were withheld (e.g. missing or incomplete parts). See the criterion breakdown.</span>
        </div>
      ) : null}

      {reasons.length > 0 && (
        <ul className="rounded-lg border border-[#F4DBAC] bg-[#FDF5E7] p-3 text-[11px] text-[#B87718] list-disc pl-6 space-y-0.5">
          {reasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}

      <div className="space-y-3 pt-2 border-t border-[#E4E8ED]">
        <div className="flex items-center justify-between text-xs">
          <span className="text-[#697586]">Original AI Score (preserved):</span>
          <span className="font-mono-tech font-bold text-[#17212B]">
            {fmt(ev.aiAwardedMarks)} / {fmt(ev.maximumMarks)}
          </span>
        </div>

        <div>
          <label htmlFor={`marks-${ev.id}`} className="block text-xs font-semibold text-[#17212B] mb-1">
            Examiner Marks ({fmt(minMarks)} – {fmt(max)})
          </label>
          <input
            id={`marks-${ev.id}`}
            type="number"
            step="0.25"
            min={minMarks}
            max={max}
            value={marks}
            aria-invalid={invalid}
            onChange={(e) => setMarks(e.target.value)}
            className={`w-full rounded-lg border px-3 py-2 text-sm font-mono-tech ${invalid ? "border-[#D94B4B]" : "border-[#E4E8ED]"}`}
          />
          {invalid && <p className="mt-1 text-[11px] text-[#D94B4B]">Enter a number between {fmt(minMarks)} and {fmt(max)}.</p>}
        </div>

        <div>
          <label htmlFor={`comment-${ev.id}`} className="block text-xs font-semibold text-[#17212B] mb-1">
            Examiner Comment
          </label>
          <textarea
            id={`comment-${ev.id}`}
            rows={2}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Optional note for audit trail..."
            className="w-full rounded-lg border border-[#E4E8ED] px-3 py-2 text-xs"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => submit(false)}
            disabled={saving || invalid}
            className="rounded-lg border border-[#E4E8ED] bg-[#F7F8FA] hover:border-[#1E293B] py-2 text-xs font-semibold text-[#17212B] cursor-pointer disabled:opacity-50"
          >
            Save Adjustment
          </button>
          <button
            onClick={() => submit(true)}
            disabled={saving || invalid}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#21865B] hover:bg-[#196B48] py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Approve Result
          </button>
        </div>
      </div>

      {ev.auditLogs.length > 0 && (
        <div className="border-t border-[#E4E8ED] pt-3 space-y-1.5">
          <div className="text-[11px] font-mono-tech uppercase text-[#697586]">Audit Log</div>
          {ev.auditLogs.map((log) => (
            <div key={log.id} className="text-[11px] text-[#697586]">
              <span className="font-semibold text-[#17212B]">{log.action}</span> · {log.examiner.name} ·{" "}
              {new Date(log.createdAt).toLocaleString()}
              {log.previousMarks !== null || log.newMarks !== null ? (
                <>
                  : {log.previousMarks ?? "—"} → {log.newMarks ?? "—"}
                </>
              ) : null}
              {log.reason ? ` (${log.reason})` : ""}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
