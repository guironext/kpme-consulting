import "server-only";
import { db } from "@/lib/db";
import type { EmployeeFormOptions } from "@/components/employees/employee-form";

export async function loadEmployeeFormOptions(organizationId: string): Promise<EmployeeFormOptions> {
  const [establishments, departments, positions, managers, categories] = await Promise.all([
    db.establishment.findMany({ where: { organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.department.findMany({ where: { organizationId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.position.findMany({ where: { organizationId }, orderBy: { title: "asc" }, select: { id: true, title: true } }),
    db.employee.findMany({
      where: { organizationId, status: "ACTIVE" },
      orderBy: { lastName: "asc" },
      select: { id: true, firstName: true, lastName: true, matricule: true },
    }),
    db.salaryCategory.findMany({ where: { organizationId }, orderBy: [{ code: "asc" }, { step: "asc" }] }),
  ]);
  return {
    establishments,
    departments,
    positions,
    managers: managers.map((m) => ({ id: m.id, label: `${m.lastName} ${m.firstName} (${m.matricule})` })),
    categories: categories.map((c) => ({ id: c.id, label: `${c.code}${c.step}${c.label ? ` – ${c.label}` : ""}` })),
  };
}
