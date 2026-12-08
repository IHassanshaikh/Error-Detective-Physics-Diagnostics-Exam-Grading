/**
 * Rubric construction helpers. Subject-agnostic (physics, maths, statistics) and multi-part aware.
 */
export interface RubricSpec {
  criterionName: string;
  maximumMarks: number;
  expectedEvidence: string;
  description: string;
}

const QUARTER = (n: number) => Math.round(n * 4) / 4;

/** Detect sub-part labels like (a), (b), (c) in free text. */
export function detectParts(text: string): string[] {
  if (!text) return [];
  const labels: string[] = [];
  for (const m of text.matchAll(/(?:^|[\s,;:.])\(([a-h])\)/gi)) {
    const l = m[1].toLowerCase();
    if (!labels.includes(l)) labels.push(l);
  }
  // A single stray "(a)" is not a multi-part question
  return labels.length >= 2 && labels[0] === "a" ? labels : [];
}

/** Does the reference answer carry a physical unit (so a Units criterion is meaningful)? */
export function answerHasUnit(expectedAnswer: string): boolean {
  if (!expectedAnswer) return false;
  return /\d\s*(?:[a-zA-Zµμ°Ω]+(?:\s*[/*^]\s*[a-zA-Z0-9\-]+)*)\s*$/.test(expectedAnswer.trim()) &&
    !/\d\s*%$/.test(expectedAnswer.trim());
}

/** Distribute `total` marks over weights in quarter-mark steps, always summing strictly to `total`. */
export function distributeMarks(total: number, weights: number[]): number[] {
  if (weights.length === 0) return [];
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const minFloor = total >= weights.length * 0.25 ? 0.25 : 0;
  const out = weights.map((w) => Math.max(minFloor, QUARTER((total * w) / sum)));
  // Correct rounding drift one quarter-mark at a time, always on the largest criterion that can move.
  let guard = 1000;
  while (guard-- > 0) {
    const drift = QUARTER(total - out.reduce((a, b) => a + b, 0));
    if (Math.abs(drift) < 1e-9) break;
    const step = drift > 0 ? 0.25 : -0.25;
    let idx = -1;
    for (let i = 0; i < out.length; i++) {
      if (step < 0 && out[i] - 0.25 < minFloor) continue;
      if (idx === -1 || out[i] > out[idx]) idx = i;
    }
    if (idx === -1) break;
    out[idx] = Math.max(0, QUARTER(out[idx] + step));
  }
  // Absorb sub-quarter remainder if `total` is not a multiple of 0.25 (e.g. 0.1).
  const residual = Number((total - out.reduce((a, b) => a + b, 0)).toFixed(4));
  if (Math.abs(residual) > 1e-9) {
    const maxIdx = weights.reduce((best, w, i) => (w > weights[best] ? i : best), 0);
    out[maxIdx] = Math.max(0, Number((out[maxIdx] + residual).toFixed(4)));
  }
  return out;
}

/**
 * Build the default marking scheme for a question.
 *  - multi-part questions get one criterion per part (so (a)-(d) are judged independently),
 *    plus a small "Method & Reasoning" criterion;
 *  - single-part questions get Method, Substitution/Working, Final Answer (+ Units only when the
 *    reference answer has a unit).
 * Marks always sum exactly to `maximumMarks`.
 */
export function buildDefaultRubric(params: {
  questionText: string;
  expectedFormula?: string;
  expectedAnswer?: string;
  maximumMarks: number;
}): RubricSpec[] {
  const { questionText, expectedFormula = "", expectedAnswer = "", maximumMarks } = params;
  const parts = detectParts(expectedAnswer).length >= 2 ? detectParts(expectedAnswer) : detectParts(questionText);

  if (parts.length >= 2) {
    const weights = [...parts.map(() => 4), 1];
    const marks = distributeMarks(maximumMarks, weights);
    return [
      ...parts.map((p, i) => ({
        criterionName: `Part (${p})`,
        description: `Correct method and result for part (${p})`,
        maximumMarks: marks[i],
        expectedEvidence: `Valid working and a result equivalent to the reference for part (${p})`,
      })),
      {
        criterionName: "Method & Reasoning",
        description: "Clear, valid reasoning connecting the parts",
        maximumMarks: marks[marks.length - 1],
        expectedEvidence: "Logical, correctly justified steps",
      },
    ];
  }

  const hasUnit = answerHasUnit(expectedAnswer);
  const names = hasUnit
    ? ["Method", "Substitution & Working", "Final Answer", "Units"]
    : ["Method", "Substitution & Working", "Final Answer"];
  const weights = hasUnit ? [3, 3, 3, 1] : [3, 3, 4];
  const marks = distributeMarks(maximumMarks, weights);
  const evidence = [
    expectedFormula || "Valid formula, theorem or method for the problem",
    "Correct values/definitions used in the working",
    expectedAnswer || "Correct final result",
    "Correct units",
  ];
  const desc = [
    "Appropriate formula, law, theorem or method selected",
    "Accurate substitution and algebraic / arithmetic working",
    "Final result equivalent to the reference answer",
    "Appropriate units attached to the answer",
  ];
  return names.map((n, i) => ({
    criterionName: n,
    description: desc[i],
    maximumMarks: marks[i],
    expectedEvidence: evidence[i],
  }));
}

/** Scale an existing rubric so its marks sum exactly to the question's maximum marks. */
export function normalizeRubricToMax(rubrics: RubricSpec[], maximumMarks: number): RubricSpec[] {
  if (rubrics.length === 0 || !(maximumMarks > 0)) return rubrics;
  const sum = rubrics.reduce((a, r) => a + r.maximumMarks, 0);
  if (Math.abs(sum - maximumMarks) < 1e-9) return rubrics;
  const marks = distributeMarks(maximumMarks, rubrics.map((r) => r.maximumMarks));
  return rubrics.map((r, i) => ({ ...r, maximumMarks: marks[i] }));
}

/** Part labels the student wrote in their working: "(a)", "a)", "Part a", "Part (b)". */
export function answeredPartLabels(workText: string): Set<string> {
  const labels = new Set<string>();
  if (!workText) return labels;
  // "(a)" anywhere after a separator; a bare "a)" only at the start of a line (so "P(A ∩ B)" is not "b)").
  for (const m of workText.matchAll(/(?:^|[\s,;:.])\(([a-h])\)/gim)) labels.add(m[1].toLowerCase());
  for (const m of workText.matchAll(/^[ \t]*([a-h])\)/gm)) labels.add(m[1]);
  for (const m of workText.matchAll(/\bpart\s*\(?([a-h])\b/gi)) labels.add(m[1].toLowerCase());
  return labels;
}

type CriteriaAssessment = {
  criterionName: string;
  evidenceStatus: "MET" | "PARTIAL" | "MISSED";
  isPropagatedOnly?: boolean;
  explanation: string;
};

/**
 * A "Part (x)" criterion cannot be met when the student labelled their parts and never
 * wrote part (x). Only applies when at least one part label appears in the working, so
 * unlabelled answers are left to the AI's judgement.
 */
export function missUnansweredParts<T extends { criteria_assessment: CriteriaAssessment[]; notes?: string[] }>(
  analysis: T,
  workText: string
): T {
  const answered = answeredPartLabels(workText);
  if (answered.size === 0) return analysis;
  const missed: string[] = [];
  const criteria = analysis.criteria_assessment.map((c) => {
    const label = /^part \(([a-h])\)$/i.exec(c.criterionName.trim())?.[1]?.toLowerCase();
    if (!label || answered.has(label) || c.evidenceStatus === "MISSED") return c;
    missed.push(`(${label})`);
    return {
      ...c,
      evidenceStatus: "MISSED" as const,
      explanation: `No answer for part (${label}) was found in the working.`,
    };
  });
  if (missed.length === 0) return analysis;
  return {
    ...analysis,
    criteria_assessment: criteria,
    notes: [...(analysis.notes ?? []), `Part ${missed.join(", ")} not found in the working; no marks given.`],
  };
}
