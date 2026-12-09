import { Suspense } from "react";
import { redirect } from "next/navigation";
import { OnboardingShell } from "@/components/onboarding/shell";
import { InviteAcceptView, OnboardingFormView, WaitingView } from "@/components/onboarding/views";
import { homePathFor } from "@/lib/auth/routes";
import { getAccessState, getClerkProfile } from "@/lib/auth/session";
import { findPendingInvitationByToken, normalizeInviteEmail } from "@/lib/invitations/service";

export const metadata = { title: "Bienvenue" };

export default function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" aria-busy />}>
      <OnboardingContent searchParams={searchParams} />
    </Suspense>
  );
}

async function OnboardingContent({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  const access = await getAccessState();
  if (access.status === "signed-out") redirect("/sign-in");
  // Validated: go to the page that matches the role.
  if (access.status === "ok") redirect(homePathFor(access.session.role));

  if (access.status === "pending") {
    return (
      <OnboardingShell step={2}>
        <WaitingView request={access.request} />
      </OnboardingShell>
    );
  }

  if (access.status === "invited") {
    return (
      <OnboardingShell step={2}>
        <InviteAcceptView invitations={access.invitations} email={access.email} />
      </OnboardingShell>
    );
  }

  const { invite: inviteToken } = await searchParams;
  if (inviteToken && access.status === "new") {
    const byToken = await findPendingInvitationByToken(inviteToken);
    if (byToken) {
      const signedEmail = access.email ? normalizeInviteEmail(access.email) : null;
      if (signedEmail && signedEmail === byToken.email) {
        return (
          <OnboardingShell step={2}>
            <InviteAcceptView invitations={[byToken]} email={access.email} />
          </OnboardingShell>
        );
      }
    }
  }

  const profile = await getClerkProfile();
  return (
    <OnboardingShell step={1}>
      <OnboardingFormView profile={profile} rejected={access.status === "rejected" ? access.request : null} />
    </OnboardingShell>
  );
}
