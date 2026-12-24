import "server-only";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Bump when `prisma generate` adds fields/models that a long-lived `next dev`
 * PrismaClient singleton would otherwise keep serving from an old data model.
 * Also bump after connection-pool behaviour changes so `next dev` drops the old Pool.
 */
const PRISMA_SCHEMA_VERSION = 26;

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaPool?: Pool;
  prismaSchemaVersion?: number;
};

/**
 * `pg` currently treats sslmode=prefer|require|verify-ca as `verify-full` and warns that this
 * will change in the next major version. Spelling the current behaviour out keeps it identical
 * and silences the warning. URLs that opt into libpq semantics are left untouched.
 */
export function normalizeSslMode(url: string): string {
  if (url.includes("uselibpqcompat=")) return url;
  return url.replace(/([?&]sslmode=)(prefer|require|verify-ca)(?=&|$)/, "$1verify-full");
}

function poolClosed(pool: Pool | undefined): boolean {
  return Boolean(pool && (pool.ending || pool.ended));
}

function resetClient() {
  const client = globalForPrisma.prisma;
  const pool = globalForPrisma.prismaPool;
  globalForPrisma.prisma = undefined;
  globalForPrisma.prismaPool = undefined;
  if (poolClosed(pool)) {
    void client?.$disconnect().catch(() => undefined);
    return;
  }
  drainPool(client, pool);
}

/**
 * Close a replaced pool only after in-flight queries release their clients.
 * Ending it while a bulletin or the payroll rollout still holds a connection
 * makes every later query fail with "Cannot use a pool after calling end".
 */
function drainPool(client: PrismaClient | undefined, pool: Pool | undefined) {
  if (!client && !pool) return;
  const attempt = () => {
    const busy = Boolean(
      pool && !poolClosed(pool) && (pool.waitingCount > 0 || pool.totalCount > pool.idleCount),
    );
    if (busy) {
      setTimeout(attempt, 250);
      return;
    }
    void client?.$disconnect().catch(() => undefined);
    if (pool && !poolClosed(pool)) void pool.end().catch(() => undefined);
  };
  setTimeout(attempt, 250);
}

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL n'est pas défini.");

  // Neon pooler drops idle clients; recycle quickly. The layout, the page and
  // the background payroll rollout run together, so a handful of slots is too few.
  const pool = new Pool({
    connectionString: normalizeSslMode(connectionString),
    max: 10,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 40_000,
    keepAlive: true,
    allowExitOnIdle: true,
  });

  pool.on("error", () => {
    // Neon closes idle sockets. pg drops that client; ending the whole pool
    // would abort queries that are still using the other connections.
  });

  return pool;
}

function createClient(): PrismaClient {
  const pool = createPool();
  globalForPrisma.prismaPool = pool;
  return new PrismaClient({ adapter: new PrismaPg(pool) });
}

function modelFieldNames(client: PrismaClient, model: string): Set<string> | null {
  const models = (
    client as unknown as {
      _runtimeDataModel?: { models?: Record<string, { fields?: Array<{ name: string }> }> };
    }
  )._runtimeDataModel?.models;
  const fields = models?.[model]?.fields;
  return Array.isArray(fields) ? new Set(fields.map((f) => f.name)) : null;
}

/** Models / fields that must exist on the live client (stale after `prisma generate` in `next dev`). */
function isStaleClient(client: PrismaClient): boolean {
  const c = client as unknown as Record<string, unknown>;
  if (typeof c.user === "undefined" || typeof c.invitation === "undefined") return true;
  const orgFields = modelFieldNames(client, "Organization");
  if (orgFields != null && !orgFields.has("logoBytes")) return true;
  const establishmentFields = modelFieldNames(client, "Establishment");
  if (establishmentFields != null && !establishmentFields.has("code")) return true;
  const payrollItemFields = modelFieldNames(client, "PayrollItem");
  if (payrollItemFields != null && !payrollItemFields.has("defaultFormula")) return true;
  const payslipLineFields = modelFieldNames(client, "PayslipLine");
  if (payslipLineFields != null && !payslipLineFields.has("formula")) return true;
  if (payslipLineFields != null && !payslipLineFields.has("manual")) return true;
  if (payslipLineFields != null && !payslipLineFields.has("rubrique")) return true;
  if (payslipLineFields != null && !payslipLineFields.has("quantity")) return true;
  return typeof c.payrollPeriodExclusion === "undefined";
}

