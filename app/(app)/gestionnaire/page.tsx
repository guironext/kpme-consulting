import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  History,
  ScrollText,
  Upload,
  Users,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CompanyDataButton } from "@/components/gestionnaire/company-data-modal";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db } from "@/lib/db";
import { formatDateTime, periodLabel } from "@/lib/format";
import { PERIOD_STATUS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import AppLoading from "../loading";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Espace gestionnaire" };

const SHORTCUTS: Array<{ href: string; icon: LucideIcon; title: string; text: string }> = [
  { href: "/payroll", icon: CalendarClock, title: "Cycle de paie", text: "Variables, calcul, validation et clôture." },
  { href: "/employees", icon: Users, title: "Salariés", text: "Fiches, contrats, avenants et dossiers." },
  { href: "/employees/import", icon: Upload, title: "Import du personnel", text: "Reprise CSV / Excel des salariés." },
  { href: "/audit", icon: ScrollText, title: "Journal d'audit", text: "Historique non modifiable des actions." },
];

function periodStamp(period: {
  createdAt: Date;
  calculatedAt: Date | null;
  validatedAt: Date | null;
  closedAt: Date | null;
}): Date {
  return period.closedAt ?? period.validatedAt ?? period.calculatedAt ?? period.createdAt;
}

/** Landing page of the Gestionnaire de paie role (`/gestionnaire`). */
export default function GestionnairePage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <GestionnaireContent />
    </Suspense>
  );
}

