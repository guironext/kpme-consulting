import Link from "next/link";
import { Trash2 } from "lucide-react";
import { GestionnaireCompanyBar } from "@/components/org/gestionnaire-company-bar";
import { ActionButton } from "@/components/ui/action-button";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { pathsFor } from "@/lib/auth/app-paths";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDateTime, formatFcfa, monthName, periodLabel } from "@/lib/format";
import { PERIOD_STATUS } from "@/lib/labels";
import { deletePeriod, deletePeriodEmployee, openPeriod } from "./actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Cycle de paie" };

export default async function PayrollPage() {
  const session = await requirePagePermission("payroll:read");
  const canOpen = session.permissions.has("payroll:calculate");
  const payrollBase = pathsFor(session.role).payroll;

  const periods = await db.payrollPeriod.findMany({
    where: { organizationId: session.organizationId },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    include: { _count: { select: { payslips: true } } },
  });
  const totals = await db.payslip.groupBy({
    by: ["periodId"],
    where: { organizationId: session.organizationId },
    _sum: { gross: true, netPay: true },
  });
  const sums = new Map(totals.map((t) => [t.periodId, t._sum]));

  const payslips = await db.payslip.findMany({
    where: { organizationId: session.organizationId, sequence: 0 },
    include: { employee: { select: { id: true, firstName: true, lastName: true, matricule: true } } },
    orderBy: [{ employee: { lastName: "asc" } }, { employee: { firstName: "asc" } }],
  });
  const employeesByPeriod = new Map<string, Array<{ id: string; firstName: string; lastName: string; matricule: string; slips: number }>>();
  for (const slip of payslips) {
    const list = employeesByPeriod.get(slip.periodId) ?? [];
    const existing = list.find((row) => row.id === slip.employee.id);
    if (existing) existing.slips += 1;
    else {
      list.push({
        id: slip.employee.id,
        firstName: slip.employee.firstName,
        lastName: slip.employee.lastName,
        matricule: slip.employee.matricule,
        slips: 1,
      });
    }
    employeesByPeriod.set(slip.periodId, list);
  }

  const last = periods[0];
  const next = last ? (last.month === 12 ? { year: last.year + 1, month: 1 } : { year: last.year, month: last.month + 1 }) : { year: new Date().getUTCFullYear(), month: new Date().getUTCMonth() + 1 };

  return (
    <>
      <PageHeader
        title="Cycle de paie"
        description={`Ouverture → saisie → calcul → contrôle → validation → clôture · ${session.organizationName}`}
        actions={<GestionnaireCompanyBar session={session} />}
      />

      {canOpen ? (
        <Card className="mb-6">
          <CardHeader title="Ouvrir une période" />
          <CardBody>
            <ActionForm action={openPeriod} className="flex flex-wrap items-end gap-3">
              <Field label="Mois" name="month">
                <Select id="month" name="month" defaultValue={String(next.month)} className="w-40">
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i + 1} value={i + 1}>{monthName(i + 1)}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Année" name="year">
                <Input id="year" name="year" type="number" defaultValue={next.year} className="w-28" min={2000} max={2100} />
              </Field>
              <SubmitButton pendingLabel="Ouverture…">Ouvrir la période</SubmitButton>
            </ActionForm>
          </CardBody>
        </Card>
      ) : null}

      <Card>
        {periods.length === 0 ? (
          <EmptyState title="Aucune période" description="Ouvrez votre première période de paie pour commencer la saisie." />
        ) : (
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <Th>Période</Th><Th>Statut</Th><Th className="text-right">Bulletins</Th>
                  <Th className="text-right">Brut total</Th><Th className="text-right">Net total</Th><Th>Dernier calcul</Th>
                  {canOpen ? <Th className="text-right">Action</Th> : null}
                </tr>
              </thead>
              <tbody>
                {periods.map((p) => {
                  const s = sums.get(p.id);
                  const canDeletePeriod = canOpen && p.status !== "CLOSED";
                  return (
                    <Tr key={p.id}>
                      <Td>
                        <Link href={`${payrollBase}/${p.id}`} className="font-medium text-primary hover:underline">
                          {periodLabel(p.year, p.month)}
                        </Link>
                      </Td>
                      <Td><Badge tone={PERIOD_STATUS[p.status].tone}>{PERIOD_STATUS[p.status].label}</Badge></Td>
                      <Td className="num">{p._count.payslips}</Td>
                      <Td className="num">{formatFcfa(s?.gross)}</Td>
                      <Td className="num font-medium">{formatFcfa(s?.netPay)}</Td>
                      <Td className="text-muted-foreground">{formatDateTime(p.calculatedAt)}</Td>
                      {canOpen ? (
                        <Td className="text-right">
                          {canDeletePeriod ? (
                            <ActionButton
                              action={deletePeriod.bind(null, p.id)}
                              variant="ghost"
                              size="icon"
                              confirm={`Supprimer toute la période ${periodLabel(p.year, p.month)} ? Les bulletins, variables et contrôles de ce cycle seront effacés.`}
                            >
                              <Trash2 className="size-4 text-destructive" aria-hidden />
                              <span className="sr-only">Supprimer la période {periodLabel(p.year, p.month)}</span>
                            </ActionButton>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </Td>
                      ) : null}
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </Card>

      {periods.map((p) => {
        const employees = employeesByPeriod.get(p.id) ?? [];
        if (employees.length === 0) return null;
        const canRemoveEmployee = canOpen && p.status !== "CLOSED" && p.status !== "VALIDATED";
        return (
          <Card key={p.id} className="mt-6">
            <CardHeader
              title={`Salariés — ${periodLabel(p.year, p.month)}`}
              description="Retirez un salarié de cette période avec l'icône poubelle."
            />
            <TableWrap>
              <Table>
                <thead>
                  <tr>
                    <Th>Salarié</Th>
                    <Th>Matricule</Th>
                    <Th className="text-right">Bulletins</Th>
                    <Th className="text-right">Action</Th>
                  </tr>
                </thead>
                <tbody>
                  {employees.map((employee) => (
                    <Tr key={employee.id}>
                      <Td>
                        <Link href={`${payrollBase}/${p.id}`} className="font-medium text-primary hover:underline">
                          {employee.lastName} {employee.firstName}
                        </Link>
                      </Td>
                      <Td className="font-mono text-xs">{employee.matricule}</Td>
                      <Td className="num">{employee.slips}</Td>
                      <Td className="text-right">
                        {canRemoveEmployee ? (
                          <ActionButton
                            action={deletePeriodEmployee.bind(null, p.id, employee.id)}
                            variant="ghost"
                            size="icon"
                            confirm={`Retirer ${employee.lastName} ${employee.firstName} de ${periodLabel(p.year, p.month)} ? Tous ses bulletins de ce cycle seront supprimés.`}
                          >
                            <Trash2 className="size-4 text-destructive" aria-hidden />
                            <span className="sr-only">
                              Retirer {employee.lastName} {employee.firstName} de {periodLabel(p.year, p.month)}
                            </span>
                          </ActionButton>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          </Card>
        );
      })}
    </>
  );
}
