import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql";
import { bootstrapSqliteDatabase, seedIfEmpty } from "./bootstrapDb";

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

/**
 * Supabase / Postgres (Vercel Supabase integration). The client is generated for
 * Postgres at build time by scripts/prisma-setup.mjs when POSTGRES_PRISMA_URL exists.
 * All tables live in their own schema so other tables in the database are untouched.
 * Keep the schema name in sync with scripts/prisma-setup.mjs.
 */
function postgresUrl(): string | null {
  const pooled = process.env.POSTGRES_PRISMA_URL?.trim();
  if (!pooled) return null;
  const u = new URL(pooled);
  u.searchParams.set("schema", (process.env.POSTGRES_SCHEMA || "error_detective").replace(/[^a-z0-9_]/gi, ""));
  // One connection per serverless instance through the Supabase pooler.
  if (!u.searchParams.has("connection_limit")) u.searchParams.set("connection_limit", "1");
  return u.toString();
}

export function isPostgresDb(): boolean {
  return postgresUrl() !== null;
}

export function isPersistentHostedDb(): boolean {
  return isPostgresDb() || libsqlConfig() !== null;
}

/** Name (never the value) of the env var the hosted database URL was read from. */
export function hostedDbSource(): string | null {
  if (isPostgresDb()) return "POSTGRES_PRISMA_URL";
  return libsqlConfig()?.source ?? null;
}

export function isVercelTemporaryDb(): boolean {
  if (process.env.VERCEL !== "1") return false;
  if (isPersistentHostedDb()) return false;
  const raw = (process.env.DATABASE_URL ?? "").trim();
  return !raw || raw.startsWith("file:");
}

export function withBootstrap(
  baseClient: PrismaClient,
  bootstrap: (client: PrismaClient) => Promise<void> = bootstrapSqliteDatabase
): PrismaClient {
  const ensureReady = () => {
    if (!globalForPrisma.readyPromise) {
      globalForPrisma.readyPromise = bootstrap(baseClient).catch((err) => {
        globalForPrisma.readyPromise = undefined;
        throw err;
      });
    }
    return globalForPrisma.readyPromise;
  };

  const extended = baseClient.$extends({
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          await ensureReady();
          return query(args);
        },
      },
    },
  }) as unknown as PrismaClient;

  // Bootstrap must finish BEFORE a transaction opens. Otherwise, when a transaction is the
  // first database call on a fresh serverless instance, its first query starts the bootstrap
  // on the base client, which needs a second connection while the transaction holds the only
  // one (connection_limit=1) -> P2024 pool timeout.
  return new Proxy(extended, {
    get(target, prop, receiver) {
      if (prop === "$transaction") {
        return async (...args: unknown[]) => {
          await ensureReady();
          return (target.$transaction as (...a: unknown[]) => Promise<unknown>).apply(target, args);
        };
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

/** Test hook: forget bootstrap state so withBootstrap starts fresh. */
export function resetBootstrapStateForTests(): void {
  globalForPrisma.readyPromise = undefined;
}

function createPrismaClient(): PrismaClient {
  const log: ("error" | "warn")[] = process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"];
  const pg = postgresUrl();
  if (pg) {
    // Tables are created by `prisma db push` during the production build; only seed here.
    return withBootstrap(new PrismaClient({ datasources: { db: { url: pg } }, log }), seedIfEmpty);
  }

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

/**
 * Options for interactive transactions. Prisma's defaults (2 s to get a connection, 5 s in
 * total) are too short when the hosted database is far from the serverless region: a
 * submission save is ~15–25 round trips, and each one can take several hundred ms.
 */
export const TX_OPTIONS = { maxWait: 15_000, timeout: 60_000 } as const;
