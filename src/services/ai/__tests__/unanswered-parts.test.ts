import { describe, expect, it } from "vitest";
import { answeredPartLabels, missUnansweredParts } from "../rubric";

const crit = (name: string, status: "MET" | "PARTIAL" | "MISSED" = "MET") => ({
  criterionName: name,
  evidenceStatus: status,
  isPropagatedOnly: false,
  explanation: "ok",
});

describe("answeredPartLabels", () => {
  it("finds common part label styles", () => {
    expect([...answeredPartLabels("(a) P(A)=1/2\n b) 1/6\nPart c: 0.3\nPart (d) none")].sort()).toEqual(["a", "b", "c", "d"]);
  });
  it("ignores function and probability notation", () => {
    expect(answeredPartLabels("P(A) = 0.5, f(b) = 2, P(A ∩ B) = 1/6").size).toBe(0);
  });
});

describe("missUnansweredParts", () => {
  // Sample answer sheet, Q1: the student answered (a) and (b) only.
  const work = "Events A = {2, 4, 6}, B = {4, 5}\n(a) P(A) = 3/6, P(B) = 2/6, independent.\n(b) P(A intersect B) = 1/6";

  it("withholds credit for parts the student never wrote", () => {
    const out = missUnansweredParts(
      { criteria_assessment: [crit("Part (a)"), crit("Part (b)"), crit("Part (c)"), crit("Part (d)"), crit("Method & Reasoning")], notes: [] as string[] },
      work
    );
    expect(out.criteria_assessment.map((c) => c.evidenceStatus)).toEqual(["MET", "MET", "MISSED", "MISSED", "MET"]);
    expect(out.notes?.[0]).toMatch(/\(c\), \(d\)/);
  });

  it("leaves unlabelled answers to the AI", () => {
    const input = { criteria_assessment: [crit("Part (a)"), crit("Part (b)")] };
    expect(missUnansweredParts(input, "P(A) = 1/2 so they are independent; 1/6")).toBe(input);
  });

  it("is a no-op when every part is present", () => {
    const input = { criteria_assessment: [crit("Part (a)"), crit("Part (b)", "PARTIAL")] };
    expect(missUnansweredParts(input, work)).toBe(input);
  });
});