function getClient(): PrismaClient {
  const liveVersion = globalForPrisma.prismaSchemaVersion ?? 0;
  // `next dev` can keep older compiled copies of this module alive. An older
  // copy must not replace a newer pool: the two copies would reset each other
  // and end the pool while the bulletin and the payroll rollout are querying.
  if (globalForPrisma.prisma && liveVersion > PRISMA_SCHEMA_VERSION) {
    return globalForPrisma.prisma;
  }
  if (liveVersion < PRISMA_SCHEMA_VERSION) {
    resetClient();
    globalForPrisma.prismaSchemaVersion = PRISMA_SCHEMA_VERSION;
  }
  if (poolClosed(globalForPrisma.prismaPool)) {
    globalForPrisma.prisma = undefined;
    globalForPrisma.prismaPool = undefined;
  }
  const cached = globalForPrisma.prisma;
  if (cached && isStaleClient(cached)) resetClient();
  const client = globalForPrisma.prisma ?? createClient();
  if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = client;
  return client;
}

function dbErrorMessage(error: unknown): string {
  if (!error || typeof error !== "object") return "";
  const e = error as { message?: string; cause?: unknown };
  const cause =
    e.cause && typeof e.cause === "object" && "message" in e.cause
      ? String((e.cause as { message?: string }).message ?? "")
      : "";
  return `${e.message ?? ""} ${cause}`;
}

/** Neon idle disconnects and scale-to-zero often surface as these errors. */
export function isDbConnectionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string; cause?: unknown };
  if (e.code === "P1017" || e.code === "P1001" || e.code === "P2024" || e.code === "P2028") return true;
  return /ConnectionClosed|Server has closed the connection|Connection terminated|connection timeout|timeout exceeded when trying to connect|Unable to start a transaction|Cannot use a pool after calling end|ECONNRESET|ETIMEDOUT|Can't reach database/i.test(
    dbErrorMessage(error),
  );
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Drop idle sockets after Neon becomes unreachable, so the next try opens a fresh pool. */
function recycleIdlePool(): void {
  const pool = globalForPrisma.prismaPool;
  if (!pool || poolClosed(pool)) {
    resetClient();
    return;
  }
  const busy = pool.waitingCount > 0 || pool.totalCount > pool.idleCount;
  if (!busy) resetClient();
}

/**
 * Retry a callback after a dropped connection. Neon wake-up can take several
 * seconds, so connection errors wait longer than a single short pause.
 * Do not close a busy pool: the bulletin request and the background payroll
 * rollout share it. Do not wrap Prisma model methods:
 * `$transaction([...])` needs lazy PrismaPromise values from the real delegates.
 */
export async function withDbRetry<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [500, 1_000, 2_000, 4_000];
  let lastError: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isDbConnectionError(error) || attempt === delays.length) throw error;
      recycleIdlePool();
      await wait(delays[attempt] ?? 4_000);
    }
  }
  throw lastError;
}

/**
 * Always resolve through a live client so `next dev` drops stale Prisma singletons.
 * Model delegates are returned as-is so PrismaPromise stays lazy for `$transaction([...])`.
 * (Wrapping them in `async` functions was executing queries immediately and breaking
 * onboarding: orgs were created, bootstrap partially ran, membership never committed.)
 */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, _receiver) {
    const client = getClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(client) : value;
  },
});

export type Db = PrismaClient;

/**
 * Neon round-trips can exceed Prisma's 5s interactive-transaction default,
 * especially when a bulletin save updates every line.
 */
export const INTERACTIVE_TX = { maxWait: 10_000, timeout: 30_000 } as const;
