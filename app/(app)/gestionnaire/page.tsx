import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  FileSpreadsheet,
  History,
  MapPin,
  ScrollText,
  Upload,
  Users,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CompanyDataButton } from "@/components/gestionnaire/company-data-modal";
import { CreateCompanyHeroButton } from "@/components/org/create-company-button";
import { GestionnaireCompanyBar } from "@/components/org/gestionnaire-company-bar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db, withDbRetry } from "@/lib/db";
import { formatDateTime, periodLabel } from "@/lib/format";
import { PERIOD_STATUS } from "@/lib/labels";
import { companyProfileCompleteness, toCompanyFormValues } from "@/lib/org/company-form";
import { cn } from "@/lib/utils";
import AppLoading from "../loading";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Espace gestionnaire" };

const SHORTCUTS: Array<{ href: string; icon: LucideIcon; title: string; text: string }> = [
  { href: "/gestionnaire/paie", icon: CalendarClock, title: "Cycle de paie", text: "Variables, calcul, validation et clôture." },
  { href: "/gestionnaire/salarie", icon: Users, title: "Salariés", text: "Fiches, contrats, avenants et dossiers." },
  { href: "/gestionnaire/salarie/import", icon: Upload, title: "Import du personnel", text: "Reprise CSV / Excel des salariés." },
  { href: "/gestionnaire/audit", icon: ScrollText, title: "Journal d'audit", text: "Historique non modifiable des actions." },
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
  return withDbRetry(() => loadGestionnaireContent());
}

