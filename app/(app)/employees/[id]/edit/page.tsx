import { notFound } from "next/navigation";
import { EmployeeForm } from "@/components/employees/employee-form";
import { PageHeader } from "@/components/ui/page";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { loadEmployeeFormOptions } from "@/lib/employees/options";
import { toIsoDate } from "@/lib/format";
import { updateEmployee } from "../../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Modifier le salarié" };

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePagePermission("employee:write");
  const [employee, options] = await Promise.all([
    db.employee.findFirst({ where: { id, organizationId: session.organizationId } }),
    loadEmployeeFormOptions(session.organizationId),
  ]);
  if (!employee) notFound();

  return (
    <>
      <PageHeader title={`Modifier ${employee.lastName} ${employee.firstName}`} description={`Matricule ${employee.matricule}`} />
      <EmployeeForm
        mode="edit"
        action={updateEmployee.bind(null, employee.id)}
        options={{ ...options, managers: options.managers.filter((m) => m.id !== employee.id) }}
        canSalary={session.permissions.has("employee:salary")}
        cancelHref={`/employees/${employee.id}`}
        values={{
          ...employee,
          taxParts: employee.taxParts.toString(),
          birthDate: employee.birthDate ? toIsoDate(employee.birthDate) : undefined,
          hireDate: toIsoDate(employee.hireDate),
          seniorityDate: employee.seniorityDate ? toIsoDate(employee.seniorityDate) : undefined,
          exitDate: employee.exitDate ? toIsoDate(employee.exitDate) : undefined,
        }}
      />
    </>
  );
}
