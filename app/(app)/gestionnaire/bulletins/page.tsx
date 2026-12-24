import Link from "next/link";
import { ArrowRight, CalendarClock, FileText, Wallet } from "lucide-react";
import {
  WorkspaceCanvas,
  WorkspaceHeader,
  WorkspaceMetrics,
  WorkspacePanel,
} from "@/components/gestionnaire/workspace-shell";
import { GestionnaireCompanyBar } from "@/components/org/gestionnaire-company-bar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/page";
import { pathsFor } from "@/lib/auth/app-paths";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db, withDbRetry } from "@/lib/db";
import { formatDateTime, formatFcfa, periodLabel } from "@/lib/format";
import { PERIOD_STATUS } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Bulletins de salaire" };

/** Bulletins regroupés par cycle de paie — espace gestionnaire. */
export default async function GestionnaireBulletinsPage() {
  return withDbRetry(() => loadGestionnaireBulletinsPage());
}

async function loadGestionnaireBulletinsPage() {
  const session = await requireRoleHome("PAYROLL_MANAGER");
  const paths = pathsFor(session.role);

  const periods = await db.payrollPeriod.findMany({
    where: { organizationId: session.organizationId },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    include: { _count: { select: { payslips: true } } },
  });

  const totals = await db.payslip.groupBy({
    by: ["periodId"],
    where: { organizationId: session.organizationId, sequence: 0 },
    _sum: { gross: true, netPay: true },
  });
  const sums = new Map(totals.map((t) => [t.periodId, t._sum]));

  const bulletinTotal = periods.reduce((n, p) => n + p._count.payslips, 0);
  const openPeriods = periods.filter((p) => p.status === "OPEN" || p.status === "CALCULATED" || p.status === "VALIDATED");
  const netAll = totals.reduce((n, t) => n + Number(t._sum.netPay ?? 0), 0);

  return (
    <WorkspaceCanvas>
      <WorkspaceHeader
        eyebrow="Documents de paie"
        title="Bulletins de salaire"
        description={
          <>
            Cycles de <span className="font-medium text-white">{session.organizationName}</span>
            {" — "}consultez et téléchargez les PDF par période.
          </>
        }
        icon={FileText}
        actions={
          <>
            <GestionnaireCompanyBar session={session} tone="dark" />
            <Link
              href={paths.payroll}
              className={buttonVariants({
                size: "lg",
                className: "h-11 justify-center bg-white text-[#0b6b4f] shadow-lg shadow-black/15 hover:bg-[#fff7f0]",
              })}
            >
              <Wallet className="size-4" aria-hidden />
              Cycle de paie
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </>
        }
      >
        <WorkspaceMetrics
          items={[
            { label: "Cycles", value: periods.length, hint: "Périodes enregistrées" },
            { label: "Bulletins", value: bulletinTotal, hint: "Tous cycles" },
            { label: "En cours", value: openPeriods.length, hint: "Ouverts / calculés" },
            {
              label: "Net cumulé",
              value: bulletinTotal ? formatFcfa(netAll) : "—",
              hint: "Somme des nets",
            },
          ]}
        />
      </WorkspaceHeader>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-8 md:py-10">
        {periods.length === 0 ? (
          <WorkspacePanel>
            <div className="flex flex-col items-center gap-4 px-6 py-14 text-center">
              <span className="grid size-14 place-items-center rounded-2xl bg-[#fff1e6] text-[#c2410c]">
                <CalendarClock className="size-6" aria-hidden />
              </span>
              <EmptyState
                title="Aucun cycle de paie"
                description="Ouvrez une période et calculez la paie pour générer des bulletins."
                action={
                  <Link href={paths.payroll} className={buttonVariants()}>
                    Aller au cycle de paie
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                }
              />
            </div>
          </WorkspacePanel>
        ) : (
          <ul className="grid gap-4">
            {periods.map((p, i) => {
              const s = sums.get(p.id);
              const count = p._count.payslips;
              const href = `${paths.payslips}/${p.id}`;
              const isLatest = i === 0;
              return (
                <li key={p.id} className="animate-fade-up" style={{ animationDelay: `${i * 40}ms` }}>
                  <Link
                    href={href}
                    className={cn(
                      "group block overflow-hidden rounded-2xl border bg-white transition-all duration-200",
                      "hover:-translate-y-0.5 hover:border-[#0b6b4f]/40 hover:shadow-[0_20px_40px_-24px_rgba(11,107,79,0.45)]",
                      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b6b4f]",
                      isLatest ? "border-[#0b6b4f]/25 shadow-[0_16px_36px_-28px_rgba(11,107,79,0.45)]" : "border-[#dce5e0]",
                    )}
                  >
                    <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-6">
                      <div className="flex min-w-0 items-start gap-3.5">
                        <span
                          className={cn(
                            "mt-0.5 grid size-11 shrink-0 place-items-center rounded-2xl transition-colors",
                            isLatest
                              ? "bg-[#0b6b4f] text-white"
                              : "bg-[#e3f2ec] text-[#0b6b4f] group-hover:bg-[#0b6b4f] group-hover:text-white",
                          )}
                        >
                          <FileText className="size-5" aria-hidden />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg font-semibold tracking-tight text-[#14201b]">
                              {periodLabel(p.year, p.month)}
                            </h2>
                            <Badge tone={PERIOD_STATUS[p.status].tone}>{PERIOD_STATUS[p.status].label}</Badge>
                            {isLatest ? (
                              <span className="rounded-full bg-[#fff1e6] px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#c2410c] uppercase">
                                Récent
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs text-[#5b6b64]">
                            {p.calculatedAt
                              ? `Calculé ${formatDateTime(p.calculatedAt)}`
                              : "Pas encore calculé"}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                        <div className="min-w-[4.5rem]">
                          <p className="text-[10px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">
                            Bulletins
                          </p>
                          <p className="num mt-0.5 text-lg font-semibold text-[#14201b] !text-left">{count}</p>
                        </div>
                        <div className="min-w-[7rem]">
                          <p className="text-[10px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">
                            Brut
                          </p>
                          <p className="num mt-0.5 text-sm font-medium text-[#14201b] !text-left">
                            {count ? formatFcfa(s?.gross) : "—"}
                          </p>
                        </div>
                        <div className="min-w-[7rem]">
                          <p className="text-[10px] font-semibold tracking-[0.12em] text-[#5b6b64] uppercase">
                            Net à payer
                          </p>
                          <p className="num mt-0.5 text-sm font-semibold text-[#0b6b4f] !text-left">
                            {count ? formatFcfa(s?.netPay) : "—"}
                          </p>
                        </div>
                        <span className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-[#0b6b4f] transition-transform group-hover:translate-x-0.5">
                          Voir
                          <ArrowRight className="size-4" aria-hidden />
                        </span>
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </WorkspaceCanvas>
  );
}
