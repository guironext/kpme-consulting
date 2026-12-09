import { Check, UserPlus, X } from "lucide-react";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { Notice, PageHeader } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { InviteLinkButton } from "@/components/settings/invite-link-button";
import { ROLE_LABELS, ROLES } from "@/lib/auth/permissions";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { invitePath } from "@/lib/invitations/service";
import {
  approveMembership,
  createMemberInvitation,
  rejectMembership,
  revokeMemberInvitation,
  updateMember,
} from "../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Utilisateurs et rôles" };

export default async function MembersPage() {
  const session = await requirePagePermission("members:manage");
  const [requests, invitations, members, employees] = await Promise.all([
    db.membership.findMany({
      where: { organizationId: session.organizationId, status: { in: ["PENDING", "REJECTED"] } },
      orderBy: [{ status: "asc" }, { createdAt: "asc" }],
    }),
    db.invitation.findMany({
      where: { organizationId: session.organizationId, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    }),
    db.membership.findMany({
      where: { organizationId: session.organizationId, status: "ACTIVE" },
      orderBy: { createdAt: "asc" },
    }),
    db.employee.findMany({
      where: { organizationId: session.organizationId, status: { not: "LEFT" } },
      orderBy: { lastName: "asc" },
      select: { id: true, firstName: true, lastName: true, matricule: true },
    }),
  ]);
  const employeeOptions = employees.map((e) => (
    <option key={e.id} value={e.id}>
      {e.lastName} {e.firstName} ({e.matricule})
    </option>
  ));
  const pending = requests.filter((r) => r.status === "PENDING");

  return (
    <>
      <PageHeader
        title="Utilisateurs et rôles"
        description="Validez les demandes d'accès envoyées depuis /onboarding, ou invitez un collaborateur par e-mail avec un rôle."
      />

      <Card className="mb-8">
        <CardHeader
          title="Demandes d'accès"
          description={pending.length ? `${pending.length} demande(s) à traiter` : "Aucune demande en attente."}
        />
        {requests.length === 0 ? (
          <p className="px-5 py-4 text-sm text-muted-foreground">
            Communiquez le nom exact de votre compagnie : les collaborateurs le saisissent lors de leur première
            connexion, puis attendent votre validation ici.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {requests.map((r) => (
              <li key={r.id} className="px-5 py-4">
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {r.displayName ?? "Utilisateur"}
                      {r.status === "REJECTED" ? (
                        <Badge tone="danger" className="ml-2">
                          Refusée
                        </Badge>
                      ) : (
                        <Badge tone="warning" className="ml-2">
                          En attente
                        </Badge>
                      )}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {[r.contact, r.email && r.email !== r.contact ? r.email : null].filter(Boolean).join(" · ") ||
                        "Contact non renseigné"}
                    </p>
                    <p className="mt-1 text-sm">
                      Rôle souhaité : <strong>{r.requestedRole ? ROLE_LABELS[r.requestedRole] : "—"}</strong>
                      <span className="text-muted-foreground"> · demandé le {formatDateTime(r.createdAt)}</span>
                    </p>
                  </div>
                  {r.status === "PENDING" ? (
                    <form action={rejectMembership.bind(null, r.id)}>
                      <Button type="submit" variant="outline" size="sm">
                        <X className="size-4" aria-hidden /> Refuser
                      </Button>
                    </form>
                  ) : null}
                </div>
                <ActionForm action={approveMembership.bind(null, r.id)} className="flex flex-wrap items-end gap-3">
                  <Field label="Rôle attribué" name="role" id={`req-role-${r.id}`}>
                    <Select
                      id={`req-role-${r.id}`}
                      name="role"
                      defaultValue={r.requestedRole ?? "PAYROLL_MANAGER"}
                      className="w-56"
                    >
                      {ROLES.map((role) => (
                        <option key={role} value={role}>
                          {ROLE_LABELS[role]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Fiche salarié liée (optionnel)" name="employeeId" id={`req-emp-${r.id}`}>
                    <Select id={`req-emp-${r.id}`} name="employeeId" defaultValue="" className="w-72">
                      <option value="">— Aucune —</option>
                      {employeeOptions}
                    </Select>
                  </Field>
                  <SubmitButton pendingLabel="Validation…">
                    <Check className="size-4" aria-hidden /> Valider l&apos;accès
                  </SubmitButton>
                </ActionForm>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mb-8">
        <CardHeader
          title="Inviter par e-mail (optionnel)"
          description="Alternative : créez un lien d'invitation avec un rôle déjà choisi."
        />
        <div className="px-5 pb-5">
          <ActionForm action={createMemberInvitation} className="flex flex-wrap items-end gap-3">
            <Field label="E-mail *" name="email" className="min-w-[14rem] flex-1">
              <Input id="email" name="email" type="email" autoComplete="email" placeholder="collaborateur@entreprise.ci" required />
            </Field>
            <Field label="Rôle *" name="role">
              <Select id="role" name="role" defaultValue="PAYROLL_MANAGER" className="w-56">
                {ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Fiche salarié (optionnel)" name="employeeId">
              <Select id="employeeId" name="employeeId" defaultValue="" className="w-72">
                <option value="">— Aucune —</option>
                {employeeOptions}
              </Select>
            </Field>
            <SubmitButton pendingLabel="Invitation…">
              <UserPlus className="size-4" aria-hidden /> Inviter
            </SubmitButton>
          </ActionForm>
        </div>
        {invitations.length > 0 ? (
          <ul className="divide-y divide-border border-t border-border">
            {invitations.map((invite) => (
              <li key={invite.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0">
                  <p className="font-medium">{invite.email}</p>
                  <p className="text-sm text-muted-foreground">
                    <Badge tone="warning" className="mr-2">
                      {ROLE_LABELS[invite.role]}
                    </Badge>
                    expire le {formatDateTime(invite.expiresAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <InviteLinkButton path={invitePath(invite.token)} />
                  <form action={revokeMemberInvitation.bind(null, invite.id)}>
                    <Button type="submit" variant="outline" size="sm">
                      <X className="size-4" aria-hidden /> Révoquer
                    </Button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      <h2 className="mb-3 text-base font-semibold">Utilisateurs actifs</h2>
      <Notice className="mb-4">
        Liez un salarié à son compte pour lui ouvrir « Mes bulletins » (et, pour un manager, la vue de son équipe).
      </Notice>
      <Card>
        <ul className="divide-y divide-border">
          {members.map((m) => (
            <li key={m.id} className="px-5 py-4">
              <div className="mb-3">
                <p className="font-medium">
                  {m.displayName ?? "Utilisateur"}
                  {m.clerkUserId === session.userId ? (
                    <span className="ml-2 text-xs text-muted-foreground">(vous)</span>
                  ) : null}
                </p>
                <p className="text-sm text-muted-foreground">
                  {[m.contact, m.email && m.email !== m.contact ? m.email : null].filter(Boolean).join(" · ")}
                </p>
              </div>
              <ActionForm action={updateMember.bind(null, m.id)} className="flex flex-wrap items-end gap-3">
                <Field label="Rôle" name="role" id={`role-${m.id}`}>
                  <Select id={`role-${m.id}`} name="role" defaultValue={m.role} className="w-56">
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Fiche salarié liée (espace salarié, équipe du manager)" name="employeeId" id={`emp-${m.id}`}>
                  <Select id={`emp-${m.id}`} name="employeeId" defaultValue={m.employeeId ?? ""} className="w-72">
                    <option value="">— Aucune —</option>
                    {employeeOptions}
                  </Select>
                </Field>
                <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
