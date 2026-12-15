import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Bump when `prisma generate` adds fields/models that a long-lived `next dev`
 * PrismaClient singleton would otherwise keep serving from an old data model.
 */
const PRISMA_SCHEMA_VERSION = 7;

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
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

function createClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL n'est pas défini.");
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: normalizeSslMode(connectionString) }) });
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
  // Drop clients built before Establishment.code existed.
  if (establishmentFields != null && !establishmentFields.has("code")) return true;
  const payrollItemFields = modelFieldNames(client, "PayrollItem");
  // Drop clients built before PayrollItem.defaultFormula existed.
  if (payrollItemFields != null && !payrollItemFields.has("defaultFormula")) return true;
  const payslipLineFields = modelFieldNames(client, "PayslipLine");
  return payslipLineFields != null && !payslipLineFields.has("formula");
}

function getClient(): PrismaClient {
  if (globalForPrisma.prismaSchemaVersion !== PRISMA_SCHEMA_VERSION) {
    void globalForPrisma.prisma?.$disconnect().catch(() => undefined);
    globalForPrisma.prisma = undefined;
    globalForPrisma.prismaSchemaVersion = PRISMA_SCHEMA_VERSION;
  }
  const cached = globalForPrisma.prisma;
  if (cached && isStaleClient(cached)) {
    void cached.$disconnect().catch(() => undefined);
    globalForPrisma.prisma = undefined;
  }
  const client = globalForPrisma.prisma ?? createClient();
  if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = client;
  return client;
}

/**
 * Always resolve through `getClient()` so a long-lived `next dev` process drops a stale
 * singleton after new Prisma models are generated (instead of freezing the first client).
 */
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop, _receiver) {
    const client = getClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(client) : value;
  },
});

export type Db = PrismaClient;
