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
function libsqlConfig(): { url: string; authToken?: string } | null {
  const url = (process.env.TURSO_DATABASE_URL ?? process.env.LIBSQL_DATABASE_URL ?? "").trim();
  if (!url) return null;
  const authToken = (process.env.TURSO_AUTH_TOKEN ?? process.env.LIBSQL_AUTH_TOKEN ?? "").trim();
  return { url, ...(authToken ? { authToken } : {}) };
}

export function isPersistentHostedDb(): boolean {
  return libsqlConfig() !== null;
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
    return withBootstrap(new PrismaClient({ adapter: new PrismaLibSQL(hosted), log }));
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
