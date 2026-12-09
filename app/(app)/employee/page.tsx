import { Suspense } from "react";
import { FileDown } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatFcfa, periodLabel } from "@/lib/format";
import AppLoading from "../loading";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Espace salarié" };

/**
 * Home of the Salarié role (`/employee`), and payslip self-service for any
 * linked account that has `payslip:read:own` (manager, etc.).
 */
export default function EmployeePage() {
  return (
    <Suspense fallback={<AppLoading />}>
      <Content />
    </Suspense>
  );
}

async function Content() {
  const session = await requirePagePermission("payslip:read:own");
  const isEmployeeHome = session.role === "EMPLOYEE";

  if (!session.employeeId) {
    return (
      <>
        <PageHeader
          title={isEmployeeHome ? `Bonjour ${session.displayName.split(" ")[0]}` : "Mes bulletins"}
          description={isEmployeeHome ? `Espace salarié · ${session.organizationName}` : undefined}
        />
        <EmptyState
          title="Compte non relié à une fiche salarié"
          description="Demandez à un administrateur de relier votre compte à votre fiche dans Paramètres › Utilisateurs et rôles."
        />
      </>
    );
  }

  const payslips = await db.payslip.findMany({
    where: {
      organizationId: session.organizationId,
      employeeId: session.employeeId,
      period: { status: { in: ["VALIDATED", "CLOSED"] } },
    },
    include: { period: true },
    orderBy: [{ period: { year: "desc" } }, { period: { month: "desc" } }, { sequence: "desc" }],
  });

  return (
    <>
      <PageHeader
        title={isEmployeeHome ? `Bonjour ${session.displayName.split(" ")[0]}` : "Mes bulletins"}
        description={
          isEmployeeHome
            ? `Espace salarié · ${session.organizationName}`
            : "Bulletins de paie validés, téléchargeables en PDF."
        }
      />
      {isEmployeeHome ? <h2 className="mb-3 text-base font-semibold">Mes bulletins</h2> : null}
      {payslips.length === 0 ? (
        <EmptyState title="Aucun bulletin disponible" description="Vos bulletins apparaîtront ici dès que la paie du mois sera validée." />
      ) : (
        <Card>
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <Th>Période</Th>
                  <Th>Numéro</Th>
                  <Th className="text-right">Brut</Th>
                  <Th className="text-right">Net à payer</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {payslips.map((p) => (
                  <Tr key={p.id}>
                    <Td>{periodLabel(p.period.year, p.period.month)}</Td>
                    <Td className="font-mono text-xs">{p.number}</Td>
                    <Td className="num">{formatFcfa(p.gross)}</Td>
                    <Td className="num font-medium">{formatFcfa(p.netPay)}</Td>
                    <Td className="text-right">
                      <a href={`/api/payslips/${p.id}/pdf`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                        <FileDown className="size-4" aria-hidden /> PDF
                      </a>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        </Card>
      )}
    </>
  );
}
