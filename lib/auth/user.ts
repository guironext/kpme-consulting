import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

type Tx = Prisma.TransactionClient;

export interface EnsureUserInput {
  clerkUserId: string;
  email?: string | null;
  displayName?: string | null;
}

/**
 * Creates or updates the app `User` for a Clerk identity.
 * Memberships always point at this row; the Role lives on Membership.
 */
export async function ensureUser(input: EnsureUserInput, tx: Tx | typeof db = db) {
  const email = input.email?.trim() || null;
  const displayName = input.displayName?.trim() || null;
  const client = "user" in tx && tx.user ? tx : db;
  if (!client.user) {
    throw new Error("Prisma Client is missing the User model. Restart `next dev` after `prisma generate`.");
  }
  return client.user.upsert({
    where: { clerkUserId: input.clerkUserId },
    create: { clerkUserId: input.clerkUserId, email, displayName },
    update: {
      ...(email ? { email } : {}),
      ...(displayName ? { displayName } : {}),
    },
  });
}
