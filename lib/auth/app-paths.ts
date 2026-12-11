import type { RoleName } from "./permissions";

/**
 * Role-scoped app URLs. The gestionnaire workspace lives entirely under
 * `/gestionnaire/*`; other roles keep the shared top-level paths.
 */
export type AppSectionPaths = {
  home: string;
  employees: string;
  payroll: string;
  /** Bulletins de salaire regroupés par cycle de paie. */
  payslips: string;
  settings: string;
  audit: string;
  me: string;
};

const SHARED: AppSectionPaths = {
  home: "/home",
  employees: "/employees",
  payroll: "/payroll",
  payslips: "/bulletins",
  settings: "/settings",
  audit: "/audit",
  me: "/employee",
};

const GESTIONNAIRE: AppSectionPaths = {
  home: "/gestionnaire",
  employees: "/gestionnaire/salarie",
  payroll: "/gestionnaire/paie",
  payslips: "/gestionnaire/bulletins",
  settings: "/gestionnaire/parametres",
  audit: "/gestionnaire/audit",
  me: "/gestionnaire/mes-bulletins",
};

export function pathsFor(role: RoleName): AppSectionPaths {
  if (role === "PAYROLL_MANAGER") return GESTIONNAIRE;
  if (role === "ADMIN") return { ...SHARED, home: "/admin" };
  if (role === "HR_MANAGER") return { ...SHARED, home: "/responsablerh" };
  if (role === "MANAGER") return { ...SHARED, home: "/manager" };
  if (role === "EMPLOYEE") return { ...SHARED, home: "/employee" };
  return SHARED;
}

export function employeePath(role: RoleName, ...segments: string[]): string {
  const base = pathsFor(role).employees;
  if (segments.length === 0) return base;
  return [base, ...segments].join("/");
}

/** Map a legacy employee subpath (`new`, `import`, `:id`, `:id/edit`) for the role. */
export function employeeSubpath(role: RoleName, subpath: string): string {
  const base = pathsFor(role).employees;
  if (role === "PAYROLL_MANAGER") {
    if (subpath === "new") return `${base}/nouveau`;
    return `${base}/${subpath}`;
  }
  return `${base}/${subpath}`;
}

/** Paths to revalidate so both shared and gestionnaire aliases stay fresh. */
export function employeeCachePaths(employeeId?: string): string[] {
  const paths = ["/employees", "/gestionnaire/salarie"];
  if (employeeId) {
    paths.push(`/employees/${employeeId}`, `/gestionnaire/salarie/${employeeId}`);
  }
  return paths;
}

export function payrollCachePaths(periodId?: string): string[] {
  const paths = ["/payroll", "/gestionnaire/paie"];
  if (periodId) {
    paths.push(`/payroll/${periodId}`, `/gestionnaire/paie/${periodId}`);
  }
  return paths;
}
