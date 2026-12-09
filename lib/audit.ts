import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { AppSession } from "@/lib/auth/session";

type Json = Prisma.InputJsonValue;
type Client = Pick<typeof db, "auditLog">;

export interface AuditEntry {
  action: string; // e.g. "employee.create", "period.close"
  entity: string; // e.g. "Employee"
  entityId?: string | null;
  summary?: string;
  before?: unknown;
  after?: unknown;
}

/** Converts Prisma values (Decimal, Date, bigint...) to plain JSON. */
function toJson(value: unknown): Json | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (_k, v) => (typeof v === "bigint" ? v.toString() : v)),
  ) as Json;
}

/**
 * Appends an entry to the audit log. The table is append-only at the database
 * level (triggers), so entries can never be altered afterwards.
 * Pass a transaction client so the audit entry commits with the change.
 */
export async function audit(
  session: Pick<AppSession, "organizationId" | "userId" | "displayName">,
  entry: AuditEntry,
  client: Client = db,
): Promise<void> {
  await client.auditLog.create({
    data: {
      organizationId: session.organizationId,
      actorId: session.userId,
      actorName: session.displayName,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId ?? null,
      summary: entry.summary,
      before: toJson(entry.before),
      after: toJson(entry.after),
    },
  });
}
