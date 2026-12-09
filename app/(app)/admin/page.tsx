import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  History,
  LayoutDashboard,
  Scale,
  ScrollText,
  Settings,
  UserCheck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, Stat } from "@/components/ui/page";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateTime, periodLabel } from "@/lib/format";
import { PERIOD_STATUS } from "@/lib/labels";
import AppLoading from "../loading";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Administration" };

const SHORTCUTS: Array<{ href: string; icon: LucideIcon; title: string; text: string }> = [
  { href: "/settings/members", icon: UserCheck, title: "Utilisateurs et rôles", text: "Valider les accès, attribuer les rôles." },
  { href: "/settings", icon: Building2, title: "Société", text: "N° CNPS, compte contribuable, coordonnées." },
  { href: "/settings/structure", icon: Settings, title: "Structure", text: "Établissements, services, postes, catégories." },
  { href: "/settings/legal", icon: Scale, title: "Paramètres légaux", text: "Taux, plafonds et barèmes versionnés." },
  { href: "/employees", icon: Users, title: "Salariés", text: "Dossiers du personnel, contrats, import." },
  { href: "/payroll", icon: CalendarClock, title: "Cycle de paie", text: "Variables, calcul, validation, clôture." },
  { href: "/audit", icon: ScrollText, title: "Journal d'audit", text: "Historique non modifiable des actions." },
  { href: "/dashboard", icon: LayoutDashboard, title: "Tableau de bord", text: "Vue d'ensemble et checklist de démarrage." },
];

/** Landing page of the Administrateur role. */
export default function AdminPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <AdminContent />
    </Suspense>
  );
}

async function AdminContent() {
  const session = await requirePagePermission("members:manage");
  const orgId = session.organizationId;

  const [pending, pendingCount, activeUsers, employees, lastPeriod, recent] = await Promise.all([
    db.membership.findMany({
      where: { organizationId: orgId, status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 5,
    }),
    db.membership.count({ where: { organizationId: orgId, status: "PENDING" } }),
    db.membership.count({ where: { organizationId: orgId, status: "ACTIVE" } }),
    db.employee.count({ where: { organizationId: orgId, status: "ACTIVE" } }),
    db.payrollPeriod.findFirst({ where: { organizationId: orgId }, orderBy: [{ year: "desc" }, { month: "desc" }] }),
    db.auditLog.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: "desc" }, take: 6 }),
  ]);

  return (
    <>
      <PageHeader
        title={`Bonjour ${session.displayName.split(" ")[0]}`}
        description={`Administration de ${session.organizationName}`}
        actions={
          <Link href="/settings/members" className={buttonVariants()}>
            <UserCheck className="size-4" aria-hidden /> Gérer les accès
          </Link>
        }
      />

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Demandes en attente" value={pendingCount} hint={pendingCount ? "À valider" : "Aucune"} />
        <Stat label="Utilisateurs actifs" value={activeUsers} />
        <Stat label="Salariés actifs" value={employees} />
        <Stat
          label="Dernière paie"
          value={lastPeriod ? periodLabel(lastPeriod.year, lastPeriod.month) : "—"}
          hint={lastPeriod ? PERIOD_STATUS[lastPeriod.status].label : "Aucune période ouverte"}
        />
      </div>

      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Demandes d'accès"
            description={pendingCount ? `${pendingCount} personne(s) attendent votre validation` : "Tout est à jour."}
          />
          {pending.length === 0 ? (
            <div className="px-5 pb-5">
              <EmptyState
                title="Aucune demande en attente"
                description="Les nouvelles personnes saisissent le nom de votre compagnie lors de leur première connexion."
              />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {pending.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.displayName ?? "Utilisateur"}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {r.contact ?? r.email ?? "—"} · demandé le {formatDateTime(r.createdAt)}
                    </p>
                  </div>
                  <Badge tone="warning">{r.requestedRole ? ROLE_LABELS[r.requestedRole] : "—"}</Badge>
                </li>
              ))}
            </ul>
          )}
          {pendingCount > 0 ? (
            <div className="border-t border-border px-5 py-3">
              <Link href="/settings/members" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                Traiter les demandes <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
          ) : null}
        </Card>

        <Card>
          <CardHeader title="Activité récente" description="Dernières entrées du journal d'audit." />
          {recent.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted-foreground">Aucune activité pour l&apos;instant.</p>
          ) : (
            <ul className="divide-y divide-border">
              {recent.map((e) => (
                <li key={e.id} className="flex items-start gap-3 px-5 py-3">
                  <History className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-sm">{e.summary ?? e.action}</p>
                    <p className="text-xs text-muted-foreground">{e.actorName ?? e.actorId} · {formatDateTime(e.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-border px-5 py-3">
            <Link href="/audit" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Voir tout le journal <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        </Card>
      </div>

      <h2 className="mb-3 text-base font-semibold">Accès rapides</h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SHORTCUTS.map((s) => (
          <li key={s.href}>
            <Link
              href={s.href}
              className="group flex h-full flex-col rounded-lg border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="grid size-9 place-items-center rounded-lg bg-primary-soft text-primary">
                <s.icon className="size-[18px]" aria-hidden />
              </span>
              <span className="mt-3 text-sm font-semibold">{s.title}</span>
              <span className="mt-0.5 text-xs text-muted-foreground">{s.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