async function loadGestionnaireContent() {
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
  const company = toCompanyFormValues(org);
  const profile = companyProfileCompleteness(org);
  const displayCompany = org.legalName || org.sigle || org.name;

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

  const identityBits = [
    org.formeJuridique,
    org.rccm ? `RCCM ${org.rccm}` : null,
    org.taxId ? `N° CC ${org.taxId}` : null,
    org.cnpsNumber ? `CNPS ${org.cnpsNumber}` : null,
    org.sirenNgi ? `SIREN/NGI ${org.sirenNgi}` : null,
  ].filter(Boolean);

  const payrollHref = openPeriod ? `/gestionnaire/paie/${openPeriod.id}` : "/gestionnaire/paie";

  return (
    <div className="theme-light -mx-4 -my-6 min-h-[calc(100vh-3.5rem)] bg-[#f4f7f5] md:-mx-8 md:-my-8">
      {/* Hero — company as the brand signal */}
      <header className="relative overflow-hidden border-b border-[#dce5e0] bg-[#043024] text-white">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_0%,_rgba(242,140,40,0.28)_0%,_transparent_45%),radial-gradient(ellipse_at_90%_20%,_rgba(94,211,166,0.22)_0%,_transparent_40%),linear-gradient(160deg,#0b6b4f_0%,#043024_55%,#021a14_100%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:24px_24px]"
        />
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-linear-to-r from-[#f28c28] via-white to-[#5ed3a6]" />

        <div className="relative mx-auto max-w-6xl px-4 pt-9 pb-10 md:px-8 md:pt-12 md:pb-12">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0 max-w-2xl">
              <div className="animate-fade-up flex items-center gap-3">
                <div className="grid size-14 place-items-center overflow-hidden rounded-2xl bg-white shadow-lg shadow-black/25 ring-1 ring-white/30 sm:size-16">
                  {company.hasLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- session-scoped API logo
                    <img
                      src={`/api/organization/logo?v=${encodeURIComponent(company.logoVersion)}`}
                      alt=""
                      className="size-full object-contain p-1.5"
                    />
                  ) : (
                    <Building2 className="size-6 text-[#0b6b4f]" aria-hidden />
                  )}
                </div>
                <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-[#ffb86b] uppercase ring-1 ring-white/15">
                  Espace gestionnaire
                </span>
              </div>

              <h1 className="animate-fade-up mt-5 text-3xl font-bold tracking-tight text-balance sm:text-4xl md:text-[2.75rem] md:leading-[1.1] [animation-delay:50ms]">
                {displayCompany}
              </h1>
              {org.sigle && org.legalName ? (
                <p className="animate-fade-up mt-1.5 text-base font-medium text-white/60 [animation-delay:70ms]">
                  {org.sigle}
                </p>
              ) : null}
              <p className="animate-fade-up mt-3 max-w-lg text-sm text-white/70 sm:text-base [animation-delay:90ms]">
                Bonjour {firstName} — pilotez variables, calcul et validation pour ce mois.
              </p>

              {identityBits.length ? (
                <ul className="animate-fade-up mt-5 flex flex-wrap gap-2 [animation-delay:110ms]">
                  {identityBits.slice(0, 4).map((bit) => (
                    <li
                      key={String(bit)}
                      className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/85 ring-1 ring-white/10"
                    >
                      {bit}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>

            <div className="animate-fade-up flex w-full flex-col gap-3 sm:w-auto sm:min-w-[280px] [animation-delay:120ms]">
              <GestionnaireCompanyBar session={session} tone="dark" />
              <Link
                href={payrollHref}
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "h-12 justify-center bg-white text-[#0b6b4f] shadow-lg shadow-black/20 hover:bg-[#fff7f0] hover:text-[#08523d]",
                )}
              >
                <Wallet className="size-4" aria-hidden />
                {openPeriod ? "Continuer la paie" : "Ouvrir le cycle"}
                <ArrowRight className="size-4" aria-hidden />
              </Link>
              <CreateCompanyHeroButton />
              <div className="rounded-xl bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur-sm">
                <div className="flex items-center justify-between gap-3 text-xs text-white/70">
                  <span>Fiche société</span>
                  <span className="font-semibold text-[#ffb86b]">{profile.percent}%</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15">
                  <div
                    className="h-full rounded-full bg-linear-to-r from-[#f28c28] to-[#ffb86b] transition-all duration-700"
                    style={{ width: `${profile.percent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 md:px-8 md:py-10">
        {/* Metrics — single band, not four competing cards */}
        <section
          aria-label="Indicateurs"
          className="animate-fade-up grid grid-cols-2 overflow-hidden rounded-2xl border border-[#dce5e0] bg-white shadow-[0_20px_50px_-36px_rgba(4,48,36,0.45)] lg:grid-cols-4"
        >
          {metrics.map((m, i) => (
            <div
              key={m.label}
              className={cn(
                "relative px-4 py-5 sm:px-5",
                i % 2 === 1 && "border-l border-[#e8ecea]",
                i >= 2 && "border-t border-[#e8ecea] lg:border-t-0",
                i === 2 && "lg:border-l",
                i === 3 && "lg:border-l",
              )}
            >
              <p className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">{m.label}</p>
              <p className="num mt-2 text-2xl font-semibold tracking-tight text-[#14201b] !text-left">{m.value}</p>
              <p className="mt-1 text-xs text-[#5b6b64]">{m.hint}</p>
            </div>
          ))}
        </section>

        {/* Primary work: period + company details */}
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <div className="animate-fade-up overflow-hidden rounded-2xl border border-[#dce5e0] bg-white shadow-[0_20px_50px_-36px_rgba(4,48,36,0.35)] [animation-delay:60ms]">
            <div className="relative overflow-hidden border-b border-[#e8ecea] px-5 py-5 sm:px-6">
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_#fff1e6_0%,_transparent_55%),radial-gradient(ellipse_at_bottom_left,_#e3f2ec_0%,_transparent_50%)]"
              />
              <div className="relative">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-[#c2410c] uppercase">Priorité du jour</p>
                <h2 className="mt-1 text-xl font-bold tracking-tight text-[#14201b]">Période de paie</h2>
                <p className="mt-1 text-sm text-[#5b6b64]">
                  {openPeriod
                    ? "Poursuivez le cycle jusqu'à la clôture."
                    : "Ouvrez une période pour démarrer le mois."}
                </p>
              </div>
            </div>

            {openPeriod ? (
              <div className="space-y-5 px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-linear-to-br from-[#f7faf8] to-[#eef6f2] px-4 py-4 ring-1 ring-[#d5e4dc]">
                  <div className="min-w-0">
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
                  <Link
                    href={`/gestionnaire/paie/${openPeriod.id}/variables`}
                    className={buttonVariants({ variant: "outline" })}
                  >
                    Variables
                  </Link>
                  <Link href={`/gestionnaire/paie/${openPeriod.id}`} className={buttonVariants()}>
                    Ouvrir la période <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </div>
                <p className="flex items-start gap-2 text-xs text-[#5b6b64]">
                  <FileSpreadsheet className="mt-0.5 size-3.5 shrink-0 text-[#0b6b4f]" aria-hidden />
                  Livre de paie et PDF depuis la fiche de la période.
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-start gap-4 px-5 py-8 sm:px-6">
                <div className="grid size-12 place-items-center rounded-2xl bg-[#fff1e6] text-[#c2410c]">
                  <CalendarClock className="size-5" aria-hidden />
                </div>
                <div>
                  <p className="font-semibold text-[#14201b]">Aucune période ouverte</p>
                  <p className="mt-1 max-w-md text-sm text-[#5b6b64]">
                    Créez la période du mois pour saisir les variables et calculer les bulletins.
                  </p>
                </div>
                <Link href="/gestionnaire/paie" className={buttonVariants()}>
                  Aller au cycle de paie <ArrowRight className="size-4" aria-hidden />
                </Link>
              </div>
            )}
          </div>

          <div className="animate-fade-up flex flex-col overflow-hidden rounded-2xl border border-[#dce5e0] bg-white shadow-[0_20px_50px_-36px_rgba(4,48,36,0.35)] [animation-delay:100ms]">
            <div className="flex items-center justify-between gap-3 border-b border-[#e8ecea] px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-base font-semibold text-[#14201b]">Fiche société</h2>
                <p className="text-xs text-[#5b6b64]">
                  {profile.filled} / {profile.total} champs · contact & adresse
                </p>
              </div>
              <CompanyDataButton
                company={company}
                triggerLabel={profile.percent < 100 ? "Compléter" : "Modifier"}
                triggerClassName="shrink-0"
              />
            </div>
            <dl className="grid flex-1 grid-cols-1 gap-5 px-5 py-5 sm:grid-cols-2 sm:gap-x-6 sm:px-6">
              <div className="min-w-0">
                <dt className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">Contact</dt>
                <dd className="mt-1.5 space-y-0.5 text-sm break-words text-[#14201b]">
                  <p className="wrap-break-word">{org.email || "E-mail —"}</p>
                  <p className="text-[#5b6b64]">{org.phone ? `Tél. 1 : ${org.phone}` : "Tél. 1 —"}</p>
                  {org.tel2 ? <p className="text-[#5b6b64]">Tél. 2 : {org.tel2}</p> : null}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">Adresse</dt>
                <dd className="mt-1.5 flex gap-2 text-sm text-[#14201b]">
                  <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#c2410c]" aria-hidden />
                  <span className="min-w-0 space-y-0.5 break-words">
                    {org.address || org.adressePostale || org.city || org.codePostal ? (
                      <>
                        {org.address ? <p className="wrap-break-word">{org.address}</p> : null}
                        {!org.address && org.adressePostale ? (
                          <p className="wrap-break-word">{org.adressePostale}</p>
                        ) : null}
                        <p className="text-[#5b6b64]">
                          {[
                            [org.codePostal, org.city].filter(Boolean).join(" "),
                            org.pays || "Côte d'Ivoire",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </>
                    ) : (
                      <p>Non renseignée</p>
                    )}
                  </span>
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">Banque</dt>
                <dd className="mt-1 text-sm break-words text-[#14201b]">{org.banque || "—"}</dd>
                <dd className="text-sm break-words text-[#5b6b64]">{org.agence || "Agence non renseignée"}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">Capital / effectif</dt>
                <dd className="mt-1 text-sm break-words text-[#14201b]">{org.capital || "Capital —"}</dd>
                <dd className="text-sm text-[#5b6b64]">
                  {org.effectif != null ? `${org.effectif} personne(s)` : "Effectif —"}
                </dd>
              </div>
              {org.activite ? (
                <div className="min-w-0 sm:col-span-2">
                  <dt className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">Activité</dt>
                  <dd className="mt-1 text-sm break-words text-[#14201b]">{org.activite}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </section>

        {/* Shortcuts + activity */}
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div className="animate-fade-up [animation-delay:140ms]">
            <div className="mb-4">
              <h2 className="text-base font-semibold text-[#14201b]">Accès rapides</h2>
              <p className="text-sm text-[#5b6b64]">Les parcours du quotidien.</p>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {SHORTCUTS.map((s, i) => (
                <li key={s.href} style={{ animationDelay: `${160 + i * 40}ms` }} className="animate-fade-up">
                  <Link
                    href={s.href}
                    className="group flex h-full items-start gap-3.5 rounded-2xl border border-[#dce5e0] bg-white p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0b6b4f]/40 hover:shadow-[0_16px_32px_-20px_rgba(11,107,79,0.5)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b6b4f]"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e3f2ec] text-[#0b6b4f] transition-colors duration-200 group-hover:bg-[#0b6b4f] group-hover:text-white">
                      <s.icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#14201b]">{s.title}</span>
                        <ArrowRight
                          className="size-4 shrink-0 text-[#cdd6d2] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[#0b6b4f]"
                          aria-hidden
                        />
                      </span>
                      <span className="mt-0.5 block text-xs leading-relaxed text-[#5b6b64]">{s.text}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="animate-fade-up overflow-hidden rounded-2xl border border-[#dce5e0] bg-white shadow-[0_20px_50px_-36px_rgba(4,48,36,0.3)] [animation-delay:160ms]">
            <div className="flex items-center justify-between gap-3 border-b border-[#e8ecea] px-5 py-4 sm:px-6">
              <div>
                <h2 className="text-base font-semibold text-[#14201b]">Activité récente</h2>
                <p className="text-xs text-[#5b6b64]">Journal d&apos;audit</p>
              </div>
              <Link
                href="/gestionnaire/audit"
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
                    className="flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-[#f7faf8] sm:px-6"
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
      </div>
    </div>
  );
}
