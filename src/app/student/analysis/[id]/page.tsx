"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AppShell } from "@/components/ui/AppShell";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { MathRenderer } from "@/components/equations/MathRenderer";
import { readApiJson } from "@/lib/safeFetchJson";
import { CheckCircle2, AlertTriangle, ZoomIn, ZoomOut, Trash2, FileText, HelpCircle } from "lucide-react";
import type { ExtractedStep } from "@/types";

interface SubmissionDetail {
  id: string;
  topic: string;
  problemStatement: string | null;
  imagePath: string;
  checkingMode: string;
  extractedStepsJson: string;
  evaluationResult: {
    aiAwardedMarks: number;
    maximumMarks: number;
    firstErrorStep: number | null;
    sympyVerified: boolean;
    autoGraded?: boolean;
    unitVerified: boolean;
    evaluationExplanation: string;
    stepsAnalysisJson: string;
    criteria: Array<{
      id: string;
      criterionName: string;
      awardedMarks: number;
      maximumMarks: number;
      status: string;
    }>;
    detectedErrors: Array<{
      id: string;
      errorCategory: string;
      stepNumber: number;
      isFirstError: boolean;
      studentWork: string;
      correctWork: string;
      explanation: string;
    }>;
  } | null;
}

function safeJson<T>(raw: string | null | undefined, fallback: T): T {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function StudentAnalysisPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [sub, setSub] = useState<SubmissionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/student/submissions/${params.id}`)
      .then((r) =>
        readApiJson<{ submission?: SubmissionDetail; error?: string }>(r, "Failed to load submission").then(
          (d) => ({ ok: r.ok, d })
        )
      )
      .then(({ ok, d }) => {
        if (!active) return;
        if (!ok || !d.submission) {
          setLoadError(d.error || "Submission not found.");
        } else {
          setSub(d.submission);
          setSelectedStep(d.submission.evaluationResult?.firstErrorStep ?? 1);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setLoadError("Network error loading diagnostic analysis.");
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  async function handleDelete() {
    if (!sub || !window.confirm("Delete this submission permanently?")) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/student/submissions/${sub.id}`, { method: "DELETE" });
      if (res.ok) {
        router.push("/student/history");
        return;
      }
      const d = await readApiJson<{ error?: string }>(res, "Delete failed");
      setLoadError(d.error || "Failed to delete submission.");
    } catch {
      setLoadError("Network error deleting submission.");
    }
    setDeleting(false);
  }

  const steps: ExtractedStep[] = sub ? safeJson<ExtractedStep[]>(sub.extractedStepsJson, []) : [];
  const stepAnalyses: Array<{
    step: number;
    status: string;
    explanation: string;
    correct_work?: string;
    error_category?: string;
  }> = sub?.evaluationResult
    ? safeJson(sub.evaluationResult.stepsAnalysisJson, [])
    : [];

  const activeStepObj = steps.find((s) => s.step === selectedStep);
  const lowerPath = (sub?.imagePath ?? "").toLowerCase();
  const isPdf = lowerPath.endsWith(".pdf");
  const isDoc = lowerPath.endsWith(".doc") || lowerPath.endsWith(".docx");

  return (
    <AppShell
      role="STUDENT"
      title={sub ? `Solution Analysis · ${sub.topic}` : "Solution Analysis"}
      subtitle={sub?.problemStatement || "Three-column diagnostic breakdown"}
      actions={
        sub && (
          <div className="flex flex-wrap items-center gap-2">
            {sub.evaluationResult && (
              <>
                <StatusBadge variant="dark">{sub.checkingMode} MODE</StatusBadge>
                <StatusBadge variant="accent">
                  {sub.evaluationResult.aiAwardedMarks} / {sub.evaluationResult.maximumMarks} Marks
                </StatusBadge>
              </>
            )}
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F4C2C2] bg-[#FCECEC] hover:bg-[#FADADA] px-3 py-1.5 text-xs font-semibold text-[#D94B4B] disabled:opacity-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {deleting ? "Deleting..." : "Delete"}
            </button>
          </div>
        )
      }
    >
      {loading ? (
        <div className="bg-white rounded-xl border border-[#E4E8ED] p-8 text-sm text-[#697586]">
          Loading diagnostic analysis...
        </div>
      ) : loadError || !sub ? (
        <div role="alert" className="bg-white rounded-xl border border-[#F4C2C2] p-8 text-sm text-[#D94B4B]">
          {loadError || "Submission not found."}
        </div>
      ) : (
        /* Three-column Analysis Screen */
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left Panel: Original Sheet + Step Bounding Box */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-[#E4E8ED] p-5 space-y-3 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#697586]">
                Original Handwritten Sheet
              </span>
              {!isPdf && !isDoc && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.8, z - 0.2))}
                    className="p-1.5 rounded border border-[#E4E8ED] hover:bg-[#F7F8FA] cursor-pointer"
                    title="Zoom out"
                    aria-label="Zoom out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(2, z + 0.2))}
                    className="p-1.5 rounded border border-[#E4E8ED] hover:bg-[#F7F8FA] cursor-pointer"
                    title="Zoom in"
                    aria-label="Zoom in"
                  >
                    <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>

            {isPdf ? (
              <div className="rounded-lg border border-[#E4E8ED] overflow-hidden bg-[#F7F8FA]">
                <iframe
                  src={`/api/files/${sub.imagePath}#view=FitH`}
                  className="w-full h-[460px]"
                  title="Uploaded solution PDF"
                />
              </div>
            ) : isDoc ? (
              <div className="rounded-lg border border-[#E4E8ED] bg-[#F7F8FA] p-6 text-center space-y-2">
                <FileText className="h-8 w-8 text-[#1E293B] mx-auto" aria-hidden="true" />
                <p className="text-xs text-[#697586]">Document uploaded ({sub.imagePath.split("/").pop()})</p>
                <a
                  href={`/api/files/${sub.imagePath}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block text-xs font-semibold text-[#1E293B] underline"
                >
                  Open Uploaded Document
                </a>
              </div>
            ) : (
              <div className="relative overflow-auto rounded-lg border border-[#E4E8ED] bg-[#F7F8FA] max-h-[520px]">
                <div
                  className="relative inline-block origin-top-left transition-transform"
                  style={{ transform: `scale(${zoom})` }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/files/${sub.imagePath}`}
                    alt="Uploaded physics solution"
                    className="w-full h-auto block"
                  />
                  {activeStepObj?.bbox && (
                    <div
                      className={`absolute border-2 rounded pointer-events-none transition-all ${
                        sub.evaluationResult?.firstErrorStep === activeStepObj.step
                          ? "border-[#D94B4B] bg-[#D94B4B]/15"
                          : "border-[#1E293B] bg-[#1E293B]/15"
                      }`}
                      style={{
                        left: `${activeStepObj.bbox.x}%`,
                        top: `${activeStepObj.bbox.y}%`,
                        width: `${activeStepObj.bbox.width}%`,
                        height: `${activeStepObj.bbox.height}%`,
                      }}
                    />
                  )}
                </div>
              </div>
            )}
            <p className="text-[11px] text-[#697586]">
              Click any step in the center panel to inspect its breakdown{!isPdf && !isDoc ? " and bounding box" : ""}.
            </p>
          </div>

          {/* Center Panel: Extracted Solution & Equations (Dark Focused Surface) */}
          <div className="lg:col-span-4 bg-[#17232D] text-[#E4E8ED] rounded-xl border border-[#22313D] p-5 space-y-4 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#8FA0B2]">
                Extracted Step-by-Step Working
              </span>
              <span className="text-[11px] font-mono-tech text-[#5ED3DF]">
                {steps.length} steps
              </span>
            </div>

            <div className="space-y-2.5">
              {steps.map((s) => {
                const sa = stepAnalyses.find((x) => x.step === s.step);
                const isFirstErr = sub.evaluationResult?.firstErrorStep === s.step;
                const isIncorrect = isFirstErr || sa?.status === "incorrect";
                const isPropagated = !isIncorrect && sa?.status === "propagated_error";
                const isUnclear = !isIncorrect && !isPropagated && sa?.status === "unclear";
                const isSelected = selectedStep === s.step;

                return (
                  <button
                    key={s.step}
                    type="button"
                    onClick={() => setSelectedStep(s.step)}
                    className={`w-full text-left rounded-lg px-4 py-3 border-l-4 transition-colors cursor-pointer ${
                      isIncorrect
                        ? "bg-[#2B1D22] border-[#D94B4B]"
                        : isPropagated
                        ? "bg-[#2A261E] border-[#D89532]"
                        : isUnclear
                        ? "bg-[#22313D] border-[#697586]"
                        : "bg-[#22313D] border-[#21865B]"
                    } ${isSelected ? "ring-1 ring-[#5ED3DF]" : ""}`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono-tech">
                      <span className="uppercase text-[#8FA0B2]">
                        Step {s.step} · {s.type}
                      </span>
                      {isFirstErr ? (
                        <span className="text-[#F4A6A6] font-semibold">FIRST ERROR</span>
                      ) : isIncorrect ? (
                        <span className="text-[#F4A6A6] font-semibold">INCORRECT</span>
                      ) : isPropagated ? (
                        <span className="text-[#F4DBAC]">PROPAGATED</span>
                      ) : isUnclear ? (
                        <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
                          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          UNCLEAR
                        </span>
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#21865B]" aria-hidden="true" />
                      )}
                    </div>
                    <div className="mt-1.5 text-sm text-white">
                      <MathRenderer latex={s.latex || s.content} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Panel: AI Analysis, Error Classification & Corrected Steps */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-[#E4E8ED] p-5 space-y-4 min-w-0">
            <div className="text-xs font-bold uppercase tracking-wider text-[#697586]">
              AI &amp; SymPy Diagnostic
            </div>

            {sub.evaluationResult && (
              <>
                <div className="flex flex-wrap gap-2">
                  <StatusBadge variant={sub.evaluationResult.sympyVerified ? "success" : "warning"}>
                    {sub.evaluationResult.sympyVerified ? "SymPy Verified" : "SymPy Flagged"}
                  </StatusBadge>
                  <StatusBadge variant={sub.evaluationResult.unitVerified ? "success" : "warning"}>
                    {sub.evaluationResult.unitVerified ? "Units OK (Pint)" : "Unit Check Flagged"}
                  </StatusBadge>
                </div>

                <div className="rounded-lg bg-[#F7F8FA] border border-[#E4E8ED] p-3.5 text-xs text-[#17212B] leading-relaxed">
                  {sub.evaluationResult.evaluationExplanation}
                </div>

                {sub.evaluationResult.autoGraded === false ? (
                  <div className="rounded-lg border border-[#F4DBAC] bg-[#FDF5E7] p-4 text-xs text-[#B87718] font-medium flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    This answer could not be checked automatically, so no errors are listed. Please try again.
                  </div>
                ) : sub.evaluationResult.detectedErrors.length === 0 ? (
                  <div className="rounded-lg border border-[#BCE3D0] bg-[#EAF6F0] p-4 text-xs text-[#21865B] font-medium flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    No calculation or reasoning errors detected in your working.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sub.evaluationResult.detectedErrors.map((err) => (
                      <div
                        key={err.id}
                        className="rounded-lg border border-[#F4C2C2] bg-[#FCECEC] p-4 space-y-2 text-xs"
                      >
                        <div className="flex items-center gap-1.5 font-bold text-[#D94B4B]">
                          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                          {err.errorCategory} · Step {err.stepNumber}
                        </div>
                        <div className="bg-white rounded border border-[#E4E8ED] p-2.5 font-mono-tech space-y-1">
                          <div className="text-[#D94B4B]">Your work: {err.studentWork}</div>
                          <div className="text-[#21865B]">Correct: {err.correctWork}</div>
                        </div>
                        <p className="text-[#17212B] leading-relaxed">{err.explanation}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="border-t border-[#E4E8ED] pt-3 space-y-2">
                  <div className="text-xs font-bold text-[#17212B]">Rubric Breakdown</div>
                  {sub.evaluationResult.criteria.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between text-xs py-1 border-b border-[#F1F4F7] last:border-0"
                    >
                      <span className="text-[#697586]">{c.criterionName}</span>
                      <span className="font-mono-tech font-semibold text-[#17212B]">
                        {c.awardedMarks} / {c.maximumMarks}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
