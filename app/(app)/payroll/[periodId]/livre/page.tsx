import Link from "next/link";
import { notFound } from "next/navigation";
import { FileSpreadsheet } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { pathsFor } from "@/lib/auth/app-paths";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatFcfa, periodLabel } from "@/lib/format";
import { LINE_SECTIONS } from "@/lib/labels";
import { loadLivre } from "@/lib/payroll/livre";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Livre de paie" };

export default async function LivrePage({ params }: { params: Promise<{ periodId: string }> }) {
  const { periodId } = await params;
  const session = await requirePagePermission("payroll:read");
  const payrollBase = pathsFor(session.role).payroll;
  const period = await db.payrollPeriod.findFirst({ where: { id: periodId, organizationId: session.organizationId } });
  if (!period) notFound();
  const { rows, journalRows, totals } = await loadLivre(session.organizationId, periodId);

  return (
    <>
      <PageHeader
        title={`Livre de paie — ${periodLabel(period.year, period.month)}`}
        description={period.status === "CLOSED" ? "Période clôturée." : "Période non clôturée : chiffres provisoires."}
        actions={
          <>
            <Link href={`${payrollBase}/${periodId}`} className={buttonVariants({ variant: "outline" })}>Retour</Link>
            {session.permissions.has("export:read") && rows.length > 0 ? (
              <a href={`/api/payroll/${periodId}/livre`} className={buttonVariants()}>
                <FileSpreadsheet className="size-4" aria-hidden /> Export Excel
              </a>
            ) : null}
          </>
        }
      />
      {rows.length === 0 ? (
        <Card><EmptyState title="Aucun bulletin" description="Calculez la paie pour alimenter le livre de paie." /></Card>
      ) : (
        <>
          <Card>
            <CardHeader title="Livre de paie" description="Une ligne par salarié." />
            <TableWrap>
              <Table>
                <thead>
                  <tr>
                    <Th>Matricule</Th><Th>Salarié</Th><Th className="text-right">Brut</Th><Th className="text-right">CNPS salar.</Th>
                    <Th className="text-right">CMU salar.</Th><Th className="text-right">ITS</Th><Th className="text-right">Retenues</Th>
                    <Th className="text-right">Net à payer</Th><Th className="text-right">Charges patr.</Th><Th className="text-right">Coût employeur</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Tr key={r.id}>
                      <Td className="font-mono text-xs">{r.matricule}</Td>
                      <Td><Link href={`${payrollBase}/${periodId}/payslips/${r.id}`} className="text-primary hover:underline">{r.name}</Link></Td>
                      <Td className="num">{formatFcfa(r.gross)}</Td>
                      <Td className="num">{formatFcfa(r.cnpsEmployee)}</Td>
                      <Td className="num">{formatFcfa(r.cmuEmployee)}</Td>
                      <Td className="num">{formatFcfa(r.its)}</Td>
                      <Td className="num">{formatFcfa(r.deductions)}</Td>
                      <Td className="num font-semibold">{formatFcfa(r.netPay)}</Td>
                      <Td className="num">{formatFcfa(r.employerContributions + r.employerTaxes)}</Td>
                      <Td className="num">{formatFcfa(r.employerCost)}</Td>
                    </Tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-muted/60 font-semibold">
                    <Td colSpan={2}>Total ({rows.length})</Td>
                    <Td className="num">{formatFcfa(totals.gross)}</Td>
                    <Td className="num">{formatFcfa(totals.cnpsEmployee)}</Td>
                    <Td className="num">{formatFcfa(totals.cmuEmployee)}</Td>
                    <Td className="num">{formatFcfa(totals.its)}</Td>
                    <Td className="num">{formatFcfa(totals.deductions)}</Td>
                    <Td className="num">{formatFcfa(totals.netPay)}</Td>
                    <Td className="num">{formatFcfa(totals.employerContributions + totals.employerTaxes)}</Td>
                    <Td className="num">{formatFcfa(totals.employerCost)}</Td>
                  </tr>
                </tfoot>
              </Table>
            </TableWrap>
          </Card>

          <Card className="mt-6">
            <CardHeader title="Journal de paie" description="Totaux par rubrique (base des écritures comptables)." />
            <TableWrap>
              <Table>
                <thead><tr><Th>Section</Th><Th>Code</Th><Th>Libellé</Th><Th className="text-right">Montant</Th></tr></thead>
                <tbody>
                  {journalRows.map((j) => (
                    <Tr key={j.code}>
                      <Td className="text-muted-foreground">{LINE_SECTIONS[j.section as keyof typeof LINE_SECTIONS]}</Td>
                      <Td className="font-mono text-xs">{j.code}</Td>
                      <Td>{j.label}</Td>
                      <Td className="num font-medium">{formatFcfa(j.amount)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          </Card>
        </>
      )}
    </>
  );
}
