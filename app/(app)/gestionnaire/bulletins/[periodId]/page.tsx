import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader, Stat } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { pathsFor } from "@/lib/auth/app-paths";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db } from "@/lib/db";
import { formatFcfa, periodLabel } from "@/lib/format";
import { PERIOD_STATUS } from "@/lib/labels";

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

  const period = await db.payrollPeriod.findFirst({
    where: { id: periodId, organizationId: session.organizationId },
  });
  if (!period) notFound();

  const payslips = await db.payslip.findMany({
    where: { periodId, organizationId: session.organizationId, sequence: 0 },
    include: {
      employee: { select: { id: true, firstName: true, lastName: true, matricule: true } },
    },
    orderBy: { employee: { lastName: "asc" } },
  });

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
              Cycle de paie · {payslips.length} bulletin(s)
            </span>
          }
          actions={
            <>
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

        {payslips.length === 0 ? (
          <Card className="border-[#e8ecea] bg-white shadow-none">
            <EmptyState
              title="Aucun bulletin sur ce cycle"
              description="Calculez la paie depuis le cycle pour générer les bulletins."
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
