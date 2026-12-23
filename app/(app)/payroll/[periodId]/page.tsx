import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, FileDown, Grid3x3, FileSpreadsheet, Trash2 } from "lucide-react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Notice, PageHeader, Stat } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { pathsFor } from "@/lib/auth/app-paths";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateTime, formatFcfa, periodLabel } from "@/lib/format";
import { PAYSLIP_TYPES, payslipTypeTone, PERIOD_STATUS } from "@/lib/labels";
import { calculateAction, closePeriodAction, deletePeriodEmployee, reopenPeriodAction, validatePeriodAction } from "../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Période de paie" };

export default async function PeriodPage({ params }: { params: Promise<{ periodId: string }> }) {
  const { periodId } = await params;
  const session = await requirePagePermission("payroll:read");
  const has = (p: Parameters<typeof session.permissions.has>[0]) => session.permissions.has(p);
  const payrollBase = pathsFor(session.role).payroll;

  const period = await db.payrollPeriod.findFirst({ where: { id: periodId, organizationId: session.organizationId } });
  if (!period) notFound();

  const { ensurePeriodNationalContribution } = await import("@/lib/payroll/national-contribution");
  await ensurePeriodNationalContribution(session.organizationId, periodId);

  const [payslips, alerts, variableCount] = await Promise.all([
    db.payslip.findMany({
      where: { periodId, organizationId: session.organizationId, sequence: 0 },
      include: { employee: { select: { id: true, firstName: true, lastName: true, matricule: true } } },
      orderBy: [{ employee: { lastName: "asc" } }, { type: "asc" }],
    }),
    db.payrollAlert.findMany({ where: { periodId, organizationId: session.organizationId }, orderBy: [{ severity: "asc" }, { createdAt: "asc" }] }),
    db.payrollVariable.count({ where: { periodId, organizationId: session.organizationId } }),
  ]);

  const sum = (f: (p: (typeof payslips)[number]) => unknown) => payslips.reduce((acc, p) => acc + Number(f(p)), 0);
  const status = PERIOD_STATUS[period.status];
  const errors = alerts.filter((a) => a.severity === "ERROR");
  const warnings = alerts.filter((a) => a.severity === "WARNING");
  const closed = period.status === "CLOSED";
  const canRemoveEmployee = has("payroll:calculate") && !closed && period.status !== "VALIDATED";
  const showEmployeeAction = has("payroll:calculate");

  return (
    <>
      <PageHeader
        title={`Paie de ${periodLabel(period.year, period.month)}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={status.tone}>{status.label}</Badge>
            {period.calculatedAt ? `Calculée le ${formatDateTime(period.calculatedAt)}` : "Pas encore calculée"}
          </span>
        }
        actions={
          <>
            {has("variables:write") || has("payroll:read") ? (
              <Link href={`${payrollBase}/${periodId}/variables`} className={buttonVariants({ variant: "outline" })}>
                <Grid3x3 className="size-4" aria-hidden /> Variables
              </Link>
            ) : null}
            {payslips.length > 0 ? (
              <>
                <Link href={`${payrollBase}/${periodId}/livre`} className={buttonVariants({ variant: "outline" })}>
                  <BookOpen className="size-4" aria-hidden /> Livre de paie
                </Link>
                {has("export:read") ? (
                  <>
                    <a href={`/api/payroll/${periodId}/payslips`} className={buttonVariants({ variant: "outline" })}>
                      <FileDown className="size-4" aria-hidden /> Bulletins PDF
                    </a>
                    <a href={`/api/payroll/${periodId}/livre`} className={buttonVariants({ variant: "outline" })}>
                      <FileSpreadsheet className="size-4" aria-hidden /> Excel
                    </a>
                  </>
                ) : null}
              </>
            ) : null}
          </>
        }
      />

      {/* Workflow --------------------------------------------------------- */}
      <Card className="mb-6">
        <CardHeader title="Workflow" description="Chaque étape est tracée dans le journal d'audit. Une période clôturée est verrouillée en base de données." />
        <div className="flex flex-wrap items-start gap-6 p-5">
          {!closed && has("payroll:calculate") && period.status !== "VALIDATED" ? (
            <ActionButton action={calculateAction.bind(null, periodId)}>
              {period.status === "OPEN" && payslips.length === 0 ? "Calculer la paie" : "Recalculer la paie"}
            </ActionButton>
          ) : null}
          {period.status === "CALCULATED" && has("payroll:validate") ? (
            <ActionButton action={validatePeriodAction.bind(null, periodId)} variant="secondary" confirm="Valider la paie de cette période ?">
              Valider
            </ActionButton>
          ) : null}
          {period.status === "VALIDATED" && has("payroll:validate") ? (
            <ActionButton action={reopenPeriodAction.bind(null, periodId)} variant="outline" confirm="Dévalider la période pour la modifier ?">
              Dévalider
            </ActionButton>
          ) : null}
          {period.status === "VALIDATED" && has("payroll:close") ? (
            <ActionButton
              action={closePeriodAction.bind(null, periodId)}
              confirm="Clôturer définitivement cette période ? Plus aucune modification ne sera possible (correction par rectificatif)."
            >
              Clôturer
            </ActionButton>
          ) : null}
          {closed ? <p className="text-sm text-muted-foreground">Période clôturée le {formatDateTime(period.closedAt)} — verrouillée.</p> : null}
        </div>
      </Card>

      {period.status === "OPEN" && payslips.length > 0 ? (
        <Notice tone="warning" title="Calcul obsolète" className="mb-6">
          Les variables ont été modifiées depuis le dernier calcul : relancez le calcul avant de valider.
        </Notice>
      ) : null}

      {/* Controls --------------------------------------------------------- */}
      {alerts.length > 0 ? (
        <Card className="mb-6">
          <CardHeader title="Contrôles automatiques" description={`${errors.length} bloquant(s), ${warnings.length} avertissement(s).`} />
          <ul className="divide-y divide-border">
            {alerts.map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-5 py-2.5 text-sm">
                <Badge tone={a.severity === "ERROR" ? "danger" : "warning"}>{a.severity === "ERROR" ? "Bloquant" : "Attention"}</Badge>
                <span>{a.message}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : payslips.length > 0 ? (
        <Notice tone="success" className="mb-6">Aucun contrôle en anomalie.</Notice>
      ) : null}

      {/* Totals ------------------------------------------------------------ */}
      {payslips.length > 0 ? (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Bulletins" value={payslips.length} hint={`${variableCount} variable(s) saisie(s)`} />
            <Stat label="Brut total" value={formatFcfa(sum((p) => p.gross))} hint="FCFA" />
            <Stat label="Net à payer" value={formatFcfa(sum((p) => p.netPay))} hint="FCFA" />
            <Stat label="Coût employeur" value={formatFcfa(sum((p) => p.employerCost))} hint="FCFA" />
          </div>

          <Card>
            <CardHeader title="Bulletins" />
            <TableWrap>
              <Table>
                <thead>
                  <tr>
                    <Th>Salarié</Th>
                    <Th>Type</Th>
                    <Th className="text-right">Brut</Th>
                    <Th className="text-right">Cotis. salar.</Th>
                    <Th className="text-right">ITS</Th>
                    <Th className="text-right">Retenues</Th>
                    <Th className="text-right">Net à payer</Th>
                    <Th />
                    {showEmployeeAction ? <Th className="text-right">Action</Th> : null}
                  </tr>
                </thead>
                <tbody>
                  {payslips.map((p) => (
                    <Tr key={p.id}>
                      <Td>
                        <Link href={`${payrollBase}/${periodId}/payslips/${p.id}`} className="font-medium text-primary hover:underline">
                          {p.employee.lastName} {p.employee.firstName}
                        </Link>
                        <span className="ml-2 font-mono text-xs text-muted-foreground">{p.employee.matricule}</span>
                      </Td>
                      <Td>
                        <Badge tone={payslipTypeTone(p.type)}>
                          {PAYSLIP_TYPES[p.type]}
                        </Badge>
                      </Td>
                      <Td className="num">{formatFcfa(p.gross)}</Td>
                      <Td className="num">{formatFcfa(p.employeeContributions)}</Td>
                      <Td className="num">{formatFcfa(p.its)}</Td>
                      <Td className="num">{formatFcfa(p.deductions)}</Td>
                      <Td className="num font-semibold">{formatFcfa(p.netPay)}</Td>
                      <Td className="text-right">
                        {has("export:read") ? (
                          <a href={`/api/payslips/${p.id}/pdf`} className="text-primary hover:underline">PDF</a>
                        ) : null}
                      </Td>
                      {showEmployeeAction ? (
                        <Td className="text-right">
                          {canRemoveEmployee ? (
                            <ActionButton
                              action={deletePeriodEmployee.bind(null, periodId, p.employee.id)}
                              variant="ghost"
                              size="icon"
                              confirm={`Retirer ${p.employee.lastName} ${p.employee.firstName} de cette période ? Tous ses bulletins de ce cycle seront supprimés.`}
                            >
                              <Trash2 className="size-4 text-destructive" aria-hidden />
                              <span className="sr-only">
                                Retirer {p.employee.lastName} {p.employee.firstName} de cette période
                              </span>
                            </ActionButton>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </Td>
                      ) : null}
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          </Card>
        </>
      ) : null}
    </>
  );
}
