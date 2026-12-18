import "server-only";
import { z } from "zod";
import { Prisma, type Role } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { ensureUser } from "@/lib/auth/user";
import { bootstrapOrganization } from "@/lib/org/bootstrap";
import { cleanCompanyName, companyKey } from "@/lib/org/name";

export interface AccessRequestInput {
  userId: string;
  email: string | null;
  fullName: string;
  company: string;
  contact: string;
  role: Role;
}

export type AccessRequestOutcome =
  | { outcome: "pending"; organizationId: string; membershipId: string }
  /** No active admin yet: the gestionnaire is activated immediately (never as ADMIN). */
  | { outcome: "activated"; organizationId: string; membershipId: string; organizationCreated: boolean };

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/**
 * Onboarding for Gestionnaire de paie:
 *  - Company with an active administrator → PENDING until that admin validates.
 *  - Unknown company, or company without an active admin → create/join as ACTIVE
 *    PAYROLL_MANAGER (never ADMIN). First org setup is bootstrapped if needed.
 */
export async function requestAccess(input: AccessRequestInput): Promise<AccessRequestOutcome> {
  const current = await db.membership.findMany({
    where: { clerkUserId: input.userId },
    select: { status: true },
  });
  if (current.some((m) => m.status === "ACTIVE" || m.status === "PENDING")) {
    throw new UserError("Vous avez déjà une demande en cours ou un accès validé.");
  }

  const name = cleanCompanyName(input.company);
  const key = companyKey(name);
  const contactIsEmail = z.email().safeParse(input.contact).success;

  let org = await db.organization.findUnique({ where: { nameKey: key } });
  let founded = false;
  if (!org) {
    try {
      // Create the company in the same flow as membership below. If a later
      // step fails, the user can retry with the same company name (org already exists).
      org = await db.organization.create({
        data: {
          name,
          nameKey: key,
          ...(contactIsEmail ? { email: input.contact } : { phone: input.contact }),
        },
      });
      founded = true;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      org = await db.organization.findUnique({ where: { nameKey: key } });
      if (!org) throw error;
    }
  }

  const admins = founded
    ? 0
    : await db.membership.count({
        where: { organizationId: org.id, role: "ADMIN", status: "ACTIVE" },
      });
  // Orphan companies (created before membership committed) have no admin either —
  // treat them like a first setup so onboarding can finish.
  const waitForAdmin = admins > 0;

  // Onboarding only exposes Gestionnaire: never create an ADMIN from this path.
  const effectiveRole: Role = "PAYROLL_MANAGER";
  const data = waitForAdmin
    ? {
        status: "PENDING" as const,
        role: "EMPLOYEE" as const,
        requestedRole: effectiveRole,
        displayName: input.fullName,
        email: input.email,
        contact: input.contact,
        reviewedBy: null as string | null,
        reviewedAt: null as Date | null,
      }
    : {
        status: "ACTIVE" as const,
        role: effectiveRole,
        requestedRole: effectiveRole,
        displayName: input.fullName,
        email: input.email,
        contact: input.contact,
        reviewedBy: input.userId,
        reviewedAt: new Date(),
      };

  const orgId = org.id;
  // Avoid interactive $transaction here: Neon pooler + PrismaPg can fail it in
  // Server Actions even when the same flow works in a plain Node script.
  const user = await ensureUser({
    clerkUserId: input.userId,
    email: input.email,
    displayName: input.fullName,
  });
  const membership = await db.membership.upsert({
    where: { organizationId_clerkUserId: { organizationId: orgId, clerkUserId: input.userId } },
    update: { ...data, userId: user.id },
    create: {
      organizationId: orgId,
      userId: user.id,
      clerkUserId: input.userId,
      ...data,
    },
  });
  const membershipId = membership.id;
  if (founded) {
    await audit(
      { organizationId: orgId, userId: input.userId, displayName: input.fullName },
      {
        action: "organization.create",
        entity: "Organization",
        entityId: orgId,
        summary: `Société « ${name} » créée.`,
      },
    );
  }
  await audit(
    { organizationId: orgId, userId: input.userId, displayName: input.fullName },
    {
      action: waitForAdmin ? "membership.request" : "membership.activate",
      entity: "Membership",
      entityId: membership.id,
      summary: waitForAdmin
        ? `${input.fullName} demande l'accès à « ${name} » (rôle souhaité : ${effectiveRole}).`
        : `${input.fullName} devient gestionnaire de paie de « ${name} ».`,
      after: { role: data.role, requestedRole: effectiveRole, contact: input.contact, status: data.status },
    },
  );

  if (!waitForAdmin) {
    // Seed after membership commits so a bootstrap failure never blocks access.
    // createMany uses skipDuplicates (safe to retry from Paramètres later).
    try {
      await bootstrapOrganization(orgId, { clerkUserId: input.userId });
    } catch (error) {
      console.error("[onboarding] bootstrapOrganization failed", { organizationId: orgId, error });
      try {
        const { ensureAsciiPayrollItemCodes } = await import("@/lib/payroll/ascii-item-codes");
        await ensureAsciiPayrollItemCodes(orgId);
      } catch (asciiError) {
        console.error("[onboarding] ascii payroll item codes failed", {
          organizationId: orgId,
          error: asciiError,
        });
      }
    }
  }

  return waitForAdmin
    ? { outcome: "pending", organizationId: orgId, membershipId }
    : { outcome: "activated", organizationId: orgId, membershipId, organizationCreated: founded };
}
