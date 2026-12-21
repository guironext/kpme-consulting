import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, Upload, UserPlus, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, Stat } from "@/components/ui/page";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db } from "@/lib/db";
import AppLoading from "../loading";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Espace Responsable RH" };

const SHORTCUTS: Array<{ href: string; icon: LucideIcon; title: string; text: string }> = [
  { href: "/employees", icon: Users, title: "Salariés", text: "Fiches, contrats, avenants et dossiers." },
  { href: "/employees?nouveau=1", icon: UserPlus, title: "Nouveau salarié", text: "Créer une fiche du personnel." },
  { href: "/employees/import", icon: Upload, title: "Import", text: "Reprise CSV / Excel des salariés." },
];

export default function ResponsableRhPage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const session = await requireRoleHome("HR_MANAGER");
  const orgId = session.organizationId;
  const [active, suspended, left] = await Promise.all([
    db.employee.count({ where: { organizationId: orgId, status: "ACTIVE" } }),
    db.employee.count({ where: { organizationId: orgId, status: "SUSPENDED" } }),
    db.employee.count({ where: { organizationId: orgId, status: "LEFT" } }),
  ]);

  return (
    <>
      <PageHeader
        title={`Bonjour ${session.displayName.split(" ")[0]}`}
        description={`Espace Responsable RH · ${session.organizationName}`}
        actions={
          <Link href="/employees" className={buttonVariants()}>
            <Users className="size-4" aria-hidden /> Salariés
          </Link>
        }
      />

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Stat label="Salariés actifs" value={active} />
        <Stat label="Suspendus" value={suspended} />
        <Stat label="Sortis" value={left} />
      </div>

      <Card className="mb-8">
        <CardHeader title="Dossier du personnel" description="Gérez les fiches, contrats et imports." />
        {active === 0 ? (
          <div className="px-5 pb-5">
            <EmptyState
              title="Aucun salarié actif"
              description="Créez une fiche ou importez votre effectif pour démarrer."
              action={
                <Link href="/employees?nouveau=1" className={buttonVariants()}>
                  Ajouter un salarié
                </Link>
              }
            />
          </div>
        ) : (
          <div className="border-t border-border px-5 py-3">
            <Link href="/employees" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
              Ouvrir le dossier du personnel <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        )}
      </Card>

      <h2 className="mb-3 text-base font-semibold">Accès rapides</h2>
      <ul className="grid gap-3 sm:grid-cols-3">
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
