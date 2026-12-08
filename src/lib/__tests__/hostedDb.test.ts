import { afterEach, describe, expect, it } from "vitest";
import { hostedDbSource, isPersistentHostedDb } from "../prisma";

const KEYS = ["TURSO_DATABASE_URL", "examchecker_TURSO_DATABASE_URL", "DATABASE_URL"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("hosted database detection", () => {
  it("finds a Turso URL added with an integration prefix", () => {
    delete process.env.TURSO_DATABASE_URL;
    process.env.examchecker_TURSO_DATABASE_URL = "libsql://db-example.turso.io";
    expect(isPersistentHostedDb()).toBe(true);
    expect(hostedDbSource()).toBe("examchecker_TURSO_DATABASE_URL");
  });

  it("accepts a libsql:// DATABASE_URL but not a local file one", () => {
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.examchecker_TURSO_DATABASE_URL;
    process.env.DATABASE_URL = "file:../data/x.db";
    expect(isPersistentHostedDb()).toBe(false);
    process.env.DATABASE_URL = "libsql://db-example.turso.io";
    expect(hostedDbSource()).toBe("DATABASE_URL");
  });
});
