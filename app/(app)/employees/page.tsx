import Link from "next/link";
import { Upload, Download, Trash2 } from "lucide-react";
import { NewEmployeeButton } from "@/components/employees/new-employee-modal";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { EmptyState, PageHeader } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/action-button";
import { deleteEmployee } from "./actions";
import { employeeSubpath, pathsFor } from "@/lib/auth/app-paths";
import { requireSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { loadEmployeeFormOptions } from "@/lib/employees/options";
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
  const canWrite = has("employee:write");
  const base = pathsFor(session.role).employees;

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

  const [employees, formOptions] = await Promise.all([
    db.employee.findMany({
      where,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      take: 500,
      include: { department: true, position: true },
    }),
    canWrite ? loadEmployeeFormOptions(session.organizationId) : Promise.resolve(null),
  ]);

  const newEmployee =
    canWrite && formOptions ? (
      <NewEmployeeButton options={formOptions} canSalary={has("employee:salary")} />
    ) : null;

  return (
    <div className="theme-light -mx-4 -my-6 min-h-[calc(100vh-3.5rem)] bg-white md:-mx-8 md:-my-8">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-8 md:py-10">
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
                <Link href={employeeSubpath(session.role, "import")} className={buttonVariants({ variant: "outline" })}>
                  <Upload className="size-4" aria-hidden /> Importer
                </Link>
              ) : null}
              {newEmployee}
            </>
          }
        />

        <Card className="border-[#e8ecea] bg-white shadow-none">
          <form className="flex flex-wrap items-center gap-2 border-b border-[#e8ecea] p-4" role="search">
            <Input name="q" defaultValue={q} placeholder="Rechercher (nom, matricule)…" className="max-w-xs" aria-label="Rechercher" />
            <Select name="status" defaultValue={status ?? ""} className="w-40" aria-label="Statut">
              <option value="">Actifs et suspendus</option>
              <option value="ACTIVE">Actifs</option>
              <option value="SUSPENDED">Suspendus</option>
              <option value="LEFT">Sortis</option>
            </Select>
            <Button type="submit" variant="secondary">
              Filtrer
            </Button>
          </form>

          {employees.length === 0 ? (
            <EmptyState
              title="Aucun salarié"
              description="Créez votre premier salarié ou importez votre fichier existant (CSV / Excel)."
              action={newEmployee ?? undefined}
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
                    {canWrite ? <Th className="w-16 text-right">Action</Th> : null}
                  </tr>
                </thead>
                <tbody>
                  {employees.map((e) => (
                    <Tr key={e.id}>
                      <Td className="font-mono text-xs">{e.matricule}</Td>
                      <Td>
                        <Link href={`${base}/${e.id}`} className="font-medium text-primary hover:underline">
                          {e.lastName} {e.firstName}
                        </Link>
                      </Td>
                      <Td>{e.position?.title ?? "—"}</Td>
                      <Td>{e.department?.name ?? "—"}</Td>
                      <Td>{formatDate(e.hireDate)}</Td>
                      <Td>
                        <Badge tone={EMPLOYEE_STATUS[e.status].tone}>{EMPLOYEE_STATUS[e.status].label}</Badge>
                      </Td>
                      {canWrite ? (
                        <Td className="text-right">
                          <ActionButton
                            action={deleteEmployee.bind(null, e.id)}
                            variant="ghost"
                            size="icon"
                            confirm={`Supprimer ${e.lastName} ${e.firstName} ? Cette action est définitive.`}
                            className="inline-flex justify-end"
                          >
                            <Trash2 className="size-4 text-destructive" aria-hidden />
                            <span className="sr-only">Supprimer {e.lastName} {e.firstName}</span>
                          </ActionButton>
                        </Td>
                      ) : null}
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </Card>
      </div>
    </div>
  );
}
