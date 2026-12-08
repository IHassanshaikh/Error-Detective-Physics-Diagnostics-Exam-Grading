import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";
import { bootstrapSqliteDatabase } from "./bootstrapDb";

const VERCEL_TMP_DB_URL = "file:/tmp/error-detective.db";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  readyPromise: Promise<void> | undefined;
};

/**
 * Persistent hosted SQLite (Turso / libSQL). Set by the Vercel Turso integration
 * as TURSO_DATABASE_URL + TURSO_AUTH_TOKEN. Keeps the same SQLite schema as local dev.
 */
const LIBSQL_URL_RE = /^(libsql|wss?|https?):\/\//i;

/** First non-empty env var whose name ends with one of the suffixes (integrations may add a prefix). */
function findEnv(suffixes: string[], accept: (v: string) => boolean = () => true): { key: string; value: string } | null {
  for (const suffix of suffixes) {
    const exact = process.env[suffix]?.trim();
    if (exact && accept(exact)) return { key: suffix, value: exact };
  }
  for (const [key, raw] of Object.entries(process.env)) {
    const value = raw?.trim();
    if (value && suffixes.some((s) => key.endsWith(`_${s}`)) && accept(value)) return { key, value };
  }
  return null;
}

function libsqlConfig(): { url: string; authToken?: string; source: string } | null {
  const isRemote = (v: string) => LIBSQL_URL_RE.test(v);
  const found =
    findEnv(["TURSO_DATABASE_URL", "LIBSQL_DATABASE_URL", "TURSO_URL", "LIBSQL_URL"], (v) => isRemote(v) || v.startsWith("file:")) ??
    // Some setups put the libsql:// address straight into DATABASE_URL.
    findEnv(["DATABASE_URL"], isRemote);
  if (!found) return null;
  const token = findEnv(["TURSO_AUTH_TOKEN", "LIBSQL_AUTH_TOKEN", "TURSO_TOKEN", "DATABASE_AUTH_TOKEN"]);
  return { url: found.value, source: found.key, ...(token ? { authToken: token.value } : {}) };
}

export function isPersistentHostedDb(): boolean {
  return libsqlConfig() !== null;
}

/** Name (never the value) of the env var the hosted database URL was read from. */
export function hostedDbSource(): string | null {
  return libsqlConfig()?.source ?? null;
}

export function isVercelTemporaryDb(): boolean {
  if (process.env.VERCEL !== "1") return false;
  if (isPersistentHostedDb()) return false;
  const raw = (process.env.DATABASE_URL ?? "").trim();
  return !raw || raw.startsWith("file:");
}

function withBootstrap(baseClient: PrismaClient): PrismaClient {
  const ensureReady = () => {
    if (!globalForPrisma.readyPromise) {
      globalForPrisma.readyPromise = bootstrapSqliteDatabase(baseClient).catch((err) => {
        globalForPrisma.readyPromise = undefined;
        throw err;
      });
    }
    return globalForPrisma.readyPromise;
  };

  return baseClient.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          await ensureReady();
          return query(args);
        },
      },
    },
  }) as unknown as PrismaClient;
}

function createPrismaClient(): PrismaClient {
  const log: ("error" | "warn")[] = process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"];
  const hosted = libsqlConfig();
  if (hosted) {
    // Tables are created (IF NOT EXISTS) and demo data seeded only when the database is empty.
    return withBootstrap(
      new PrismaClient({ adapter: new PrismaLibSQL({ url: hosted.url, authToken: hosted.authToken }), log })
    );
  }

  const useTempDb = isVercelTemporaryDb();
  const baseClient = new PrismaClient({
    ...(useTempDb ? { datasources: { db: { url: VERCEL_TMP_DB_URL } } } : {}),
    log,
  });
  return useTempDb ? withBootstrap(baseClient) : baseClient;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
