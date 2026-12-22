import Link from "next/link";
import { Download, Pencil, Search, Trash2, Upload, Users } from "lucide-react";
import { NewEmployeeButton } from "@/components/employees/new-employee-modal";
import {
  WorkspaceCanvas,
  WorkspaceHeader,
  WorkspaceMetrics,
  WorkspacePanel,
} from "@/components/gestionnaire/workspace-shell";
import { GestionnaireCompanyBar } from "@/components/org/gestionnaire-company-bar";
import { Badge } from "@/components/ui/badge";
import { buttonVariants, Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { ActionButton } from "@/components/ui/action-button";
import { deleteEmployee } from "./actions";
import { employeeSubpath, pathsFor } from "@/lib/auth/app-paths";
import { requireSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { loadEmployeeFormOptions } from "@/lib/employees/options";
import { formatDate, periodLabel } from "@/lib/format";
import { EMPLOYEE_STATUS, PAYSLIP_TYPES, payslipTypeTone } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { Prisma } from "@/generated/prisma/client";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Salariés" };

function initials(lastName: string, firstName: string) {
  return `${lastName.charAt(0)}${firstName.charAt(0)}`.toUpperCase();
}

const BULLETIN_ORDER = ["NORMAL", "CONGES", "GRATIFICATION", "EMPLOYER"] as const;

const BULLETIN_SHORT: Record<(typeof BULLETIN_ORDER)[number], string> = {
  NORMAL: "Normal",
  CONGES: "Congé",
  GRATIFICATION: "Gratification",
  EMPLOYER: "Employer",
};

type EmployeeBulletin = {
  id: string;
  type: (typeof BULLETIN_ORDER)[number];
  periodId: string;
  year: number;
  month: number;
};

function EmployeeBulletins({
  slips,
  payrollBase,
}: {
  slips: EmployeeBulletin[];
  payrollBase: string;
}) {
  const periods = bulletinsByPeriod(slips);
  if (periods.length === 0) {
    return <span className="text-xs text-[#5b6b64]">Aucun bulletin</span>;
  }
  return (
    <div className="flex min-w-44 flex-col gap-2">
      {periods.map((period) => (
        <div key={period.periodId}>
          <p className="text-xs text-[#5b6b64]">{periodLabel(period.year, period.month)}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {period.slips.map((slip) => (
              <Link
                key={slip.id}
                href={`${payrollBase}/${slip.periodId}/payslips/${slip.id}`}
                title={PAYSLIP_TYPES[slip.type]}
              >
                <Badge tone={payslipTypeTone(slip.type)}>
                  {BULLETIN_SHORT[slip.type]}
                </Badge>
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function bulletinsByPeriod(slips: EmployeeBulletin[]) {
  const periods: Array<{ periodId: string; year: number; month: number; slips: EmployeeBulletin[] }> = [];
  for (const slip of slips) {
    const current = periods.find((period) => period.periodId === slip.periodId);
    if (current) current.slips.push(slip);
    else periods.push({ periodId: slip.periodId, year: slip.year, month: slip.month, slips: [slip] });
  }
  for (const period of periods) {
    period.slips.sort((a, b) => BULLETIN_ORDER.indexOf(a.type) - BULLETIN_ORDER.indexOf(b.type));
  }
  return periods;
}

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; nouveau?: string }>;
}) {
  const session = await requireSession();
  const has = (p: Parameters<typeof session.permissions.has>[0]) => session.permissions.has(p);
  if (!has("employee:read") && !has("employee:read:team")) redirect("/forbidden");
  const teamOnly = !has("employee:read");
  const canWrite = has("employee:write");
  const canSeePayslips = has("payroll:read");
  const base = pathsFor(session.role).employees;
  const payrollBase = pathsFor(session.role).payroll;

  const { q, status, nouveau } = await searchParams;
  const openNewEmployee = canWrite && nouveau === "1";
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

  const baseOrgWhere: Prisma.EmployeeWhereInput = {
    organizationId: session.organizationId,
    ...(teamOnly ? { managerId: session.employeeId ?? "__none__" } : {}),
  };

  const [employees, formOptions, activeCount, suspendedCount, leftCount] = await Promise.all([
    db.employee.findMany({
      where,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      take: 500,
      include: { department: true, position: true },
    }),
    canWrite ? loadEmployeeFormOptions(session.organizationId) : Promise.resolve(null),
    db.employee.count({ where: { ...baseOrgWhere, status: "ACTIVE" } }),
    db.employee.count({ where: { ...baseOrgWhere, status: "SUSPENDED" } }),
    db.employee.count({ where: { ...baseOrgWhere, status: "LEFT" } }),
  ]);

  const payslipRows =
    canSeePayslips && employees.length > 0
      ? await db.payslip.findMany({
          where: {
            organizationId: session.organizationId,
            employeeId: { in: employees.map((employee) => employee.id) },
            sequence: 0,
            type: { in: [...BULLETIN_ORDER] },
          },
          select: {
            id: true,
            type: true,
            employeeId: true,
            periodId: true,
            period: { select: { year: true, month: true } },
          },
          orderBy: [{ period: { year: "desc" } }, { period: { month: "desc" } }, { type: "asc" }],
        })
      : [];
  const bulletinsByEmployee = new Map<string, EmployeeBulletin[]>();
  for (const slip of payslipRows) {
    if (
      slip.type !== "NORMAL" &&
      slip.type !== "CONGES" &&
      slip.type !== "GRATIFICATION" &&
      slip.type !== "EMPLOYER"
    ) {
      continue;
    }
    const list = bulletinsByEmployee.get(slip.employeeId) ?? [];
    list.push({
      id: slip.id,
      type: slip.type,
      periodId: slip.periodId,
      year: slip.period.year,
      month: slip.period.month,
    });
    bulletinsByEmployee.set(slip.employeeId, list);
  }

  const canCreate = canWrite && formOptions;
  const newEmployee = canCreate ? (
    <NewEmployeeButton
      options={formOptions}
      canSalary={has("employee:salary")}
      defaultOpen={openNewEmployee}
      triggerClassName="bg-white text-[#0b6b4f] shadow-lg shadow-black/15 hover:bg-[#fff7f0] hover:text-[#08523d]"
    />
  ) : null;
  const emptyNewEmployee = canCreate ? (
    <NewEmployeeButton
      options={formOptions}
      canSalary={has("employee:salary")}
      triggerClassName="bg-[#0b6b4f] text-white hover:bg-[#08523d]"
    />
  ) : null;

  return (
    <WorkspaceCanvas>
      <WorkspaceHeader
        eyebrow="Personnel"
        title={teamOnly ? "Mon équipe" : "Salariés"}
        description={
          teamOnly
            ? "Consultez et suivez les membres de votre équipe."
            : (
              <>
                Effectif de <span className="font-medium text-white">{session.organizationName}</span>
                {" — "}fiches, contrats et dossiers.
              </>
            )
        }
        icon={Users}
        actions={
          <>
            <GestionnaireCompanyBar session={session} tone="dark" />
            <div className="flex flex-wrap items-center justify-end gap-2">
              {has("export:read") ? (
                <a
                  href="/api/employees/export"
                  className={buttonVariants({
                    variant: "outline",
                    className: "border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white",
                  })}
                >
                  <Download className="size-4" aria-hidden /> Export
                </a>
              ) : null}
              {has("employee:import") ? (
                <Link
                  href={employeeSubpath(session.role, "import")}
                  className={buttonVariants({
                    variant: "outline",
                    className: "border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white",
                  })}
                >
                  <Upload className="size-4" aria-hidden /> Importer
                </Link>
              ) : null}
              {newEmployee}
            </div>
          </>
        }
      >
        <WorkspaceMetrics
          items={[
            { label: "Affichés", value: employees.length, hint: q || status ? "Filtre actif" : "Liste courante" },
            { label: "Actifs", value: activeCount, hint: "En paie" },
            { label: "Suspendus", value: suspendedCount, hint: "Hors paie temporaire" },
            { label: "Sortis", value: leftCount, hint: "Historique" },
          ]}
        />
      </WorkspaceHeader>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-8 md:py-10">
        <WorkspacePanel>
          <form
            className="flex flex-col gap-3 border-b border-[#eef1ef] bg-[#fafbfa] p-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2"
            role="search"
          >
            <div className="relative min-w-0 flex-1 sm:max-w-xs">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#8fa89f]"
                aria-hidden
              />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Rechercher (nom, matricule)…"
                className="h-10 rounded-xl border-[#dde3e0] bg-white pl-9 shadow-none"
                aria-label="Rechercher"
              />
            </div>
            <Select
              name="status"
              defaultValue={status ?? ""}
              className="h-10 w-full rounded-xl border-[#dde3e0] bg-white shadow-none sm:w-44"
              aria-label="Statut"
            >
              <option value="">Actifs et suspendus</option>
              <option value="ACTIVE">Actifs</option>
              <option value="SUSPENDED">Suspendus</option>
              <option value="LEFT">Sortis</option>
            </Select>
            <Button type="submit" variant="secondary" className="h-10 rounded-xl">
              Filtrer
            </Button>
          </form>

          {employees.length === 0 ? (
            <EmptyState
              title="Aucun salarié"
              description="Créez votre premier salarié ou importez votre fichier existant (CSV, Excel ou PDF)."
              action={emptyNewEmployee ?? undefined}
            />
          ) : (
            <TableWrap>
              <Table>
                <thead>
                  <tr>
                    <Th className="bg-[#f7faf8] text-[#5b6b64]">Salarié</Th>
                    <Th className="bg-[#f7faf8] text-[#5b6b64]">Matricule</Th>
                    <Th className="bg-[#f7faf8] text-[#5b6b64]">Poste</Th>
                    <Th className="hidden bg-[#f7faf8] text-[#5b6b64] md:table-cell">Service</Th>
                    <Th className="hidden bg-[#f7faf8] text-[#5b6b64] sm:table-cell">Embauche</Th>
                    <Th className="bg-[#f7faf8] text-[#5b6b64]">Statut</Th>
                    {canSeePayslips ? <Th className="bg-[#f7faf8] text-[#5b6b64]">Bulletins</Th> : null}
                    {canWrite ? <Th className="w-24 bg-[#f7faf8] text-right text-[#5b6b64]">Action</Th> : null}
                  </tr>
                </thead>
                <tbody>
                  {employees.map((e) => (
                    <Tr key={e.id} className="border-[#eef1ef] hover:bg-[#f7faf8]">
                      <Td className="border-[#eef1ef]">
                        <Link href={`${base}/${e.id}`} className="group flex items-center gap-3">
                          <span
                            className={cn(
                              "grid size-9 shrink-0 place-items-center rounded-xl text-xs font-semibold",
                              e.status === "ACTIVE"
                                ? "bg-[#e3f2ec] text-[#0b6b4f]"
                                : e.status === "SUSPENDED"
                                  ? "bg-[#fff1e6] text-[#c2410c]"
                                  : "bg-[#eef1ef] text-[#5b6b64]",
                            )}
                          >
                            {initials(e.lastName, e.firstName)}
                          </span>
                          <span className="min-w-0">
                            <span className="block font-medium text-[#14201b] group-hover:text-[#0b6b4f] group-hover:underline">
                              {e.lastName} {e.firstName}
                            </span>
                            <span className="block text-xs text-[#5b6b64] md:hidden">
                              {e.department?.name ?? "Sans service"}
                            </span>
                          </span>
                        </Link>
                      </Td>
                      <Td className="border-[#eef1ef] font-mono text-xs text-[#5b6b64]">{e.matricule}</Td>
                      <Td className="border-[#eef1ef] text-[#14201b]">{e.position?.title ?? "—"}</Td>
                      <Td className="hidden border-[#eef1ef] text-[#5b6b64] md:table-cell">
                        {e.department?.name ?? "—"}
                      </Td>
                      <Td className="hidden border-[#eef1ef] text-[#5b6b64] sm:table-cell">
                        {formatDate(e.hireDate)}
                      </Td>
                      <Td className="border-[#eef1ef]">
                        <Badge tone={EMPLOYEE_STATUS[e.status].tone}>{EMPLOYEE_STATUS[e.status].label}</Badge>
                      </Td>
                      {canSeePayslips ? (
                        <Td className="border-[#eef1ef]">
                          <EmployeeBulletins
                            slips={bulletinsByEmployee.get(e.id) ?? []}
                            payrollBase={payrollBase}
                          />
                        </Td>
                      ) : null}
                      {canWrite ? (
                        <Td className="border-[#eef1ef] text-right">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            <Link
                              href={employeeSubpath(session.role, `${e.id}/edit`)}
                              className={buttonVariants({ variant: "ghost", size: "icon" })}
                              aria-label={`Modifier ${e.lastName} ${e.firstName}`}
                            >
                              <Pencil className="size-4 text-[#0b6b4f]" aria-hidden />
                            </Link>
                            <ActionButton
                              action={deleteEmployee.bind(null, e.id)}
                              variant="ghost"
                              size="icon"
                              confirm={`Supprimer ${e.lastName} ${e.firstName} ? Cette action est définitive.`}
                            >
                              <Trash2 className="size-4 text-destructive" aria-hidden />
                              <span className="sr-only">
                                Supprimer {e.lastName} {e.firstName}
                              </span>
                            </ActionButton>
                          </div>
                        </Td>
                      ) : null}
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </TableWrap>
          )}
        </WorkspacePanel>
      </div>
    </WorkspaceCanvas>
  );
}
