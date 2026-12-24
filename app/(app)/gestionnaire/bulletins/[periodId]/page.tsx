import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileDown, Trash2 } from "lucide-react";
import { createEmployeeBulletin, deletePeriodEmployee } from "@/app/(app)/payroll/actions";
import { ActionButton } from "@/components/ui/action-button";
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
import { db, withDbRetry } from "@/lib/db";
import { formatFcfa, periodLabel } from "@/lib/format";
import { PAYSLIP_TYPES, payslipTypeTone, PERIOD_STATUS } from "@/lib/labels";
import { ensurePeriodNationalContribution } from "@/lib/payroll/national-contribution";
import { periodBounds } from "@/lib/payroll/service";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Bulletins du cycle" };

const CREATE_TYPES = ["NORMAL", "CONGES", "GRATIFICATION", "EMPLOYER"] as const;

export default async function GestionnairePeriodBulletinsPage({
  params,
}: {
  params: Promise<{ periodId: string }>;
}) {
  return withDbRetry(() => loadGestionnairePeriodBulletinsPage(params));
}

async function loadGestionnairePeriodBulletinsPage(params: Promise<{ periodId: string }>) {
  const { periodId } = await params;
  const session = await requireRoleHome("PAYROLL_MANAGER");
  const paths = pathsFor(session.role);
  const canExport = session.permissions.has("export:read");
  const canCreate = session.permissions.has("payroll:calculate");

  const period = await db.payrollPeriod.findFirst({
    where: { id: periodId, organizationId: session.organizationId },
  });
  if (!period) notFound();

  await ensurePeriodNationalContribution(session.organizationId, periodId);

  const { start, end } = periodBounds(period.year, period.month);
  const startDate = new Date(`${start}T00:00:00.000Z`);
  const endDate = new Date(`${end}T00:00:00.000Z`);
  const closed = period.status === "CLOSED";
  const validated = period.status === "VALIDATED";
  const canRemoveEmployee = canCreate && !closed && !validated;
  const showEmployeeAction = canCreate;

  const [payslips, employees] = await Promise.all([
    db.payslip.findMany({
      where: {
        periodId,
        organizationId: session.organizationId,
        sequence: 0,
        type: { in: ["NORMAL", "CONGES", "GRATIFICATION", "EMPLOYER"] },
      },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, matricule: true } },
      },
      orderBy: [{ employee: { lastName: "asc" } }, { type: "asc" }],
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

  const typesByEmployee = new Map<string, string[]>();
  for (const p of payslips) {
    const list = typesByEmployee.get(p.employeeId) ?? [];
    list.push(p.type);
    typesByEmployee.set(p.employeeId, list);
  }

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
                closed
                  ? "Période clôturée : aucun nouveau bulletin."
                  : validated
                    ? "Période validée : vous pouvez encore créer un bulletin de congés, de gratification ou Employer (pas recalculer le normal)."
                    : `Plusieurs bulletins possibles par salarié (normal, congés, gratification, Employer) · société « ${session.organizationName} ».`
              }
            />
            <CardBody>
              {closed ? (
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
                      {employees.map((e) => {
                        const types = typesByEmployee.get(e.id) ?? [];
                        const hint =
                          types.length > 0
                            ? ` — ${types.map((t) => PAYSLIP_TYPES[t as keyof typeof PAYSLIP_TYPES] ?? t).join(", ")}`
                            : "";
                        return (
                          <option key={e.id} value={e.id}>
                            {e.lastName} {e.firstName} ({e.matricule})
                            {hint}
                          </option>
                        );
                      })}
                    </Select>
                  </Field>
                  <Field label="Type de bulletin *" name="payslipType" className="w-64">
                    <Select
                      id="payslipType"
                      name="payslipType"
                      required
                      defaultValue={validated ? "CONGES" : "NORMAL"}
                    >
                      {CREATE_TYPES.map((t) => (
                        <option key={t} value={t} disabled={validated && t === "NORMAL"}>
                          {PAYSLIP_TYPES[t]}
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
              description="Sélectionnez un salarié et un type ci-dessus, ou calculez toute la paie depuis le cycle."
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
              <CardHeader
                title="Bulletins du cycle"
                description="Un salarié peut avoir plusieurs bulletins (normal, congés, gratification, Employer)."
              />
              <TableWrap>
                <Table>
                  <thead>
                    <tr>
                      <Th>Matricule</Th>
                      <Th>Salarié</Th>
                      <Th>Type</Th>
                      <Th>N°</Th>
                      <Th className="text-right">Brut</Th>
                      <Th className="text-right">Cotis. salar.</Th>
                      <Th className="text-right">ITS</Th>
                      <Th className="text-right">Net à payer</Th>
                      <Th />
                      {showEmployeeAction ? <Th className="text-right">Action</Th> : null}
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
                        <Td>
                          <Badge tone={payslipTypeTone(p.type)}>
                            {PAYSLIP_TYPES[p.type]}
                          </Badge>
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
                              <span className="text-xs text-[#5b6b64]">—</span>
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
        )}
      </div>
    </div>
  );
}
