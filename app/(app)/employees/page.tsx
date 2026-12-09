import Link from "next/link";
import { Plus, Upload, Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { requireSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { EMPLOYEE_STATUS } from "@/lib/labels";
import type { Prisma } from "@/generated/prisma/client";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Salariés" };

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const session = await requireSession();
  const has = (p: Parameters<typeof session.permissions.has>[0]) => session.permissions.has(p);
  if (!has("employee:read") && !has("employee:read:team")) redirect("/forbidden");
  const teamOnly = !has("employee:read");

  const { q, status } = await searchParams;
  const where: Prisma.EmployeeWhereInput = { organizationId: session.organizationId };
  if (teamOnly) where.managerId = session.employeeId ?? "__none__";
  if (status === "ACTIVE" || status === "SUSPENDED" || status === "LEFT") where.status = status;
  else if (!status) where.status = { not: "LEFT" };
  if (q) {
    where.OR = [
      { lastName: { contains: q, mode: "insensitive" } },
      { firstName: { contains: q, mode: "insensitive" } },
      { matricule: { contains: q, mode: "insensitive" } },
    ];
  }

  const employees = await db.employee.findMany({
    where,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    take: 500,
    include: { department: true, position: true },
  });

  return (
    <>
      <PageHeader
        title="Salariés"
        description={teamOnly ? "Votre équipe" : `${employees.length} salarié(s)`}
        actions={
          <>
            {has("export:read") ? (
              <a href="/api/employees/export" className={buttonVariants({ variant: "outline" })}>
                <Download className="size-4" aria-hidden /> Export Excel
              </a>
            ) : null}
            {has("employee:import") ? (
              <Link href="/employees/import" className={buttonVariants({ variant: "outline" })}>
                <Upload className="size-4" aria-hidden /> Importer
              </Link>
            ) : null}
            {has("employee:write") ? (
              <Link href="/employees/new" className={buttonVariants()}>
                <Plus className="size-4" aria-hidden /> Nouveau salarié
              </Link>
            ) : null}
          </>
        }
      />

      <Card>
        <form className="flex flex-wrap items-center gap-2 border-b border-border p-4" role="search">
          <Input name="q" defaultValue={q} placeholder="Rechercher (nom, matricule)…" className="max-w-xs" aria-label="Rechercher" />
          <Select name="status" defaultValue={status ?? ""} className="w-40" aria-label="Statut">
            <option value="">Actifs et suspendus</option>
            <option value="ACTIVE">Actifs</option>
            <option value="SUSPENDED">Suspendus</option>
            <option value="LEFT">Sortis</option>
          </Select>
          <Button type="submit" variant="secondary">Filtrer</Button>
        </form>

        {employees.length === 0 ? (
          <EmptyState
            title="Aucun salarié"
            description="Créez votre premier salarié ou importez votre fichier existant (CSV / Excel)."
            action={
              has("employee:write") ? (
                <Link href="/employees/new" className={buttonVariants()}>Nouveau salarié</Link>
              ) : undefined
            }
          />
        ) : (
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <Th>Matricule</Th>
                  <Th>Nom</Th>
                  <Th>Poste</Th>
                  <Th>Service</Th>
                  <Th>Embauche</Th>
                  <Th>Statut</Th>
                </tr>
              </thead>
              <tbody>
                {employees.map((e) => (
                  <Tr key={e.id}>
                    <Td className="font-mono text-xs">{e.matricule}</Td>
                    <Td>
                      <Link href={`/employees/${e.id}`} className="font-medium text-primary hover:underline">
                        {e.lastName} {e.firstName}
                      </Link>
                    </Td>
                    <Td>{e.position?.title ?? "—"}</Td>
                    <Td>{e.department?.name ?? "—"}</Td>
                    <Td>{formatDate(e.hireDate)}</Td>
                    <Td>
                      <Badge tone={EMPLOYEE_STATUS[e.status].tone}>{EMPLOYEE_STATUS[e.status].label}</Badge>
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </Card>
    </>
  );
}
