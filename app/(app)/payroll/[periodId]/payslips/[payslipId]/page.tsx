import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown } from "lucide-react";
import { calculate, type PayrollContext } from "@nova/payroll-engine";
import { salaryRecalcDefaults } from "@/lib/payroll/salary-recalc-defaults";
import { PayslipEditForm } from "@/components/payroll/payslip-edit-form";
import { GratificationRecalcForm } from "@/components/payroll/gratification-recalc-form";
import { SalaryRecalcForm } from "@/components/payroll/salary-recalc-form";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice, PageHeader, Stat } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { pathsFor } from "@/lib/auth/app-paths";
import { requirePagePermission } from "@/lib/auth/session";
import { db, withDbRetry } from "@/lib/db";
import { formatDate, formatFcfa, formatNumber, periodLabel, toIsoDate } from "@/lib/format";
import {
  payslipLineInExceptionalRubrique,
  payslipLineIsNonImposable,
  payslipLineShownOnBulletin,
  isBaseSalaryPayslipLine,
  isGratificationPayrollItem,
  isHourlyBaseSalaryLine,
  nonImposableLineVisible,
  LINE_SECTIONS,
  PAYSLIP_TYPES,
  payslipTypeTone,
  PERIOD_STATUS,
  type PayrollPlanItemRef,
} from "@/lib/labels";
import { ensurePayslipFormulas, loadDefaultFormulas } from "@/lib/payroll/formula-catalog";
import { formatLeaveDay } from "@/lib/payroll/leave-accrual";
import { loadLeaveCounterBook } from "@/lib/payroll/leave-counters";
import { ensurePayslipNationalContribution } from "@/lib/payroll/national-contribution";
import { ensurePayslipItsAbatement } from "@/lib/payroll/its-abatement";
import {
  ensurePayslipNonImposableLines,
  NON_IMPOSABLE_READY,
} from "@/lib/payroll/non-imposable-lines";
import { ensurePayslipExceptionalLines } from "@/lib/payroll/exceptional-lines";
import { removePayslipHourlyBaseSalaryLine } from "@/lib/payroll/hourly-base";
import { ensurePayslipRecurringLines } from "@/lib/payroll/recurring-lines";
import { recomputePayslipTotals } from "@/lib/payroll/payslip-totals";
import { gratificationNombreFromLeaveReturn } from "@/lib/payroll/gratification-nombre";
import { loadRules, periodBounds } from "@/lib/payroll/service";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Bulletin de paie" };

const ORDER = ["EARNING", "EMPLOYEE_CONTRIBUTION", "TAX", "DEDUCTION", "EMPLOYER_CONTRIBUTION", "EMPLOYER_TAX"] as const;

export default async function PayslipPage({
  params,
}: {
  params: Promise<{ periodId: string; payslipId: string }>;
}) {
  return withDbRetry(() => renderPayslipPage(params));
}

