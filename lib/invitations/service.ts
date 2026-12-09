import "server-only";
import { randomBytes } from "node:crypto";
import type { Role } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { ensureUser } from "@/lib/auth/user";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";

const INVITE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export function normalizeInviteEmail(email: string): string {
  return email.trim().toLowerCase();
}

function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function invitePath(token: string): string {
  return `/onboarding?invite=${encodeURIComponent(token)}`;
}

export function inviteAbsoluteUrl(token: string, origin: string): string {
  return `${origin.replace(/\/$/, "")}${invitePath(token)}`;
}

export interface CreateInvitationInput {
  organizationId: string;
  organizationName: string;
  actorUserId: string;
  actorDisplayName: string;
  email: string;
  role: Role;
  employeeId?: string | null;
}

export async function createInvitation(input: CreateInvitationInput) {
  const email = normalizeInviteEmail(input.email);
  if (!email.includes("@")) throw new UserError("Indiquez une adresse e-mail valide.");

  if (input.employeeId) {
    const emp = await db.employee.findFirst({
      where: { id: input.employeeId, organizationId: input.organizationId },
      select: { id: true },
    });
    if (!emp) throw new UserError("Salarié introuvable.");
  }

  const activeMember = await db.membership.findFirst({
    where: {
      organizationId: input.organizationId,
      status: "ACTIVE",
      OR: [{ email: { equals: email, mode: "insensitive" } }, { contact: { equals: email, mode: "insensitive" } }],
    },
    select: { id: true },
  });
  if (activeMember) throw new UserError("Cette adresse a déjà un accès actif dans la compagnie.");

  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const token = newToken();
  const actor = {
    organizationId: input.organizationId,
    userId: input.actorUserId,
    displayName: input.actorDisplayName,
  };

  const invitation = await db.$transaction(async (tx) => {
    const existing = await tx.invitation.findUnique({
      where: { organizationId_email: { organizationId: input.organizationId, email } },
    });
    const row = existing
      ? await tx.invitation.update({
          where: { id: existing.id },
          data: {
            role: input.role,
            token,
            status: "PENDING",
            invitedBy: input.actorUserId,
            employeeId: input.employeeId ?? null,
            expiresAt,
            acceptedAt: null,
          },
        })
      : await tx.invitation.create({
          data: {
            organizationId: input.organizationId,
            email,
            role: input.role,
            token,
            invitedBy: input.actorUserId,
            employeeId: input.employeeId ?? null,
            expiresAt,
          },
        });

    await audit(
      actor,
      {
        action: existing ? "invitation.resend" : "invitation.create",
        entity: "Invitation",
        entityId: row.id,
        summary: `${input.actorDisplayName} invite ${email} en tant que ${input.role}.`,
        after: { email, role: input.role, employeeId: input.employeeId ?? null },
      },
      tx,
    );
    return row;
  });

  return invitation;
}

export async function revokeInvitation(organizationId: string, invitationId: string, actor: {
  userId: string;
  displayName: string;
}) {
  const invite = await db.invitation.findFirst({
    where: { id: invitationId, organizationId, status: "PENDING" },
  });
  if (!invite) throw new UserError("Invitation introuvable ou déjà traitée.");

  await db.$transaction(async (tx) => {
    await tx.invitation.update({
      where: { id: invite.id },
      data: { status: "REVOKED" },
    });
    await audit(
      { organizationId, userId: actor.userId, displayName: actor.displayName },
      {
        action: "invitation.revoke",
        entity: "Invitation",
        entityId: invite.id,
        summary: `Invitation de ${invite.email} révoquée.`,
        before: { status: "PENDING" },
        after: { status: "REVOKED" },
      },
      tx,
    );
  });
}

export interface PendingInvitationView {
  id: string;
  token: string;
  email: string;
  role: Role;
  organizationId: string;
  organizationName: string;
  expiresAt: Date;
  createdAt: Date;
}

