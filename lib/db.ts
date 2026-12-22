import "server-only";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Bump when `prisma generate` adds fields/models that a long-lived `next dev`
 * PrismaClient singleton would otherwise keep serving from an old data model.
 * Also bump after connection-pool behaviour changes so `next dev` drops the old Pool.
 */
const PRISMA_SCHEMA_VERSION = 14;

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

function resetClient() {
  const client = globalForPrisma.prisma;
  const pool = globalForPrisma.prismaPool;
  globalForPrisma.prisma = undefined;
  globalForPrisma.prismaPool = undefined;
  void client?.$disconnect().catch(() => undefined);
  void pool?.end().catch(() => undefined);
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
    connectionTimeoutMillis: 20_000,
    keepAlive: true,
    allowExitOnIdle: true,
  });

  pool.on("error", () => {
    // Idle clients closed by Neon — drop the singleton so the next request rebuilds.
    if (globalForPrisma.prismaPool === pool) resetClient();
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
  return payslipLineFields != null && !payslipLineFields.has("rubrique");
}

function getClient(): PrismaClient {
  if (globalForPrisma.prismaSchemaVersion !== PRISMA_SCHEMA_VERSION) {
    resetClient();
    globalForPrisma.prismaSchemaVersion = PRISMA_SCHEMA_VERSION;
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

/** The local pool is full: every client stayed checked out until the wait expired. */
function isPoolCheckoutTimeout(error: unknown): boolean {
  return /timeout exceeded when trying to connect/i.test(dbErrorMessage(error));
}

/** Neon idle disconnects and scale-to-zero often surface as these errors. */
export function isDbConnectionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string; cause?: unknown };
  if (e.code === "P1017" || e.code === "P1001" || e.code === "P2024") return true;
  return /ConnectionClosed|Server has closed the connection|Connection terminated|connection timeout|timeout exceeded when trying to connect|ECONNRESET|ETIMEDOUT|Can't reach database/i.test(
    dbErrorMessage(error),
  );
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retry a callback after a dropped connection. A full pool is retried without
 * closing clients that are still running. Do not wrap Prisma model methods:
 * `$transaction([...])` needs lazy PrismaPromise values from the real delegates.
 */
export async function withDbRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (!isDbConnectionError(error) || attempt === 2) throw error;
      // Ending the pool while it is merely busy drops queries that still hold a client.
      if (!isPoolCheckoutTimeout(error)) resetClient();
      await wait(300 * (attempt + 1));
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
