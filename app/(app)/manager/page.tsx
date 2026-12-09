import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Users, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, Stat } from "@/components/ui/page";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db } from "@/lib/db";
import AppLoading from "../loading";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Espace manager" };

const SHORTCUTS: Array<{ href: string; icon: LucideIcon; title: string; text: string }> = [
  { href: "/employees", icon: Users, title: "Mon équipe", text: "Consulter les fiches de votre équipe." },
  { href: "/employee", icon: UserRound, title: "Mes bulletins", text: "Vos propres bulletins de paie." },
];

export default function ManagerPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const session = await requireRoleHome("MANAGER");
  const orgId = session.organizationId;

  let teamCount = 0;
  if (session.employeeId) {
    teamCount = await db.employee.count({
      where: { organizationId: orgId, status: "ACTIVE", managerId: session.employeeId },
    });
  }

  return (
    <>
      <PageHeader
        title={`Bonjour ${session.displayName.split(" ")[0]}`}
        description={`Espace manager · ${session.organizationName}`}
        actions={
          <Link href="/employees" className={buttonVariants()}>
            <Users className="size-4" aria-hidden /> Mon équipe
          </Link>
        }
      />

      <div className="mb-8 grid gap-4 sm:grid-cols-2">
        <Stat label="Membres de l'équipe" value={teamCount} hint={session.employeeId ? "Salariés actifs" : "Compte non relié à une fiche"} />
        <Stat label="Mes bulletins" value="→" hint="Espace salarié" />
      </div>

      <Card className="mb-8">
        <CardHeader title="Votre équipe" description="Les fiches des personnes que vous managez." />
        {!session.employeeId ? (
          <div className="px-5 pb-5">
            <EmptyState
              title="Compte non relié"
              description="Demandez à un administrateur de lier votre compte à votre fiche salarié pour voir votre équipe."
            />
          </div>
        ) : teamCount === 0 ? (
          <div className="px-5 pb-5">
            <EmptyState title="Aucun membre d'équipe" description="Aucun salarié actif n'est rattaché à votre management." />
          </div>
        ) : (
          <div className="border-t border-border px-5 py-3">
            <Link href="/employees" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Voir mon équipe <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        )}
      </Card>

      <h2 className="mb-3 text-base font-semibold">Accès rapides</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {SHORTCUTS.map((s) => (
          <li key={s.href}>
            <Link
              href={s.href}
              className="group flex h-full flex-col rounded-lg border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-md"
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
