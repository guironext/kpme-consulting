import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { pathsFor } from "@/lib/auth/app-paths";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db } from "@/lib/db";
import { formatDateTime, formatFcfa, periodLabel } from "@/lib/format";
import { PERIOD_STATUS } from "@/lib/labels";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Bulletins de salaire" };

/** Bulletins regroupés par cycle de paie — espace gestionnaire. */
export default async function GestionnaireBulletinsPage() {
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

  return (
    <div className="theme-light -mx-4 -my-6 min-h-[calc(100vh-3.5rem)] bg-white md:-mx-8 md:-my-8">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-8 md:py-10">
        <PageHeader
          title="Bulletins de salaire"
          description="Consultez et téléchargez les bulletins par cycle de paie."
          actions={
            <Link href={paths.payroll} className={buttonVariants({ variant: "outline" })}>
              Cycle de paie <ArrowRight className="size-4" aria-hidden />
            </Link>
          }
        />

        <Card className="border-[#e8ecea] bg-white shadow-none">
          {periods.length === 0 ? (
            <EmptyState
              title="Aucun cycle de paie"
              description="Ouvrez une période et calculez la paie pour générer des bulletins."
              action={
                <Link href={paths.payroll} className={buttonVariants()}>
                  Aller au cycle de paie
                </Link>
              }
            />
          ) : (
            <TableWrap>
              <Table>
                <thead>
                  <tr>
                    <Th>Cycle</Th>
                    <Th>Statut</Th>
                    <Th className="text-right">Bulletins</Th>
                    <Th className="text-right">Brut</Th>
                    <Th className="text-right">Net à payer</Th>
                    <Th>Calcul</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {periods.map((p) => {
                    const s = sums.get(p.id);
                    const count = p._count.payslips;
                    return (
                      <Tr key={p.id}>
                        <Td>
                          <Link
                            href={`${paths.payslips}/${p.id}`}
                            className="inline-flex items-center gap-2 font-medium text-primary hover:underline"
                          >
                            <FileText className="size-3.5 shrink-0 text-[#0b6b4f]" aria-hidden />
                            {periodLabel(p.year, p.month)}
                          </Link>
                        </Td>
                        <Td>
                          <Badge tone={PERIOD_STATUS[p.status].tone}>{PERIOD_STATUS[p.status].label}</Badge>
                        </Td>
                        <Td className="num">{count}</Td>
                        <Td className="num">{count ? formatFcfa(s?.gross) : "—"}</Td>
                        <Td className="num font-medium">{count ? formatFcfa(s?.netPay) : "—"}</Td>
                        <Td className="text-muted-foreground">{formatDateTime(p.calculatedAt)}</Td>
                        <Td className="text-right">
                          <Link href={`${paths.payslips}/${p.id}`} className="text-sm font-medium text-primary hover:underline">
                            Voir
                          </Link>
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </Card>
      </div>
    </div>
  );
}
