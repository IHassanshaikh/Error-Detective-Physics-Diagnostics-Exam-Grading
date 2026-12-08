import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { bootstrapSqliteDatabase } from "../bootstrapDb";
import { resolveSessionInDatabase, verifyPassword } from "../auth";

// Real SQLite file I/O + argon2 hashing: allow more than the 5 s default on a busy machine.
describe("bootstrapSqliteDatabase", { timeout: 30_000 }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ed-bootstrap-test-"));
  const dbPath = path.join(tmpDir, "test.db");
  const base = new PrismaClient({ datasources: { db: { url: `file:${dbPath}` } } });

  afterAll(async () => {
    await base.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("creates schema and seeds deterministic demo users idempotently", async () => {
    await bootstrapSqliteDatabase(base);
    await bootstrapSqliteDatabase(base); // idempotent second call

    const users = await base.user.findMany({
      include: { studentProfile: true, examinerProfile: true },
      orderBy: { email: "asc" },
    });
    expect(users).toHaveLength(2);

    const student = users.find((u) => u.email === "student@errordetective.edu");
    const examiner = users.find((u) => u.email === "examiner@errordetective.edu");
    expect(student?.id).toBe("demo-student-user");
    expect(student?.studentProfile?.id).toBe("demo-student-profile");
    expect(examiner?.id).toBe("demo-examiner-user");
    expect(examiner?.examinerProfile?.id).toBe("demo-examiner-profile");

    expect(await verifyPassword(student!.passwordHash, "Student@123")).toBe(true);
    expect(await verifyPassword(examiner!.passwordHash, "Examiner@123")).toBe(true);

    expect(await base.checkingModeConfig.count()).toBe(3);
    expect(await base.practiceQuestion.count()).toBe(3);
    expect(await base.examQuestion.count()).toBe(4);
  });

  it("reconciles stale demo profile IDs and missing registered users for foreign keys", async () => {
    // 1. Old cookie from another serverless instance with a random stale cuid
    const resolvedDemo = await resolveSessionInDatabase(
      {
        userId: "stale-random-user-id",
        email: "examiner@errordetective.edu",
        name: "Dr. Elena Vance",
        role: "EXAMINER",
        examinerProfileId: "stale-random-profile-id",
      },
      base
    );
    expect(resolvedDemo.userId).toBe("demo-examiner-user");
    expect(resolvedDemo.examinerProfileId).toBe("demo-examiner-profile");

    // 2. Registered examiner from another instance whose user row isn't in this /tmp DB
    const resolvedNew = await resolveSessionInDatabase(
      {
        userId: "new-inst-user-1",
        email: "prof.new@university.edu",
        name: "Prof. New",
        role: "EXAMINER",
        examinerProfileId: "new-inst-prof-1",
      },
      base
    );
    expect(resolvedNew.examinerProfileId).toBe("new-inst-prof-1");

    const createdExam = await base.exam.create({
      data: {
        examinerId: resolvedNew.examinerProfileId!,
        title: "Quick Check FK Test",
        totalMarks: 10,
      },
    });
    expect(createdExam.examinerId).toBe("new-inst-prof-1");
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
    expect(count).toBe(3);
    expect(bootCount).toBe(1);
  });
});
