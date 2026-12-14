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
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db } from "@/lib/db";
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

  return (
    <div className="theme-light -mx-4 -my-6 min-h-[calc(100vh-3.5rem)] bg-white md:-mx-8 md:-my-8">
      <div className="relative overflow-hidden border-b border-[#e8ecea] bg-white">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_#fff1e6_0%,_transparent_55%),radial-gradient(ellipse_at_bottom_left,_#e3f2ec_0%,_transparent_50%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-linear-to-r from-[#c2410c] via-[#0b6b4f] to-[#c2410c]"
        />

        <div className="relative mx-auto max-w-6xl px-4 pt-8 pb-8 md:px-8 md:pt-10 md:pb-10">
          <p className="animate-fade-up text-[11px] font-semibold tracking-[0.16em] text-[#c2410c] uppercase">
            Espace gestionnaire
          </p>
          <div className="mt-3 flex flex-wrap items-end justify-between gap-5">
            <div className="animate-fade-up max-w-xl [animation-delay:40ms]">
              <h1 className="text-3xl font-bold tracking-tight text-[#14201b] text-balance sm:text-4xl">
                Bonjour {firstName}
              </h1>
              <p className="mt-2 text-sm text-[#5b6b64] sm:text-base">
                Pilotez la paie de <span className="font-medium text-[#14201b]">{displayCompany}</span>
                {" — "}variables, calcul, validation et fiche société.
              </p>
            </div>
            <Link
              href={openPeriod ? `/payroll/${openPeriod.id}` : "/payroll"}
              className={cn(
                buttonVariants({ size: "lg" }),
                "animate-fade-up shadow-sm shadow-[#0b6b4f]/20 transition-transform [animation-delay:80ms] hover:-translate-y-0.5",
              )}
            >
              <Wallet className="size-4" aria-hidden />
              {openPeriod ? "Continuer la paie" : "Ouvrir le cycle"}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 md:px-8 md:py-10">
        <section
          aria-label="Fiche société"
          className="overflow-hidden rounded-2xl border border-[#e8ecea] bg-white shadow-[0_18px_40px_-28px_rgba(20,32,27,0.35)]"
        >
          <div className="grid gap-0 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            <div className="relative overflow-hidden bg-linear-to-br from-[#0b6b4f] via-[#0a5c44] to-[#043024] px-5 py-6 text-white sm:px-7 sm:py-7">
              <div aria-hidden className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-[#f28c28]/25 blur-3xl" />
              <div aria-hidden className="pointer-events-none absolute -bottom-20 -left-10 size-52 rounded-full bg-white/10 blur-3xl" />
              <div className="relative">
                <div className="flex items-start justify-between gap-4">
                  <div className="grid size-11 place-items-center overflow-hidden rounded-xl bg-white/15 ring-1 ring-white/20">
                    {company.hasLogo ? (
                      // eslint-disable-next-line @next/next/no-img-element -- session-scoped API logo
                      <img
                        src={`/api/organization/logo?v=${encodeURIComponent(company.logoVersion)}`}
                        alt=""
                        className="size-full object-contain p-1"
                      />
                    ) : (
                      <Building2 className="size-5" aria-hidden />
                    )}
                  </div>
                  <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white/90 ring-1 ring-white/20">
                    Fiche {profile.percent}%
                  </span>
                </div>
                <h2 className="mt-5 text-2xl font-bold tracking-tight text-balance">
                  {displayCompany}
                  {org.sigle && org.legalName ? (
                    <span className="mt-1 block text-base font-medium text-white/70">{org.sigle}</span>
                  ) : null}
                </h2>
                <p className="mt-2 text-sm text-white/75">
                  {org.activite || "Complétez l'activité et les codes légaux pour les bulletins."}
                </p>
                {identityBits.length ? (
                  <ul className="mt-4 flex flex-wrap gap-2">
                    {identityBits.map((bit) => (
                      <li key={String(bit)} className="rounded-full bg-white/10 px-3 py-1 text-xs text-white/85 ring-1 ring-white/15">
                        {bit}
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-white/15">
                  <div className="h-full rounded-full bg-[#ffb86b] transition-all" style={{ width: `${profile.percent}%` }} />
                </div>
                <p className="mt-2 text-xs text-white/65">
                  {profile.filled} / {profile.total} champs renseignés
                </p>
              </div>
            </div>

            <div className="flex flex-col justify-between gap-5 bg-[#fafbfa] px-5 py-6 sm:px-7 sm:py-7">
              <dl className="grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-1">
                  <dt className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">Contact</dt>
                  <dd className="mt-1.5 space-y-0.5 text-sm text-[#14201b]">
                    <p>{org.email || "E-mail —"}</p>
                    <p className="text-[#5b6b64]">
                      {org.phone ? `Tél. 1 : ${org.phone}` : "Tél. 1 —"}
                    </p>
                    {org.tel2 ? <p className="text-[#5b6b64]">Tél. 2 : {org.tel2}</p> : null}
                  </dd>
                </div>
                <div className="sm:col-span-1">
                  <dt className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">Adresse</dt>
                  <dd className="mt-1.5 flex gap-2 text-sm text-[#14201b]">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#c2410c]" aria-hidden />
                    <span className="min-w-0 space-y-0.5">
                      {org.address || org.adressePostale || org.city || org.codePostal ? (
                        <>
                          {org.address ? <p>{org.address}</p> : null}
                          {!org.address && org.adressePostale ? <p>{org.adressePostale}</p> : null}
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
                <div>
                  <dt className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">Banque</dt>
                  <dd className="mt-1 text-sm text-[#14201b]">{org.banque || "—"}</dd>
                  <dd className="text-sm text-[#5b6b64]">{org.agence || "Agence non renseignée"}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">Capital / effectif</dt>
                  <dd className="mt-1 text-sm text-[#14201b]">{org.capital || "Capital —"}</dd>
                  <dd className="text-sm text-[#5b6b64]">
                    {org.effectif != null ? `${org.effectif} personne(s)` : "Effectif —"}
                  </dd>
                </div>
              </dl>
              <CompanyDataButton
                company={company}
                triggerLabel={profile.percent < 100 ? "Compléter la fiche" : "Modifier la fiche"}
                triggerClassName="w-full sm:w-auto"
              />
            </div>
          </div>
        </section>

        <section aria-label="Indicateurs" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((m, i) => (
            <div
              key={m.label}
              className="animate-fade-up rounded-2xl border border-[#e8ecea] bg-white px-4 py-4 transition-colors hover:border-[#0b6b4f]/35"
              style={{ animationDelay: `${40 + i * 40}ms` }}
            >
              <p className="text-[11px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">{m.label}</p>
              <p className="num mt-2 text-2xl font-semibold tracking-tight text-[#14201b] !text-left">{m.value}</p>
              <p className="mt-1 text-xs text-[#5b6b64]">{m.hint}</p>
            </div>
          ))}
        </section>

        <section className="grid gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.9fr)]">
          <div className="overflow-hidden rounded-2xl border border-[#e8ecea] bg-white">
            <div className="border-b border-[#e8ecea] bg-linear-to-br from-white via-white to-[#fff7f0] px-5 py-5 sm:px-6">
              <p className="text-[11px] font-semibold tracking-[0.14em] text-[#c2410c] uppercase">Priorité du jour</p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-[#14201b]">Période de paie</h2>
              <p className="mt-1 text-sm text-[#5b6b64]">
                {openPeriod ? "Poursuivez le cycle en cours jusqu'à la clôture." : "Ouvrez une période pour démarrer le mois."}
              </p>
            </div>

            {openPeriod ? (
              <div className="space-y-5 px-5 py-5 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#f7faf8] px-4 py-4 ring-1 ring-[#dde3e0]">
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
                  <Link href={`/gestionnaire/paie/${openPeriod.id}/variables`} className={buttonVariants({ variant: "outline" })}>
                    Variables
                  </Link>
                  <Link href={`/gestionnaire/paie/${openPeriod.id}`} className={buttonVariants()}>
                    Ouvrir la période <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </div>
                <p className="flex items-start gap-2 text-xs text-[#5b6b64]">
                  <FileSpreadsheet className="mt-0.5 size-3.5 shrink-0 text-[#0b6b4f]" aria-hidden />
                  Livre de paie et PDF disponibles depuis la fiche de la période.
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

          <div className="overflow-hidden rounded-2xl border border-[#e8ecea] bg-white">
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
              <p className="px-5 py-10 text-center text-sm text-[#5b6b64] sm:px-6">
                Aucune activité pour l&apos;instant.
              </p>
            ) : (
              <ul className="divide-y divide-[#eef1ef]">
                {recent.map((e) => (
                  <li key={e.id} className="flex items-start gap-3 px-5 py-3.5 transition-colors hover:bg-[#fafbfa] sm:px-6">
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
                  className="group flex items-start gap-4 rounded-2xl border border-[#e8ecea] bg-white p-4 transition-all hover:-translate-y-0.5 hover:border-[#0b6b4f]/35 hover:shadow-[0_12px_28px_-18px_rgba(11,107,79,0.45)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b6b4f]"
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#fff1e6] text-[#c2410c] transition-colors group-hover:bg-[#0b6b4f] group-hover:text-white">
                    <s.icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#14201b]">{s.title}</span>
                      <ArrowRight
                        className="size-4 shrink-0 text-[#cdd6d2] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0b6b4f]"
                        aria-hidden
                      />
                    </span>
                    <span className="mt-0.5 block text-xs text-[#5b6b64]">{s.text}</span>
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
