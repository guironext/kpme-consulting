import { ArrowRight, Building2, Hourglass, Phone, Sparkles, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { SignOutButton } from "@clerk/nextjs";
import { acceptOnboardingInvite, submitOnboarding } from "@/app/onboarding/actions";
import { PendingWatcher } from "@/components/onboarding/pending-watcher";
import { RolePicker } from "@/components/onboarding/role-picker";
import { ActionForm } from "@/components/ui/action-form";
import { buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import type { AccessRequest } from "@/lib/auth/session";
import type { PendingInvitationView } from "@/lib/invitations/service";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

function IconInput({ icon: Icon, className, ...props }: { icon: LucideIcon } & React.ComponentProps<"input">) {
  return (
    <div className="relative">
      <Icon aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input {...props} className={cn("h-11 rounded-lg pl-10", className)} />
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="mb-3 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">{children}</p>;
}

export function OnboardingFormView({
  profile,
  rejected,
}: {
  profile: { fullName: string; email: string | null };
  rejected: AccessRequest | null;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-xl shadow-brand-orange/5 sm:p-8">
      <div className="mb-7">
        <p className="text-sm font-medium text-brand-orange">Étape 1 sur 3</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-balance sm:text-[1.75rem]">Créez votre accès</h2>
        <p className="mt-2 text-sm text-muted-foreground sm:text-base">
          Renseignez vos informations. Un administrateur de votre compagnie validera ensuite votre demande, puis vous
          serez redirigé vers l&apos;espace de votre rôle.
        </p>
      </div>

      {rejected ? (
        <Notice tone="danger" title="Votre précédente demande a été refusée" className="mb-6">
          Compagnie : {rejected.organizationName}
          {rejected.reviewedAt ? ` · ${formatDateTime(rejected.reviewedAt)}` : ""}. Corrigez vos informations pour envoyer
          une nouvelle demande, ou contactez l&apos;administrateur de votre compagnie.
        </Notice>
      ) : null}

      <ActionForm action={submitOnboarding} className="flex flex-col gap-7">
        <section>
          <SectionLabel>Identité</SectionLabel>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nom complet *" name="fullName">
              <IconInput
                icon={UserRound}
                id="fullName"
                name="fullName"
                autoComplete="name"
                defaultValue={profile.fullName}
                placeholder="Awa Koné"
                required
              />
            </Field>
            <Field label="Contact *" name="contact" hint="Téléphone ou e-mail">
              <IconInput
                icon={Phone}
                id="contact"
                name="contact"
                autoComplete="tel"
                defaultValue={profile.email ?? ""}
                placeholder="+225 07 00 00 00 00"
                required
              />
            </Field>
          </div>
        </section>

        <section>
          <SectionLabel>Compagnie</SectionLabel>
          <Field
            label="Nom de la compagnie *"
            name="company"
            hint="Doit correspondre exactement à la compagnie déjà créée (casse ignorée)."
          >
            <IconInput
              icon={Building2}
              id="company"
              name="company"
              autoComplete="organization"
              placeholder="Ex. KPME-PAIE"
              required
            />
          </Field>
          <p className="mt-3 flex gap-2.5 rounded-xl border border-primary/15 bg-primary-soft/80 px-3.5 py-3 text-xs leading-relaxed text-primary">
            <Sparkles aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Compagnie déjà administrée ? Votre demande restera en attente de validation. Sinon, votre accès
              gestionnaire de paie est créé tout de suite (sans rôle administrateur).
            </span>
          </p>
        </section>

        <section>
          <SectionLabel>Rôle souhaité</SectionLabel>
          <RolePicker />
        </section>

        <div className="flex flex-col gap-3 border-t border-border pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">L&apos;administrateur peut ajuster le rôle avant de valider.</p>
          <SubmitButton pendingLabel="Envoi…" size="lg" className="w-full sm:w-auto">
            Envoyer ma demande <ArrowRight className="size-4" aria-hidden />
          </SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}

export function WaitingView({ request }: { request: AccessRequest }) {
  const firstName = request.fullName.split(" ")[0];
  const details: Array<[string, string]> = [
    ["Nom", request.fullName],
    ["Compagnie", request.organizationName],
    ["Contact", request.contact ?? "—"],
    ["Rôle souhaité", ROLE_LABELS[request.requestedRole]],
    ["Demande envoyée", formatDateTime(request.createdAt)],
  ];

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-xl shadow-brand-orange/5 sm:p-8">
      <div className="flex flex-col items-center text-center">
        <span className="relative grid size-[4.5rem] place-items-center">
          <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-warning/25" />
          <span aria-hidden className="absolute inset-1.5 rounded-full bg-warning-soft ring-1 ring-warning/20" />
          <Hourglass aria-hidden className="relative size-7 text-warning" />
        </span>
        <p className="mt-6 text-sm font-medium text-brand-orange">Étape 2 sur 3</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-balance sm:text-[1.75rem]">Demande en attente</h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground sm:text-base">
          Merci {firstName}. L&apos;administrateur de{" "}
          <strong className="font-semibold text-foreground">{request.organizationName}</strong> doit valider votre accès.
          Dès que ce sera fait, vous serez redirigé vers l&apos;espace de votre rôle. Cette page se met à jour toute seule.
        </p>
      </div>

      <dl className="mt-8 divide-y divide-border overflow-hidden rounded-xl border border-border bg-muted/30">
        {details.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-6 px-4 py-3 text-sm sm:px-5">
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-medium break-words">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-7 flex flex-col items-center gap-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground">
          <span aria-hidden className="relative flex size-2">
            <span className="absolute inset-0 animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative size-2 rounded-full bg-primary" />
          </span>
          Vérification automatique toutes les 8 s
        </div>
        <PendingWatcher />
        <SignOutButton redirectUrl="/">
          <button type="button" className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}>
            Se déconnecter
          </button>
        </SignOutButton>
      </div>
    </div>
  );
}

export function InviteAcceptView({
  invitations,
  email,
}: {
  invitations: PendingInvitationView[];
  email: string | null;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-xl shadow-brand-orange/5 sm:p-8">
      <div className="mb-7">
        <p className="text-sm font-medium text-brand-orange">Invitation</p>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-balance sm:text-[1.75rem]">
          Rejoignez votre compagnie
        </h2>
        <p className="mt-2 text-sm text-muted-foreground sm:text-base">
          Un administrateur vous a invité
          {email ? (
            <>
              {" "}
              à l&apos;adresse <strong className="font-medium text-foreground">{email}</strong>
            </>
          ) : null}
          . Acceptez pour activer votre accès.
        </p>
      </div>

      <ul className="space-y-4">
        {invitations.map((invite) => (
          <li key={invite.id} className="rounded-xl border border-border bg-muted/30 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-foreground">{invite.organizationName}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Rôle : <strong className="font-medium text-foreground">{ROLE_LABELS[invite.role]}</strong>
                </p>
              </div>
              <ActionForm action={acceptOnboardingInvite}>
                <input type="hidden" name="invitationId" value={invite.id} />
                <SubmitButton pendingLabel="Activation…">
                  Accepter <ArrowRight className="size-4" aria-hidden />
                </SubmitButton>
              </ActionForm>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
