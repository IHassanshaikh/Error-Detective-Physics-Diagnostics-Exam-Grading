import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { bootstrapSqliteDatabase } from "../bootstrapDb";
import { resetBootstrapStateForTests, withBootstrap } from "../prisma";

// Production regression (P2024): a transaction that was the first database call on a fresh
// instance deadlocked, because bootstrap started inside it and needed a second connection.
describe("withBootstrap + $transaction", { timeout: 30_000 }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ed-bootstrap-tx-"));
  const base = new PrismaClient({ datasources: { db: { url: `file:${path.join(tmpDir, "t.db")}` } } });

  beforeEach(() => resetBootstrapStateForTests());
  afterAll(async () => {
    await base.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("finishes bootstrap before the transaction callback starts", async () => {
    const events: string[] = [];
    const client = withBootstrap(base, async (c) => {
      events.push("bootstrap:start");
      await bootstrapSqliteDatabase(c);
      events.push("bootstrap:end");
    });

    const count = await client.$transaction(async (tx) => {
      events.push("transaction:callback");
      return tx.user.count();
    });

    expect(events).toEqual(["bootstrap:start", "bootstrap:end", "transaction:callback"]);
    expect(count).toBe(2); // the two seeded demo accounts
  });

  it("runs bootstrap once for queries and transactions together", async () => {
    let runs = 0;
    const client = withBootstrap(base, async (c) => {
      runs++;
      await bootstrapSqliteDatabase(c);
    });
    await Promise.all([client.user.count(), client.$transaction(async (tx) => tx.user.count()), client.user.findMany()]);
    expect(runs).toBe(1);
  });
});
