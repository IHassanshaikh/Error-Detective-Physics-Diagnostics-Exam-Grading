import { PrismaClient } from "@prisma/client";
import { bootstrapSqliteDatabase } from "./bootstrapDb";

const VERCEL_TMP_DB_URL = "file:/tmp/error-detective.db";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  readyPromise: Promise<void> | undefined;
};

export function isVercelTemporaryDb(): boolean {
  if (process.env.VERCEL !== "1") return false;
  const raw = (process.env.DATABASE_URL ?? "").trim();
  return !raw || raw.startsWith("file:");
}

function createPrismaClient(): PrismaClient {
  const useTempDb = isVercelTemporaryDb();
  const baseClient = new PrismaClient({
    ...(useTempDb ? { datasources: { db: { url: VERCEL_TMP_DB_URL } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

  if (!useTempDb) {
    return baseClient;
  }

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

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
