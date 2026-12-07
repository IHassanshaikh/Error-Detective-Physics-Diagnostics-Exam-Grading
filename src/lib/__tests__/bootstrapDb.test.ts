import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { bootstrapSqliteDatabase } from "../bootstrapDb";
import { verifyPassword } from "../auth";

describe("bootstrapSqliteDatabase", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ed-bootstrap-test-"));
  const dbPath = path.join(tmpDir, "test.db");
  const base = new PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } });

  afterAll(async () => {
    await base.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("creates schema and seeds demo users idempotently on an empty SQLite file", async () => {
    await bootstrapSqliteDatabase(base);
    await bootstrapSqliteDatabase(base); // idempotent second call

    const users = await base.user.findMany({ orderBy: { email: "asc" } });
    expect(users).toHaveLength(2);

    const student = users.find((u) => u.email === "student@errordetective.edu");
    const examiner = users.find((u) => u.email === "examiner@errordetective.edu");
    expect(student).toBeDefined();
    expect(examiner).toBeDefined();

    expect(await verifyPassword(student!.passwordHash, "Student@123")).toBe(true);
    expect(await verifyPassword(examiner!.passwordHash, "Examiner@123")).toBe(true);

    expect(await base.checkingModeConfig.count()).toBe(3);
    expect(await base.practiceQuestion.count()).toBe(3);
    expect(await base.examQuestion.count()).toBe(4);
  });

  it("supports $extends query hook and $transaction together", async () => {
    let bootCount = 0;
    let bootPromise: Promise<void> | undefined;
    const extended = base.$extends({
      query: {
        $allModels: {
          async $allOperations({ args, query }) {
            if (!bootPromise) {
              bootCount++;
              bootPromise = bootstrapSqliteDatabase(base);
            }
            await bootPromise;
            return query(args);
          },
        },
      },
    }) as unknown as PrismaClient;

    const count = await extended.$transaction(async (tx) => tx.user.count());
    expect(count).toBe(2);
    expect(bootCount).toBe(1);
  });
});
