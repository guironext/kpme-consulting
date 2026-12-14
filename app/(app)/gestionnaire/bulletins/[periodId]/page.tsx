import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileDown } from "lucide-react";
import { createEmployeeBulletin } from "@/app/(app)/payroll/actions";
import { GestionnaireCompanyBar } from "@/components/org/gestionnaire-company-bar";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/form";
import { EmptyState, PageHeader, Stat } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { pathsFor } from "@/lib/auth/app-paths";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db } from "@/lib/db";
import { formatFcfa, periodLabel } from "@/lib/format";
import { PERIOD_STATUS } from "@/lib/labels";
import { periodBounds } from "@/lib/payroll/service";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Bulletins du cycle" };

export default async function GestionnairePeriodBulletinsPage({
  params,
}: {
  params: Promise<{ periodId: string }>;
}) {
  const { periodId } = await params;
  const session = await requireRoleHome("PAYROLL_MANAGER");
  const paths = pathsFor(session.role);
  const canExport = session.permissions.has("export:read");
  const canCreate = session.permissions.has("payroll:calculate");

  const period = await db.payrollPeriod.findFirst({
    where: { id: periodId, organizationId: session.organizationId },
  });
  if (!period) notFound();

  const { start, end } = periodBounds(period.year, period.month);
  const startDate = new Date(`${start}T00:00:00.000Z`);
  const endDate = new Date(`${end}T00:00:00.000Z`);
  const locked = period.status === "VALIDATED" || period.status === "CLOSED";

  const [payslips, employees] = await Promise.all([
    db.payslip.findMany({
      where: { periodId, organizationId: session.organizationId, sequence: 0 },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, matricule: true } },
      },
      orderBy: { employee: { lastName: "asc" } },
    }),
    db.employee.findMany({
      where: {
        organizationId: session.organizationId,
        status: { not: "LEFT" },
        hireDate: { lte: endDate },
        OR: [{ exitDate: null }, { exitDate: { gte: startDate } }],
        contracts: {
          some: {
            organizationId: session.organizationId,
            startDate: { lte: endDate },
            OR: [{ endDate: null }, { endDate: { gte: startDate } }],
          },
        },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: { id: true, firstName: true, lastName: true, matricule: true },
    }),
  ]);

  const withBulletin = new Set(payslips.map((p) => p.employeeId));
  const sum = (f: (p: (typeof payslips)[number]) => unknown) =>
    payslips.reduce((acc, p) => acc + Number(f(p)), 0);

  return (
    <div className="theme-light -mx-4 -my-6 min-h-[calc(100vh-3.5rem)] bg-white md:-mx-8 md:-my-8">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-8 md:py-10">
        <PageHeader
          title={`Bulletins — ${periodLabel(period.year, period.month)}`}
          description={
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone={PERIOD_STATUS[period.status].tone}>{PERIOD_STATUS[period.status].label}</Badge>
              {session.organizationName} · {payslips.length} bulletin(s)
            </span>
          }
          actions={
            <>
              <GestionnaireCompanyBar session={session} />
              <Link href={paths.payslips} className={buttonVariants({ variant: "outline" })}>
                <ArrowLeft className="size-4" aria-hidden /> Tous les cycles
              </Link>
              {canExport && payslips.length > 0 ? (
                <a href={`/api/payroll/${periodId}/payslips`} className={buttonVariants({ variant: "outline" })}>
                  <FileDown className="size-4" aria-hidden /> PDF lot
                </a>
              ) : null}
              <Link href={`${paths.payroll}/${periodId}`} className={buttonVariants()}>
                Ouvrir le cycle
              </Link>
            </>
          }
        />

        {canCreate ? (
          <Card className="border-[#e8ecea] bg-white shadow-none">
            <CardHeader
              title="Créer un bulletin"
              description={
                locked
                  ? "Période validée ou clôturée : dévalidez-la pour créer ou recalculer un bulletin."
                  : `Uniquement les salariés de « ${session.organizationName} » avec un contrat actif sur ce cycle.`
              }
            />
            <CardBody>
              {locked ? (
                <p className="text-sm text-[#5b6b64]">
                  Statut actuel : {PERIOD_STATUS[period.status].label}.
                </p>
              ) : employees.length === 0 ? (
                <p className="text-sm text-[#5b6b64]">
                  Aucun salarié de cette société avec contrat actif sur la période.{" "}
                  <Link href={paths.employees} className="font-medium text-primary hover:underline">
                    Gérer les salariés
                  </Link>
                </p>
              ) : (
                <ActionForm
                  action={createEmployeeBulletin.bind(null, periodId)}
                  className="flex flex-wrap items-end gap-3"
                >
                  <Field
                    label={`Salarié de ${session.organizationName} *`}
                    name="employeeId"
                    className="min-w-[16rem] flex-1"
                  >
                    <Select id="employeeId" name="employeeId" required defaultValue="" className="max-w-md">
                      <option value="" disabled>
                        Sélectionner un salarié de la société…
                      </option>
                      {employees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.lastName} {e.firstName} ({e.matricule})
                          {withBulletin.has(e.id) ? " — déjà calculé" : ""}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <SubmitButton pendingLabel="Calcul…">Créer le bulletin</SubmitButton>
                </ActionForm>
              )}
            </CardBody>
          </Card>
        ) : null}

        {payslips.length === 0 ? (
          <Card className="border-[#e8ecea] bg-white shadow-none">
            <EmptyState
              title="Aucun bulletin sur ce cycle"
              description="Sélectionnez un salarié ci-dessus, ou calculez toute la paie depuis le cycle."
              action={
                <Link href={`${paths.payroll}/${periodId}`} className={buttonVariants()}>
                  Aller au cycle
                </Link>
              }
            />
          </Card>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="Bulletins" value={payslips.length} />
              <Stat label="Brut total" value={formatFcfa(sum((p) => p.gross))} hint="FCFA" />
              <Stat label="Net à payer" value={formatFcfa(sum((p) => p.netPay))} hint="FCFA" />
              <Stat label="Coût employeur" value={formatFcfa(sum((p) => p.employerCost))} hint="FCFA" />
            </div>

            <Card className="border-[#e8ecea] bg-white shadow-none">
              <CardHeader title="Bulletins du cycle" description="Cliquez un salarié pour ouvrir le détail." />
              <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <Th>Matricule</Th>
                      <Th>Salarié</Th>
                      <Th>N°</Th>
                      <Th className="text-right">Brut</Th>
                      <Th className="text-right">Cotis. salar.</Th>
                      <Th className="text-right">ITS</Th>
                      <Th className="text-right">Net à payer</Th>
                      <Th />
                    </tr>
                  </thead>
                  <tbody>
                    {payslips.map((p) => (
                      <Tr key={p.id}>
                        <Td className="font-mono text-xs">{p.employee.matricule}</Td>
                        <Td>
                          <Link
                            href={`${paths.payroll}/${periodId}/payslips/${p.id}`}
                            className="font-medium text-primary hover:underline"
                          >
                            {p.employee.lastName} {p.employee.firstName}
                          </Link>
                        </Td>
                        <Td className="font-mono text-xs">{p.number}</Td>
                        <Td className="num">{formatFcfa(p.gross)}</Td>
                        <Td className="num">{formatFcfa(p.employeeContributions)}</Td>
                        <Td className="num">{formatFcfa(p.its)}</Td>
                        <Td className="num font-semibold">{formatFcfa(p.netPay)}</Td>
                        <Td className="text-right">
                          {canExport ? (
                            <a href={`/api/payslips/${p.id}/pdf`} className="text-primary hover:underline">
                              PDF
                            </a>
                          ) : null}
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
