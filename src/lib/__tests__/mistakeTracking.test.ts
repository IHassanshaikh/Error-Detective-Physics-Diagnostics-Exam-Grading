import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { bootstrapSqliteDatabase } from "../bootstrapDb";
import { recordMistakeOpportunity, reverseMistakeOpportunity } from "../mistakeTracking";

describe("Mistake DNA bookkeeping", { timeout: 30_000 }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ed-dna-"));
  const db = new PrismaClient({ datasources: { db: { url: `file:${path.join(tmpDir, "dna.db")}` } } });
  afterAll(async () => {
    await db.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("deleting a submission removes exactly its contribution", async () => {
    await bootstrapSqliteDatabase(db);
    const student = await db.studentProfile.findFirstOrThrow();
    const base = { studentId: student.id, topic: "QA-TEST DNA" };
    const calc = (cat: string) =>
      db.mistakeProfile.findUnique({
        where: { studentId_errorCategory_topic: { studentId: student.id, errorCategory: cat, topic: base.topic } },
      });

    await db.$transaction((tx) =>
      recordMistakeOpportunity(tx, { ...base, detectedErrors: [{ error_category: "CALCULATION_ERROR", is_propagated: false }] })
    );
    await db.$transaction((tx) => recordMistakeOpportunity(tx, { ...base, detectedErrors: [] }));
    expect(await calc("CALCULATION_ERROR")).toMatchObject({ opportunities: 2, errorCount: 1 });

    // Delete the submission that had the calculation error.
    await db.$transaction((tx) =>
      reverseMistakeOpportunity(tx, { ...base, detectedErrors: [{ errorCategory: "CALCULATION_ERROR", isPropagated: false }] })
    );
    expect(await calc("CALCULATION_ERROR")).toMatchObject({ opportunities: 1, errorCount: 0 });
    expect(await calc("SIGN_ERROR")).toMatchObject({ opportunities: 1, errorCount: 0 });

    // Delete the last one: the topic disappears from the profile.
    await db.$transaction((tx) => reverseMistakeOpportunity(tx, { ...base, detectedErrors: [] }));
    expect(await db.mistakeProfile.count({ where: { studentId: student.id, topic: base.topic } })).toBe(0);
  });

  it("never drives counts below zero for records that were never counted", async () => {
    const student = await db.studentProfile.findFirstOrThrow();
    await db.$transaction((tx) =>
      reverseMistakeOpportunity(tx, { studentId: student.id, topic: "QA-TEST never recorded", detectedErrors: [] })
    );
    expect(await db.mistakeProfile.count({ where: { topic: "QA-TEST never recorded" } })).toBe(0);
  });
});
