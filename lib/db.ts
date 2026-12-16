import "server-only";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Bump when `prisma generate` adds fields/models that a long-lived `next dev`
 * PrismaClient singleton would otherwise keep serving from an old data model.
 * Also bump after connection-pool behaviour changes so `next dev` drops the old Pool.
 */
const PRISMA_SCHEMA_VERSION = 8;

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

function isConnectionClosedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string; name?: string };
  if (e.code === "P1017") return true;
  const msg = e.message ?? "";
  return /ConnectionClosed|Server has closed the connection|Connection terminated/i.test(msg);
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

  // Neon pooler drops idle clients; keep the Pool small and recycle quickly.
  const pool = new Pool({
    connectionString: normalizeSslMode(connectionString),
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 15_000,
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
  return payslipLineFields != null && !payslipLineFields.has("formula");
}

function getRawClient(): PrismaClient {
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

type AsyncFn = (...args: unknown[]) => Promise<unknown>;

function withConnectionRetry(prop: PropertyKey, fn: AsyncFn): AsyncFn {
  return async (...args: unknown[]) => {
    try {
      return await fn(...args);
    } catch (error) {
      if (!isConnectionClosedError(error)) throw error;
      resetClient();
      const fresh = getRawClient();
      const next = Reflect.get(fresh, prop, fresh);
      if (typeof next !== "function") throw error;
      return await (next as AsyncFn).apply(fresh, args);
    }
  };
}

function wrapModelDelegate(modelKey: PropertyKey, delegate: object): object {
  return new Proxy(delegate, {
    get(model, method, receiver) {
      const value = Reflect.get(model, method, receiver);
      if (typeof value !== "function") return value;
      const bound = (value as AsyncFn).bind(model);
      return async (...args: unknown[]) => {
        try {
          return await bound(...args);
        } catch (error) {
          if (!isConnectionClosedError(error)) throw error;
          resetClient();
          const fresh = getRawClient();
          const freshModel = Reflect.get(fresh, modelKey, fresh) as object;
          const freshFn = Reflect.get(freshModel, method) as AsyncFn;
          return await freshFn.apply(freshModel, args);
        }
      };
    },
  });
}

/**
 * Always resolve through a live client so `next dev` drops stale Prisma singletons
 * and recovers when Neon closes an idle pooled connection (P1017).
 */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, _receiver) {
    const client = getRawClient();
    const value = Reflect.get(client, prop, client);

    if (typeof value === "function") {
      const bound = (value as AsyncFn).bind(client);
      // $transaction / $executeRaw / etc.
      if (typeof prop === "string" && prop.startsWith("$")) {
        return withConnectionRetry(prop, bound);
      }
      return bound;
    }

    // Model delegates (membership, organization, …)
    if (value && typeof value === "object") {
      return wrapModelDelegate(prop, value as object);
    }

    return value;
  },
});

export type Db = PrismaClient;