async function renderPayslipPage(params: Promise<{ periodId: string; payslipId: string }>) {
  const { periodId, payslipId } = await params;
  const session = await requirePagePermission("payroll:read");
  const payrollBase = pathsFor(session.role).payroll;

  let payslip = await db.payslip.findFirst({
    where: { id: payslipId, periodId, organizationId: session.organizationId },
    include: { lines: { orderBy: { sortOrder: "asc" } }, period: true },
  });
  if (!payslip) notFound();

  // Show the company non-imposable rubriques on the bulletin before the gestionnaire edits it.
  const seededHourly = await removePayslipHourlyBaseSalaryLine(session.organizationId, payslip.id);
  const seededRecurring = await ensurePayslipRecurringLines(session.organizationId, payslip.id);
  const seededNonImposable = await ensurePayslipNonImposableLines(session.organizationId, payslip.id);
  const seededExceptional = await ensurePayslipExceptionalLines(session.organizationId, payslip.id);
  const seededCn = await ensurePayslipNationalContribution(session.organizationId, payslip.id);
  const seededIts = await ensurePayslipItsAbatement(session.organizationId, payslip.id);
  if (seededHourly || seededRecurring || seededNonImposable || seededExceptional || seededCn || seededIts) {
    const seeded = await db.payslip.findFirst({
      where: { id: payslipId, periodId, organizationId: session.organizationId },
      include: { lines: { orderBy: { sortOrder: "asc" } }, period: true },
    });
    if (seeded) payslip = seeded;
  }

  const canEdit =
    session.permissions.has("payroll:validate") && payslip.period.status !== "CLOSED";

  // Seed formulas (catalog or BASE*RATE/100), fill Montant, persist + sync across companies.
  const formulaByCode = canEdit ? await loadDefaultFormulas(session.organizationId) : new Map<string, string>();
  if (canEdit) {
    await ensurePayslipFormulas({
      organizationId: session.organizationId,
      payslipId: payslip.id,
      clerkUserId: session.userId,
      formulasByCode: formulaByCode,
      current: {
        gross: payslip.gross.toString(),
        employeeContributions: payslip.employeeContributions.toString(),
        its: payslip.its.toString(),
        deductions: payslip.deductions.toString(),
        employerContributions: payslip.employerContributions.toString(),
        employerTaxes: payslip.employerTaxes.toString(),
        netPay: payslip.netPay.toString(),
        employerCost: payslip.employerCost.toString(),
      },
      payslipType: payslip.type,
      lines: payslip.lines.map((l) => ({
        id: l.id,
        code: l.code,
        label: l.label,
        section: l.section,
        rubrique: l.rubrique,
        base: l.base?.toString() ?? null,
        rate: l.rate?.toString() ?? null,
        quantity: l.quantity?.toString() ?? null,
        amount: l.amount.toString(),
        formula: l.formula,
        note: l.note,
        sortOrder: l.sortOrder,
      })),
    });
    const refreshed = await db.payslip.findFirst({
      where: { id: payslipId, periodId, organizationId: session.organizationId },
      include: { lines: { orderBy: { sortOrder: "asc" } }, period: true },
    });
    if (refreshed) payslip = refreshed;
    // A BASE formula with an empty base would otherwise put a recurring amount back to 0.
    if (await removePayslipHourlyBaseSalaryLine(session.organizationId, payslip.id)) {
      const hourly = await db.payslip.findFirst({
        where: { id: payslipId, periodId, organizationId: session.organizationId },
        include: { lines: { orderBy: { sortOrder: "asc" } }, period: true },
      });
      if (hourly) payslip = hourly;
    }
    if (await ensurePayslipRecurringLines(session.organizationId, payslip.id)) {
      const restored = await db.payslip.findFirst({
        where: { id: payslipId, periodId, organizationId: session.organizationId },
        include: { lines: { orderBy: { sortOrder: "asc" } }, period: true },
      });
      if (restored) payslip = restored;
    }
  }

  // Non-imposable gains stay on the bulletin and on the net à payer, outside the brut.
  if (await recomputePayslipTotals(session.organizationId, payslip.id)) {
    const recomputed = await db.payslip.findFirst({
      where: { id: payslipId, periodId, organizationId: session.organizationId },
      include: { lines: { orderBy: { sortOrder: "asc" } }, period: true },
    });
    if (recomputed) payslip = recomputed;
  }

  const snapshot = payslip.employeeSnapshot as Record<string, string | null>;
  const warnings = (payslip.warnings as Array<{ code: string; message: string }>) ?? [];
  const manuallyEdited = warnings.some((w) => w.code === "MANUAL_EDIT");

  // Replay the calculation from the stored input: proves the payslip is explainable and reproducible.
  let replay: ReturnType<typeof calculate> | null = null;
  let replayError: string | null = null;
  try {
    const rules = await loadRules(session.organizationId, toIsoDate(payslip.rulesAsOf));
    replay = calculate(payslip.calcInput as unknown as PayrollContext, rules);
  } catch (error) {
    replayError = error instanceof Error ? error.message : "Rejeu impossible.";
  }
  const identical = replay ? replay.totals.netPay.toString() === payslip.netPay.toString() : false;

  const bounds = periodBounds(payslip.period.year, payslip.period.month);
  const [leaveBook, planRows] = await Promise.all([
    loadLeaveCounterBook(session.organizationId, [payslip.employeeId]),
    db.payrollItem.findMany({
      where: { organizationId: session.organizationId },
      select: {
        code: true,
        label: true,
        kind: true,
        taxable: true,
        cnpsSubject: true,
        active: true,
      },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
  ]);
  const leave = leaveBook.forPayslip(payslip.employeeId, bounds.end, snapshot.hireDate);
  const [employeeLeave, contract] = await Promise.all([
    db.employee.findFirst({
      where: { id: payslip.employeeId, organizationId: session.organizationId },
      select: { leaveReturnDate: true },
    }),
    payslip.contractId
      ? db.contract.findFirst({
          where: { id: payslip.contractId, organizationId: session.organizationId },
          select: {
            baseSalary: true,
            amendments: {
              where: { effectiveDate: { lte: new Date(`${bounds.end}T00:00:00.000Z`) } },
              orderBy: { effectiveDate: "desc" },
              take: 1,
              select: { baseSalary: true },
            },
          },
        })
      : Promise.resolve(null),
  ]);
  const leaveReturnIso = employeeLeave?.leaveReturnDate ? toIsoDate(employeeLeave.leaveReturnDate) : null;
  const computedNombre = gratificationNombreFromLeaveReturn(leaveReturnIso, bounds.start, bounds.end);
  const contractSalary = contract?.amendments[0]?.baseSalary ?? contract?.baseSalary ?? null;
  let gratificationLine = payslip.lines.find((line) => isGratificationPayrollItem(line));
  if (
    canEdit &&
    payslip.type === "GRATIFICATION" &&
    gratificationLine &&
    gratificationLine.quantity == null &&
    computedNombre !== null
  ) {
    const updated = await db.payslipLine.update({
      where: { id: gratificationLine.id },
      data: { quantity: String(computedNombre) },
    });
    payslip = {
      ...payslip,
      lines: payslip.lines.map((line) => (line.id === updated.id ? { ...line, quantity: updated.quantity } : line)),
    };
    gratificationLine = payslip.lines.find((line) => isGratificationPayrollItem(line));
  }
  const planItems: PayrollPlanItemRef[] = planRows.map((item) => ({
    code: item.code,
    label: item.label,
    kind: item.kind,
    taxable: item.taxable,
    cnpsSubject: item.cnpsSubject,
    active: item.active,
  }));
  const isNonImposableLine = (line: { code: string; label: string; section: string; rubrique?: string | null }) =>
    payslipLineIsNonImposable(line, planItems);
  const visibleNonImposableLines = payslip.lines.filter(
    (line) => isNonImposableLine(line) && nonImposableLineVisible(line.amount.toString()),
  );
  const isExceptionalLine = (line: { label: string; rubrique?: string | null; manual?: boolean | null }) =>
    payslipLineInExceptionalRubrique(line, payslip.type);
  const showExceptional =
    payslip.type === "CONGES" || payslip.lines.some((line) => isExceptionalLine(line));
  const visibleLines = payslip.lines.filter((line) => payslipLineShownOnBulletin(line, payslip.type));
  const salaryLine =
    payslip.type === "GRATIFICATION"
      ? undefined
      : (payslip.lines.find((line) => line.section === "EARNING" && isBaseSalaryPayslipLine(line)) ??
        payslip.lines.find((line) => line.section === "EARNING" && isHourlyBaseSalaryLine(line)));

  // Keep hidden lines in the editor payload so saving an added line cannot delete them.
  const editLines = payslip.lines.map((l) => ({
    id: l.id,
    code: l.code,
    label: l.label,
    section: l.section,
    base: l.base?.toString() ?? "",
    rate: l.rate?.toString() ?? "",
    quantity:
      l.quantity?.toString() ??
      (payslip.type === "GRATIFICATION" && isGratificationPayrollItem(l) && computedNombre !== null
        ? String(computedNombre)
        : ""),
    amount: l.amount.toString(),
    formula: l.formula?.trim() || "",
    note: l.note ?? "",
    manual: l.manual,
    rubrique: l.rubrique,
  }));

  return (
    <>
      <PageHeader
        title={`${snapshot.lastName} ${snapshot.firstName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {payslip.type === "CONGES"
              ? "Bulletin de paie - Congé"
              : payslip.type === "EMPLOYER"
                ? "Bulletin Employer"
                : payslip.type === "GRATIFICATION"
                  ? "BULLETIN DE PAIE- Gratification"
                  : `Bulletin ${periodLabel(payslip.period.year, payslip.period.month)}`}
            {payslip.type === "CONGES" || payslip.type === "EMPLOYER" || payslip.type === "GRATIFICATION"
              ? ` · ${periodLabel(payslip.period.year, payslip.period.month)}`
              : ""}{" "}
            · matricule {snapshot.matricule}
            <Badge tone={payslipTypeTone(payslip.type)}>
              {payslip.type === "CONGES"
                ? "Bulletin de paie - Congé"
                : payslip.type === "GRATIFICATION"
                  ? "BULLETIN DE PAIE- Gratification"
                  : PAYSLIP_TYPES[payslip.type]}
            </Badge>
            {snapshot.position ? <Badge>{snapshot.position}</Badge> : null}
            <Badge tone={PERIOD_STATUS[payslip.period.status].tone}>
              {PERIOD_STATUS[payslip.period.status].label}
            </Badge>
            {manuallyEdited ? <Badge tone="warning">Modifié manuellement</Badge> : null}
          </span>
        }
        actions={
          <>
            <Link href={`${payrollBase}/${periodId}`} className={buttonVariants({ variant: "outline" })}>
              Retour
            </Link>
            {session.permissions.has("export:read") ? (
              <a href={`/api/payslips/${payslip.id}/pdf`} className={buttonVariants()}>
                <FileDown className="size-4" aria-hidden /> PDF
              </a>
            ) : null}
          </>
        }
      />

      {warnings
        .filter((w) => w.code !== NON_IMPOSABLE_READY && w.message.trim())
        .map((w) => (
        <Notice key={w.code} tone="warning" className="mb-3">
          {w.message}
        </Notice>
      ))}

      {canEdit && !manuallyEdited ? (
        <Notice tone="info" className="mb-3">
          Vous pouvez modifier les montants de ce bulletin. La période clôturée restera verrouillée.
        </Notice>
      ) : null}

      {payslip.period.status === "CLOSED" ? (
        <Notice tone="warning" className="mb-3">
          Période clôturée : ce bulletin n&apos;est plus modifiable.
        </Notice>
      ) : null}

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Salaire brut" value={formatFcfa(payslip.gross)} hint="FCFA" />
        <Stat label="Cotisations salariales" value={formatFcfa(payslip.employeeContributions)} hint="FCFA" />
        <Stat label="ITS" value={formatFcfa(payslip.its)} hint="FCFA" />
        <Stat label="Net à payer" value={formatFcfa(payslip.netPay)} hint="FCFA" />
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat
          label="Congés acquis"
          value={formatNumber(leave.accrued)}
          hint="jours ouvrables depuis l'embauche"
        />
        <Stat label="Congés pris" value={formatNumber(leave.taken)} hint="jours" />
        <Stat
          label="Congés restants"
          value={formatNumber(leave.remaining)}
          hint={
            leave.periods.length > 0
              ? leave.periods
                  .map((period) => `du ${formatLeaveDay(period.start)} au ${formatLeaveDay(period.end)}`)
                  .join(" · ")
              : "acquis − pris"
          }
        />
      </div>

      {canEdit && payslip.type === "GRATIFICATION" && gratificationLine ? (
        <GratificationRecalcForm
          key={`${gratificationLine.id}-${gratificationLine.base?.toString() ?? ""}-${gratificationLine.rate?.toString() ?? ""}-${gratificationLine.quantity?.toString() ?? computedNombre ?? ""}`}
          payslipId={payslip.id}
          base={gratificationLine.base?.toString() ?? contractSalary?.toString() ?? ""}
          rate={gratificationLine.rate?.toString() ?? ""}
          nombre={gratificationLine.quantity?.toString() ?? (computedNombre !== null ? String(computedNombre) : "")}
          leaveReturnLabel={leaveReturnIso ? formatDate(leaveReturnIso) : "non renseignée"}
        />
      ) : null}

      {canEdit && salaryLine ? (
        <SalaryRecalcForm
          key={`${salaryLine.id}-${salaryLine.base?.toString() ?? ""}-${salaryLine.rate?.toString() ?? ""}`}
          payslipId={payslip.id}
          {...salaryRecalcDefaults({
            base: salaryLine.base?.toString() ?? null,
            rate: salaryLine.rate?.toString() ?? null,
            amount: salaryLine.amount.toString(),
          })}
        />
      ) : null}

      <Card>
        <CardHeader
          title="Détail du calcul"
          description={
            canEdit
              ? "Montant calculé automatiquement (formule conservée). Enregistrez pour la garder sur toutes vos sociétés."
              : "Chaque ligne conserve sa base, son taux, sa formule et son montant."
          }
        />
        {canEdit ? (
          <PayslipEditForm
            key={`${payslip.id}-${payslip.lines.map((l) => `${l.id}:${l.amount}`).join("|")}`}
            payslipId={payslip.id}
            lines={editLines}
            planItems={planItems}
            payslipType={payslip.type}
            formulasByCode={Object.fromEntries(formulaByCode)}
          />
        ) : (
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <Th>N°</Th>
                  <Th>Libellé</Th>
                  {payslip.type === "GRATIFICATION" ? <Th className="text-right">Nombre</Th> : null}
                  <Th className="text-right">Base</Th>
                  <Th className="text-right">Taux / unité</Th>
                  <Th>Formule</Th>
                  <Th className="text-right">Montant</Th>
                  <Th>Détail</Th>
                </tr>
              </thead>
              <tbody>
                {ORDER.map((section) => {
                  const lines = visibleLines.filter(
                    (l) =>
                      l.section === section &&
                      !isNonImposableLine(l) &&
                      !isExceptionalLine(l),
                  );
                  const exceptional =
                    section === "EARNING" && showExceptional
                      ? visibleLines.filter(isExceptionalLine)
                      : [];
                  if (lines.length === 0 && !(section === "EARNING" && showExceptional)) return null;
                  return (
                    <Fragment key={section}>
                      {lines.length > 0 ? (
                        <SectionRows
                          title={LINE_SECTIONS[section]}
                          muted={section.startsWith("EMPLOYER")}
                          colSpan={payslip.type === "GRATIFICATION" ? 8 : 7}
                        >
                          {lines.map((l) => (
                            <Tr
                              key={l.id}
                              className={section.startsWith("EMPLOYER") ? "text-muted-foreground" : undefined}
                            >
                              <Td className="font-mono text-xs">{l.code}</Td>
                              <Td>{l.label}</Td>
                              {payslip.type === "GRATIFICATION" ? (
                                <Td className="num">{l.quantity ? formatNumber(l.quantity) : ""}</Td>
                              ) : null}
                              <Td className="num">{l.base ? formatNumber(l.base) : ""}</Td>
                              <Td className="num">{l.rate ? formatNumber(l.rate) : ""}</Td>
                              <Td className="font-mono text-xs text-muted-foreground">
                                {l.formula?.trim() || "—"}
                              </Td>
                              <Td className="num font-medium">{formatFcfa(l.amount)}</Td>
                              <Td className="text-xs text-muted-foreground">{l.note ?? ""}</Td>
                            </Tr>
                          ))}
                        </SectionRows>
                      ) : null}
                      {section === "EARNING" && showExceptional ? (
                        <SectionRows title="Exceptionnelle" colSpan={payslip.type === "GRATIFICATION" ? 8 : 7}>
                          {exceptional.length === 0 ? (
                            <Tr>
                              <Td colSpan={payslip.type === "GRATIFICATION" ? 8 : 7} className="text-sm text-muted-foreground">
                                Aucune ligne exceptionnelle.
                              </Td>
                            </Tr>
                          ) : (
                            exceptional.map((l) => (
                              <Tr key={l.id}>
                                <Td className="font-mono text-xs">{l.code}</Td>
                                <Td>{l.label}</Td>
                                {payslip.type === "GRATIFICATION" ? (
                                  <Td className="num">{l.quantity ? formatNumber(l.quantity) : ""}</Td>
                                ) : null}
                                <Td className="num">{l.base ? formatNumber(l.base) : ""}</Td>
                                <Td className="num">{l.rate ? formatNumber(l.rate) : ""}</Td>
                                <Td className="font-mono text-xs text-muted-foreground">
                                  {l.formula?.trim() || "—"}
                                </Td>
                                <Td className="num font-medium">{formatFcfa(l.amount)}</Td>
                                <Td className="text-xs text-muted-foreground">{l.note ?? ""}</Td>
                              </Tr>
                            ))
                          )}
                        </SectionRows>
                      ) : null}
                    </Fragment>
                  );
                })}
                {visibleNonImposableLines.length > 0 ? (
                  <SectionRows title="Non imposable" colSpan={payslip.type === "GRATIFICATION" ? 8 : 7}>
                    {visibleNonImposableLines.map((l) => (
                      <Tr key={l.id}>
                        <Td className="font-mono text-xs">{l.code}</Td>
                        <Td>{l.label}</Td>
                        {payslip.type === "GRATIFICATION" ? (
                          <Td className="num">{l.quantity ? formatNumber(l.quantity) : ""}</Td>
                        ) : null}
                        <Td className="num">{l.base ? formatNumber(l.base) : ""}</Td>
                        <Td className="num">{l.rate ? formatNumber(l.rate) : ""}</Td>
                        <Td className="font-mono text-xs text-muted-foreground">
                          {l.formula?.trim() || "—"}
                        </Td>
                        <Td className="num font-medium">{formatFcfa(l.amount)}</Td>
                        <Td className="text-xs text-muted-foreground">{l.note ?? ""}</Td>
                      </Tr>
                    ))}
                  </SectionRows>
                ) : null}
              </tbody>
              <tfoot>
                <tr className="bg-muted/60 font-semibold">
                  <Td colSpan={payslip.type === "GRATIFICATION" ? 6 : 5}>Net à payer</Td>
                  <Td className="num">{formatFcfa(payslip.netPay, true)}</Td>
                  <Td />
                </tr>
                <tr className="text-muted-foreground">
                  <Td colSpan={payslip.type === "GRATIFICATION" ? 6 : 5}>Coût total employeur</Td>
                  <Td className="num">{formatFcfa(payslip.employerCost, true)}</Td>
                  <Td />
                </tr>
              </tfoot>
            </Table>
          </TableWrap>
        )}
      </Card>

      {replay && !manuallyEdited ? (
        <Card className="mt-6">
          <CardHeader
            title="Explication de l'ITS"
            description={`Assiette : ${formatFcfa(replay.totals.itsBase)} FCFA (brut imposable après abattement).`}
            action={
              <Badge tone={identical ? "success" : "danger"}>
                {identical ? "Recalcul identique" : "Écart au recalcul"}
              </Badge>
            }
          />
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <Th>Tranche</Th>
                  <Th className="text-right">Base</Th>
                  <Th className="text-right">Taux</Th>
                  <Th className="text-right">Impôt</Th>
                </tr>
              </thead>
              <tbody>
                {replay.itsBreakdown.map((s, i) => (
                  <Tr key={i}>
                    <Td>
                      {formatFcfa(s.from)} → {s.to ? formatFcfa(s.to) : "∞"}
                    </Td>
                    <Td className="num">{formatFcfa(s.base)}</Td>
                    <Td className="num">{formatNumber(s.rate.mul(100))} %</Td>
                    <Td className="num">{formatFcfa(s.amount)}</Td>
                  </Tr>
                ))}
                <Tr>
                  <Td colSpan={3} className="text-muted-foreground">
                    Réduction pour charges de famille ({snapshot.taxParts} part(s))
                  </Td>
                  <Td className="num">− {formatFcfa(replay.itsFamilyReduction)}</Td>
                </Tr>
              </tbody>
            </Table>
          </TableWrap>
          {!identical ? (
            <p className="px-5 py-3 text-sm text-destructive">
              Le recalcul avec les paramètres actuels diffère du bulletin enregistré (net{" "}
              {formatFcfa(replay.totals.netPay)}). Les paramètres légaux ont probablement été
              modifiés depuis le calcul.
            </p>
          ) : null}
        </Card>
      ) : manuallyEdited ? (
        <Notice tone="info" className="mt-6">
          Ce bulletin a été modifié manuellement : le rejeu du moteur n&apos;est plus la référence
          des montants affichés.
        </Notice>
      ) : replayError ? (
        <Notice tone="warning" className="mt-6">
          Rejeu du calcul indisponible : {replayError}
        </Notice>
      ) : null}
    </>
  );
}

function SectionRows({
  title,
  muted,
  colSpan = 7,
  children,
}: {
  title: string;
  muted?: boolean;
  colSpan?: number;
  children: React.ReactNode;
}) {
  return (
    <>
      <tr>
        <td
          colSpan={colSpan}
          className={`border-b border-border bg-muted/40 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide ${muted ? "text-muted-foreground" : "text-primary"}`}
        >
          {title}
        </td>
      </tr>
      {children}
    </>
  );
}
