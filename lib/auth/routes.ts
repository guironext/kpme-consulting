import type { RoleName } from "./permissions";

/**
 * Page each role lands on once its access is validated
 * (after onboarding approval, `/home`, or sign-in via `/home`).
 */
export const ROLE_HOME: Record<RoleName, string> = {
  ADMIN: "/admin",
  PAYROLL_MANAGER: "/gestionnaire",
  HR_MANAGER: "/responsablerh",
  MANAGER: "/manager",
  EMPLOYEE: "/employee",
};

export function homePathFor(role: RoleName): string {
  return ROLE_HOME[role];
}