function toInviteView(
  row: {
    id: string;
    token: string;
    email: string;
    role: Role;
    expiresAt: Date;
    createdAt: Date;
    organization: { id: string; name: string };
  },
): PendingInvitationView {
  return {
    id: row.id,
    token: row.token,
    email: row.email,
    role: row.role,
    organizationId: row.organization.id,
    organizationName: row.organization.name,
    expiresAt: row.expiresAt,
    createdAt: row.createdAt,
  };
}

/** Pending, non-expired invites for this e-mail. */
export async function findPendingInvitationsForEmail(
  email: string | null | undefined,
): Promise<PendingInvitationView[]> {
  const normalized = email ? normalizeInviteEmail(email) : null;
  if (!normalized) return [];

  const rows = await db.invitation.findMany({
    where: { status: "PENDING", expiresAt: { gt: new Date() }, email: normalized },
    include: { organization: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
  });

  return rows.map(toInviteView);
}

/** Looks up a single pending invite by token (for /onboarding?invite=…). */
export async function findPendingInvitationByToken(token: string): Promise<PendingInvitationView | null> {
  const row = await db.invitation.findFirst({
    where: { token, status: "PENDING", expiresAt: { gt: new Date() } },
    include: { organization: { select: { id: true, name: true } } },
  });
  return row ? toInviteView(row) : null;
}

export interface AcceptInvitationInput {
  clerkUserId: string;
  email: string | null;
  displayName: string;
  invitationId: string;
}

export async function acceptInvitation(input: AcceptInvitationInput) {
  const email = input.email ? normalizeInviteEmail(input.email) : null;
  if (!email) throw new UserError("Votre compte Clerk n'a pas d'e-mail. Impossible d'accepter l'invitation.");

  const existing = await db.membership.findFirst({
    where: { clerkUserId: input.clerkUserId, status: { in: ["ACTIVE", "PENDING"] } },
    select: { id: true },
  });
  if (existing) throw new UserError("Vous avez déjà un accès ou une demande en cours.");

  const invite = await db.invitation.findFirst({
    where: { id: input.invitationId, status: "PENDING" },
    include: { organization: { select: { id: true, name: true } } },
  });
  if (!invite) throw new UserError("Invitation introuvable ou déjà utilisée.");
  if (invite.expiresAt.getTime() <= Date.now()) {
    throw new UserError("Cette invitation a expiré. Demandez à l'administrateur d'en renvoyer une.");
  }
  if (invite.email !== email) {
    throw new UserError(
      `Cette invitation est destinée à ${invite.email}. Connectez-vous avec cette adresse e-mail.`,
    );
  }

  const membershipId = await db.$transaction(async (tx) => {
    const user = await ensureUser(
      { clerkUserId: input.clerkUserId, email, displayName: input.displayName },
      tx,
    );
    const membership = await tx.membership.create({
      data: {
        organizationId: invite.organizationId,
        userId: user.id,
        clerkUserId: input.clerkUserId,
        role: invite.role,
        status: "ACTIVE",
        requestedRole: invite.role,
        email,
        displayName: input.displayName,
        contact: email,
        employeeId: invite.employeeId,
        reviewedBy: invite.invitedBy,
        reviewedAt: new Date(),
      },
    });
    await tx.invitation.update({
      where: { id: invite.id },
      data: { status: "ACCEPTED", acceptedAt: new Date() },
    });
    await audit(
      { organizationId: invite.organizationId, userId: input.clerkUserId, displayName: input.displayName },
      {
        action: "invitation.accept",
        entity: "Membership",
        entityId: membership.id,
        summary: `${input.displayName} a accepté l'invitation (${invite.role}) pour « ${invite.organization.name} ».`,
        after: { role: invite.role, invitationId: invite.id },
      },
      tx,
    );
    return membership.id;
  });

  return {
    membershipId,
    organizationId: invite.organizationId,
    role: invite.role,
  };
}
