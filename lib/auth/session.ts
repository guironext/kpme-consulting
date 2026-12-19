import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { io } from "next/cache";
import { auth, currentUser } from "@clerk/nextjs/server";
import type { MembershipStatus, Role } from "@/generated/prisma/client";
import { readActiveOrgCookie } from "@/lib/auth/active-org";
import { db, withDbRetry } from "@/lib/db";
import { ForbiddenError, UnauthenticatedError } from "@/lib/errors";
import {
  findPendingInvitationsForEmail,
  type PendingInvitationView,
} from "@/lib/invitations/service";
import { can, permissionsFor, type Permission } from "./permissions";

/**
 * Thin abstraction over Clerk: the rest of the app only sees `AppSession`.
 * Clerk provides authentication only. Access is granted once a company
 * administrator validates the `Membership` (status ACTIVE), or the user
 * accepts an invitation.
 */
export interface AppSession {
  userId: string;
  displayName: string;
  email: string | null;
  organizationId: string;
  organizationName: string;
  role: Role;
  employeeId: string | null;
  permissions: ReadonlySet<Permission>;
}

/** An access request, as shown to the requester while they wait. */
export interface AccessRequest {
  membershipId: string;
  organizationName: string;
  fullName: string;
  contact: string | null;
  requestedRole: Role;
  status: MembershipStatus;
  createdAt: Date;
  reviewedAt: Date | null;
}

export type AccessState =
  | { status: "signed-out" }
  | { status: "ok"; session: AppSession }
  /** Request submitted, waiting for the company administrator. */
  | { status: "pending"; userId: string; request: AccessRequest }
  /** Last request was refused: the user may submit a new one. */
  | { status: "rejected"; userId: string; request: AccessRequest }
  /** Signed in with at least one pending admin invitation. */
  | { status: "invited"; userId: string; email: string | null; invitations: PendingInvitationView[] }
  /** Signed in with Clerk but never filled the onboarding form. */
  | { status: "new"; userId: string; email: string | null };

const resolve = cache(async (): Promise<AccessState> => {
  // Partial Prefetching can resolve cookies during prerender; Clerk then hits
  // crypto.getRandomValues(). io() keeps that off the static shell.
  await io();
  const { userId } = await auth();
  if (!userId) return { status: "signed-out" };

  const memberships = await withDbRetry(() =>
    db.membership.findMany({
      where: { clerkUserId: userId },
      include: { organization: { select: { id: true, name: true, legalName: true, sigle: true } } },
      orderBy: { createdAt: "asc" },
    }),
  );

  const actives = memberships.filter((m) => m.status === "ACTIVE");
  const preferredOrgId = await readActiveOrgCookie();
  const active =
    (preferredOrgId ? actives.find((m) => m.organizationId === preferredOrgId) : undefined) ??
    actives[0];
  if (active) {
    const orgLabel = active.organization.legalName || active.organization.sigle || active.organization.name;
    try {
      const { ensurePayrollRollout, ensurePayrollRolloutForAllOrganizations } = await import(
        "@/lib/payroll/rollout"
      );
      for (const membership of actives) {
        await withDbRetry(() => ensurePayrollRollout(membership.organizationId));
      }
      // Companies with no signed-in account, and every existing bulletin, get the same updates.
      after(() => {
        void ensurePayrollRolloutForAllOrganizations().catch((error) => {
          console.error("[session] payroll rollout all", { error });
        });
      });
    } catch (error) {
      console.error("[session] payroll rollout", {
        organizationId: active.organization.id,
        error,
      });
    }
    return {
      status: "ok",
      session: {
        userId,
        displayName: active.displayName ?? "Utilisateur",
        email: active.email,
        organizationId: active.organization.id,
        organizationName: orgLabel,
        role: active.role,
        employeeId: active.employeeId,
        permissions: permissionsFor(active.role),
      },
    };
  }

  const toRequest = (m: (typeof memberships)[number]): AccessRequest => ({
    membershipId: m.id,
    organizationName: m.organization.name,
    fullName: m.displayName ?? "Utilisateur",
    contact: m.contact,
    requestedRole: m.requestedRole ?? m.role,
    status: m.status,
    createdAt: m.createdAt,
    reviewedAt: m.reviewedAt,
  });

  const pending = memberships.find((m) => m.status === "PENDING");
  if (pending) return { status: "pending", userId, request: toRequest(pending) };

  const rejected = memberships.filter((m) => m.status === "REJECTED").at(-1);
  if (rejected) return { status: "rejected", userId, request: toRequest(rejected) };

  const profile = await currentUser();
  const email =
    profile?.primaryEmailAddress?.emailAddress ??
    profile?.emailAddresses[0]?.emailAddress ??
    null;

  const invitations = await withDbRetry(() => findPendingInvitationsForEmail(email));
  if (invitations.length > 0) {
    return { status: "invited", userId, email, invitations };
  }

  return { status: "new", userId, email };
});

export async function getAccessState(): Promise<AccessState> {
  return resolve();
}

export async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) throw new UnauthenticatedError();
  return userId;
}

export async function getClerkProfile(): Promise<{ fullName: string; email: string | null }> {
  const user = await currentUser();
  if (!user) return { fullName: "", email: null };
  return {
    fullName: [user.firstName, user.lastName].filter(Boolean).join(" "),
    email: user.primaryEmailAddress?.emailAddress ?? user.emailAddresses[0]?.emailAddress ?? null,
  };
}

export async function requireSession(): Promise<AppSession> {
  const result = await resolve();
  if (result.status === "signed-out") redirect("/sign-in");
  if (result.status !== "ok") redirect("/onboarding");
  return result.session;
}

export async function requirePagePermission(permission: Permission): Promise<AppSession> {
  const session = await requireSession();
  if (!can(session.role, permission)) redirect("/forbidden");
  return session;
}

export async function requirePermission(permission: Permission): Promise<AppSession> {
  const result = await resolve();
  if (result.status !== "ok") throw new UnauthenticatedError();
  if (!can(result.session.role, permission)) throw new ForbiddenError();
  return result.session;
}

export async function requireAnyPermission(permissions: Permission[]): Promise<AppSession> {
  const result = await resolve();
  if (result.status !== "ok") throw new UnauthenticatedError();
  if (!permissions.some((p) => can(result.session.role, p))) throw new ForbiddenError();
  return result.session;
}

export async function getOptionalSession(): Promise<AppSession | null> {
  const result = await resolve();
  return result.status === "ok" ? result.session : null;
}

export type UserOrganization = {
  id: string;
  name: string;
  role: Role;
};

/** Active companies the signed-in user can switch into. */
export async function listUserOrganizations(): Promise<UserOrganization[]> {
  await io();
  const { userId } = await auth();
  if (!userId) return [];
  const rows = await withDbRetry(() =>
    db.membership.findMany({
      where: { clerkUserId: userId, status: "ACTIVE" },
      include: { organization: { select: { id: true, name: true, legalName: true, sigle: true } } },
      orderBy: { createdAt: "asc" },
    }),
  );
  return rows.map((m) => ({
    id: m.organization.id,
    name: m.organization.legalName || m.organization.sigle || m.organization.name,
    role: m.role,
  }));
}
