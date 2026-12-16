"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { runAction, type ActionState } from "@/lib/actions";
import { ONBOARDING_ROLES } from "@/lib/auth/permissions";
import { writeActiveOrgCookie } from "@/lib/auth/active-org";
import { homePathFor } from "@/lib/auth/routes";
import { getClerkProfile, requireUserId } from "@/lib/auth/session";
import { acceptInvitation } from "@/lib/invitations/service";
import { requestAccess } from "@/lib/onboarding/service";
import { formObject, requiredText } from "@/lib/validation/common";

const PHONE = /^\+?[0-9][0-9\s().-]{6,19}$/;

const onboardingSchema = z.object({
  fullName: requiredText("Nom complet", 120).min(3, "Indiquez votre nom complet."),
  company: requiredText("Compagnie", 120).min(2, "Indiquez le nom de votre compagnie."),
  contact: requiredText("Contact", 80).refine(
    (v) => z.email().safeParse(v).success || PHONE.test(v),
    "Indiquez un numéro de téléphone ou une adresse e-mail valide.",
  ),
  role: z.enum(ONBOARDING_ROLES, { message: "Choisissez un rôle." }),
});

const acceptSchema = z.object({
  invitationId: z.string().min(1, "Invitation requise."),
});

/** Submits onboarding: activated users land on their role home; pending wait on /onboarding. */
export async function submitOnboarding(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let nextPath: string | null = null;
  const result = await runAction(async () => {
    const userId = await requireUserId();
    const input = onboardingSchema.parse(formObject(formData));
    const { email } = await getClerkProfile();
    const outcome = await requestAccess({
      userId,
      email,
      fullName: input.fullName,
      company: input.company,
      contact: input.contact,
      role: input.role,
    });
    if (outcome.outcome === "activated") {
      try {
        await writeActiveOrgCookie(outcome.organizationId);
      } catch (error) {
        console.error("[onboarding] writeActiveOrgCookie failed", error);
      }
      // Onboarding activates as PAYROLL_MANAGER only (never ADMIN).
      nextPath = homePathFor("PAYROLL_MANAGER");
    } else {
      nextPath = "/onboarding";
    }
  });

  if (result?.ok && nextPath) redirect(nextPath);
  return result;
}

/** Accepts an administrator invitation and lands on the role home. */
export async function acceptOnboardingInvite(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let roleHome: string | null = null;
  const result = await runAction(async () => {
    const userId = await requireUserId();
    const { invitationId } = acceptSchema.parse(formObject(formData));
    const profile = await getClerkProfile();
    const accepted = await acceptInvitation({
      clerkUserId: userId,
      email: profile.email,
      displayName: profile.fullName || profile.email || "Utilisateur",
      invitationId,
    });
    roleHome = homePathFor(accepted.role);
  });

  if (result?.ok && roleHome) redirect(roleHome);
  return result;
}
