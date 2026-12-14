import Link from "next/link";
import { GestionnaireCompanyBar } from "@/components/org/gestionnaire-company-bar";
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
import { openPeriod } from "./actions";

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
                </tr>
              </thead>
              <tbody>
                {periods.map((p) => {
                  const s = sums.get(p.id);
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
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </Card>
    </>
  );
}
