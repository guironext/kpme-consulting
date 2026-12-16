"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { runAction, type ActionState } from "@/lib/actions";
import { writeActiveOrgCookie } from "@/lib/auth/active-org";
import { requireSession } from "@/lib/auth/session";
import { ensureUser } from "@/lib/auth/user";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { bootstrapOrganization } from "@/lib/org/bootstrap";
import { cleanCompanyName, companyKey } from "@/lib/org/name";
import { formObject, requiredText } from "@/lib/validation/common";

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

/** Switch the working company for the current user (must already be an active member). */
export async function switchOrganization(organizationId: string): Promise<void> {
  const session = await requireSession();
  if (session.role !== "PAYROLL_MANAGER" && session.role !== "ADMIN") {
    throw new UserError("Seuls les gestionnaires peuvent changer de société ici.");
  }
  const membership = await db.membership.findFirst({
    where: {
      clerkUserId: session.userId,
      organizationId,
      status: "ACTIVE",
    },
    select: { id: true },
  });
  if (!membership) throw new UserError("Société introuvable ou accès non autorisé.");

  await writeActiveOrgCookie(organizationId);
  revalidatePath("/", "layout");
}

const createSchema = z.object({
  name: requiredText("Nom de la société", 120),
});

/** Create a new company and make the current gestionnaire an active member. */
export async function createOrganization(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let newOrgId: string | null = null;
  const result = await runAction(async () => {
    const session = await requireSession();
    if (session.role !== "PAYROLL_MANAGER" && session.role !== "ADMIN") {
      throw new UserError("Seuls les gestionnaires peuvent créer une société.");
    }

    const input = createSchema.parse(formObject(formData));
    const name = cleanCompanyName(input.name);
    const key = companyKey(name);
    if (!key) throw new UserError("Nom de société invalide.");

    const existing = await db.organization.findUnique({ where: { nameKey: key }, select: { id: true } });
    if (existing) {
      throw new UserError("Une société avec ce nom existe déjà. Demandez un accès ou choisissez un autre nom.");
    }

    try {
      const org = await db.$transaction(async (tx) => {
        const created = await tx.organization.create({
          data: { name, nameKey: key, email: session.email },
        });
        const user = await ensureUser(
          { clerkUserId: session.userId, email: session.email, displayName: session.displayName },
          tx,
        );
        await tx.membership.create({
          data: {
            organizationId: created.id,
            userId: user.id,
            clerkUserId: session.userId,
            role: "PAYROLL_MANAGER",
            status: "ACTIVE",
            requestedRole: "PAYROLL_MANAGER",
            displayName: session.displayName,
            email: session.email,
            reviewedBy: session.userId,
            reviewedAt: new Date(),
          },
        });
        await audit(
          { organizationId: created.id, userId: session.userId, displayName: session.displayName },
          {
            action: "organization.create",
            entity: "Organization",
            entityId: created.id,
            summary: `Création de la société ${name} par le gestionnaire.`,
            after: { name, nameKey: key },
          },
          tx,
        );
        return created;
      });

      // Reuse the gestionnaire's current company parameters (plan de paie, légal…)
      // so new companies start with the same setup until they change them again.
      await bootstrapOrganization(org.id, {
        clerkUserId: session.userId,
        preferredTemplateOrganizationId: session.organizationId,
      });
      await writeActiveOrgCookie(org.id);
      newOrgId = org.id;
      return { message: `Société « ${name} » créée (paramètres repris de votre société actuelle).` };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new UserError("Une société avec ce nom existe déjà.");
      }
      throw error;
    }
  });

  if (result?.ok && newOrgId) {
    revalidatePath("/", "layout");
    redirect("/gestionnaire");
  }
  return result;
}
