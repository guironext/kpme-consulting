import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db, INTERACTIVE_TX } from "@/lib/db";

/**
 * Allow this transaction to update a closed bulletin.
 * The flag stays on that transaction only, so other requests keep the closed-period lock.
 */
export async function allowClosedPayslipWrite(
  tx: Prisma.TransactionClient,
  closed: boolean,
): Promise<void> {
  if (!closed) return;
  await tx.$executeRaw`SELECT set_config('nova.allow_closed_payslip_write', 'on', true)`;
}

/** Write a bulletin that may belong to a closed period. */
export async function withClosedPayslipWriteTx<T>(
  closed: boolean,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await allowClosedPayslipWrite(tx, closed);
    return fn(tx);
  }, INTERACTIVE_TX);
}
