import { EmployeeForm } from "@/components/employees/employee-form";
import { PageHeader } from "@/components/ui/page";
import { pathsFor } from "@/lib/auth/app-paths";
import { requirePagePermission } from "@/lib/auth/session";
import { loadEmployeeFormOptions } from "@/lib/employees/options";
import { createEmployee } from "../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Nouveau salarié" };

export default async function NewEmployeePage() {
  const session = await requirePagePermission("employee:write");
  const options = await loadEmployeeFormOptions(session.organizationId);
  return (
    <>
      <PageHeader title="Nouveau salarié" description="Les champs marqués * sont obligatoires." />
      <EmployeeForm
        mode="create"
        action={createEmployee}
        options={options}
        canSalary={session.permissions.has("employee:salary")}
        cancelHref={pathsFor(session.role).employees}
      />
    </>
  );
}