async function GestionnaireContent() {
  const session = await requireRoleHome("PAYROLL_MANAGER");
  const orgId = session.organizationId;
  const firstName = session.displayName.split(" ")[0];

  const [org, employees, openPeriod, lastPeriod, recent] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: orgId } }),
    db.employee.count({ where: { organizationId: orgId, status: "ACTIVE" } }),
    db.payrollPeriod.findFirst({
      where: { organizationId: orgId, status: { in: ["OPEN", "CALCULATED", "VALIDATED"] } },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    }),
    db.payrollPeriod.findFirst({
      where: { organizationId: orgId },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    }),
    db.auditLog.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const payslipCount = openPeriod ? await db.payslip.count({ where: { periodId: openPeriod.id } }) : 0;
  const company = {
    name: org.name,
    legalName: org.legalName ?? "",
    cnpsNumber: org.cnpsNumber ?? "",
    taxId: org.taxId ?? "",
    taxRegime: org.taxRegime ?? "",
    workAccidentRate: org.workAccidentRate ? String(Number(org.workAccidentRate) * 100) : "",
    address: org.address ?? "",
    city: org.city ?? "",
    phone: org.phone ?? "",
    email: org.email ?? "",
  };
  const companyIncomplete = !org.cnpsNumber || !org.taxId || !org.address || !org.city;

  const metrics: Array<{ label: string; value: string | number; hint: string }> = [
    { label: "Salariés actifs", value: employees, hint: "Effectif en paie" },
    {
      label: "Période en cours",
      value: openPeriod ? periodLabel(openPeriod.year, openPeriod.month) : "—",
      hint: openPeriod ? PERIOD_STATUS[openPeriod.status].label : "Aucune ouverte",
    },
    {
      label: "Bulletins",
      value: payslipCount,
      hint: openPeriod ? "Sur la période" : "Ouvrez une période",
    },
    {
      label: "Dernière paie",
      value: lastPeriod ? periodLabel(lastPeriod.year, lastPeriod.month) : "—",
      hint: lastPeriod ? PERIOD_STATUS[lastPeriod.status].label : "Aucune",
    },
  ];

  return (
    <div className="theme-light -mx-4 -my-6 min-h-[calc(100vh-3.5rem)] bg-white md:-mx-8 md:-my-8">
      {/* Hero */}
      <div className="relative overflow-hidden border-b border-[#e8ecea] bg-white">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_100%_0%,_#fff1e6_0%,_transparent_55%),radial-gradient(ellipse_70%_50%_at_0%_100%,_#e3f2ec_0%,_transparent_50%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-linear-to-r from-[#c2410c] via-[#0b6b4f] to-[#c2410c]"
        />

        <div className="relative mx-auto max-w-6xl px-4 pt-9 pb-9 md:px-8 md:pt-11 md:pb-11">
          <div className="flex flex-wrap items-center gap-2">
            <p className="animate-fade-up text-[11px] font-semibold tracking-[0.16em] text-[#c2410c] uppercase">
              Espace gestionnaire
            </p>
            <span className="animate-fade-up inline-flex items-center gap-1.5 rounded-full border border-[#e3e8e5] bg-white/80 px-2.5 py-1 text-[11px] font-medium text-[#5b6b64] [animation-delay:30ms]">
              <span className="size-1.5 rounded-full bg-[#0b6b4f]" aria-hidden />
              {session.organizationName}
            </span>
          </div>

          <div className="mt-4 flex flex-wrap items-end justify-between gap-6">
            <div className="animate-fade-up max-w-xl [animation-delay:40ms]">
              <h1 className="text-3xl font-bold tracking-tight text-[#14201b] text-balance sm:text-[2.5rem] sm:leading-[1.15]">
                Bonjour {firstName}
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-[#5b6b64] sm:text-base">
                Pilotez la paie : variables, calcul, validation et dossiers du personnel — le tout pour{" "}
                <span className="font-medium text-[#14201b]">{session.organizationName}</span>.
              </p>
            </div>

            <div className="animate-fade-up flex flex-wrap items-center gap-2.5 [animation-delay:80ms]">
              <CompanyDataButton
                company={company}
                incomplete={companyIncomplete}
                triggerClassName="transition-transform hover:-translate-y-0.5"
              />
              <Link
                href={openPeriod ? `/payroll/${openPeriod.id}` : "/payroll"}
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "shadow-sm shadow-[#0b6b4f]/25 transition-transform hover:-translate-y-0.5",
                )}
              >
                <Wallet className="size-4" aria-hidden />
                {openPeriod ? "Continuer la paie" : "Ouvrir le cycle"}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </div>

          {companyIncomplete ? (
            <div className="animate-fade-up mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#c2410c]/20 bg-[#fff8f2] px-4 py-3.5 [animation-delay:100ms]">
              <p className="text-sm text-[#7c3a12]">
                Complétez les données société (CNPS, contribuable, adresse) pour des bulletins conformes.
              </p>
              <CompanyDataButton
                company={company}
                incomplete
                triggerClassName="border-[#c2410c]/30 bg-white hover:bg-[#fff1e6]"
              />
            </div>
          ) : (
            <p className="animate-fade-up mt-5 inline-flex items-center gap-2 text-xs font-medium text-[#12704a] [animation-delay:100ms]">
              <CheckCircle2 className="size-3.5" aria-hidden />
              Données société renseignées
            </p>
          )}
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-10 px-4 py-9 md:px-8 md:py-11">
        {/* Metrics */}
        <section aria-label="Indicateurs" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((m, i) => (
            <div
              key={m.label}
              className="animate-fade-up group rounded-2xl border border-[#e8ecea] bg-white px-4 py-4 transition-all hover:-translate-y-0.5 hover:border-[#0b6b4f]/30 hover:shadow-[0_14px_30px_-20px_rgba(11,107,79,0.45)]"
              style={{ animationDelay: `${40 + i * 40}ms` }}
            >
              <p className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">{m.label}</p>
              <p className="num mt-2 text-2xl font-semibold tracking-tight text-[#14201b] !text-left">{m.value}</p>
              <p className="mt-1 text-xs text-[#5b6b64]">{m.hint}</p>
            </div>
          ))}
        </section>

        {/* Priority + activity */}
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <div className="overflow-hidden rounded-[1.25rem] border border-[#e8ecea] bg-white shadow-[0_1px_0_rgba(20,32,27,0.03)]">
            <div className="relative border-b border-[#e8ecea] px-5 py-5 sm:px-6">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-linear-to-br from-white via-white to-[#fff7f0]"
              />
              <div className="relative">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-[#c2410c] uppercase">Priorité du jour</p>
                <h2 className="mt-1 text-xl font-bold tracking-tight text-[#14201b]">Période de paie</h2>
                <p className="mt-1 text-sm text-[#5b6b64]">
                  {openPeriod
                    ? "Poursuivez le cycle en cours jusqu'à la clôture."
                    : "Ouvrez une période pour démarrer le mois."}
                </p>
              </div>
            </div>

            {openPeriod ? (
              <div className="space-y-5 px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#f4f8f6] px-4 py-4 ring-1 ring-[#dce6e1]">
                  <div>
                    <p className="text-lg font-semibold text-[#14201b]">
                      {periodLabel(openPeriod.year, openPeriod.month)}
                    </p>
                    <p className="mt-0.5 text-xs text-[#5b6b64]">
                      Mise à jour {formatDateTime(periodStamp(openPeriod))}
                    </p>
                  </div>
                  <Badge tone={PERIOD_STATUS[openPeriod.status].tone}>
                    {PERIOD_STATUS[openPeriod.status].label}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/payroll/${openPeriod.id}/variables`} className={buttonVariants({ variant: "outline" })}>
                    Variables
                  </Link>
                  <Link href={`/payroll/${openPeriod.id}`} className={buttonVariants()}>
                    Ouvrir la période <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </div>
                <p className="flex items-start gap-2 text-xs text-[#5b6b64]">
                  <FileSpreadsheet className="mt-0.5 size-3.5 shrink-0 text-[#0b6b4f]" aria-hidden />
                  Livre de paie et PDF disponibles depuis la fiche de la période.
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-start gap-4 px-5 py-9 sm:px-6">
                <div className="grid size-12 place-items-center rounded-2xl bg-[#fff1e6] text-[#c2410c]">
                  <CalendarClock className="size-5" aria-hidden />
                </div>
                <div>
                  <p className="font-semibold text-[#14201b]">Aucune période ouverte</p>
                  <p className="mt-1 max-w-md text-sm leading-relaxed text-[#5b6b64]">
                    Créez la période du mois pour saisir les variables et calculer les bulletins.
                  </p>
                </div>
                <Link href="/payroll" className={buttonVariants()}>
                  Aller au cycle de paie <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-[1.25rem] border border-[#e8ecea] bg-white shadow-[0_1px_0_rgba(20,32,27,0.03)]">
            <div className="flex items-center justify-between gap-3 border-b border-[#e8ecea] px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-base font-semibold text-[#14201b]">Activité récente</h2>
                <p className="text-xs text-[#5b6b64]">Journal d&apos;audit</p>
              </div>
              <Link
                href="/audit"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0b6b4f] transition-colors hover:text-[#08523d]"
              >
                Tout voir <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-[#5b6b64] sm:px-6">
                Aucune activité pour l&apos;instant.
              </p>
            ) : (
              <ul className="divide-y divide-[#eef1ef]">
                {recent.map((e) => (
                  <li
                    key={e.id}
                    className="flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-[#fafbfa] sm:px-6"
                  >
                    <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-[#e3f2ec] text-[#0b6b4f]">
                      <History className="size-3.5" aria-hidden />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm text-[#14201b]">{e.summary ?? e.action}</p>
                      <p className="mt-0.5 text-xs text-[#5b6b64]">
                        {e.actorName ?? e.actorId} · {formatDateTime(e.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Shortcuts */}
        <section>
          <div className="mb-4">
            <h2 className="text-base font-semibold text-[#14201b]">Accès rapides</h2>
            <p className="text-sm text-[#5b6b64]">Les parcours les plus utilisés au quotidien.</p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {SHORTCUTS.map((s) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  className="group flex items-start gap-4 rounded-[1.15rem] border border-[#e8ecea] bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-[#0b6b4f]/30 hover:shadow-[0_16px_36px_-22px_rgba(11,107,79,0.5)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b6b4f]"
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#fff1e6] text-[#c2410c] transition-colors duration-200 group-hover:bg-[#0b6b4f] group-hover:text-white">
                    <s.icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 pt-0.5">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#14201b]">{s.title}</span>
                      <ArrowRight
                        className="size-4 shrink-0 text-[#d0d8d4] transition-all group-hover:translate-x-0.5 group-hover:text-[#0b6b4f]"
                        aria-hidden
                      />
                    </span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-[#5b6b64]">{s.text}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
