/**
 * Roles and permissions. Pure module (usable from tests and from the UI to
 * hide actions) – but the server ALWAYS re-checks through `requirePermission`.
 */
export const ROLES = ["ADMIN", "PAYROLL_MANAGER", "HR_MANAGER", "MANAGER", "EMPLOYEE"] as const;
export type RoleName = (typeof ROLES)[number];

export const ROLE_LABELS: Record<RoleName, string> = {
  ADMIN: "Administrateur",
  PAYROLL_MANAGER: "Gestionnaire de paie",
  HR_MANAGER: "Responsable RH",
  MANAGER: "Manager",
  EMPLOYEE: "Salarié",
};

/** Short description shown in the onboarding form and the access-request review. */
export const ROLE_DESCRIPTIONS: Record<RoleName, string> = {
  ADMIN: "Accès complet : paramètres, utilisateurs, invitations, clôture de la paie, audit.",
  PAYROLL_MANAGER:
    "Saisit les variables, calcule et valide la paie, édite les bulletins et les états ; clôture la paie et consulte l'audit ; gère les paramètres et les utilisateurs de ses sociétés ; gère le dossier du personnel (fiches, contrats, avenants, imports et exports) ; consulte les fiches de son équipe et ses propres bulletins.",
  HR_MANAGER: "Gère le dossier du personnel : fiches, contrats, avenants, imports et exports.",
  MANAGER: "Consulte les fiches de son équipe et ses propres bulletins.",
  EMPLOYEE: "Consulte ses propres bulletins de paie.",
};

/** Bullet list shown on the onboarding role card for the Gestionnaire de paie. */
export const PAYROLL_MANAGER_ABILITIES = [
  "Saisit les variables, calcule et valide la paie, édite les bulletins et les états.",
  "Clôture de la paie, audit.",
  "Gère les paramètres et les utilisateurs de ses sociétés.",
  "Gère le dossier du personnel : fiches, contrats, avenants, imports et exports.",
  "Consulte les fiches de son équipe et ses propres bulletins.",
] as const;

/** Roles a newcomer may request on `/onboarding`. Other roles stay assignable by an administrator. */
export const ONBOARDING_ROLES = ["PAYROLL_MANAGER"] as const satisfies readonly RoleName[];
export type OnboardingRole = (typeof ONBOARDING_ROLES)[number];

export const PERMISSIONS = [
  "org:read",
  "settings:read",
  "settings:write",
  "members:manage",
  "audit:read",
  "employee:read",
  "employee:read:team",
  "employee:write",
  "employee:salary",
  "employee:import",
  "variables:write",
  "payroll:read",
  "payroll:calculate",
  "payroll:validate",
  "payroll:close",
  "payslip:read:own",
  "export:read",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const MAP: Record<RoleName, readonly Permission[]> = {
  ADMIN: PERMISSIONS,
  PAYROLL_MANAGER: [
    "org:read",
    "settings:read",
    "settings:write",
    "members:manage",
    "audit:read",
    "employee:read",
    "employee:read:team",
    "employee:write",
    "employee:salary",
    "employee:import",
    "variables:write",
    "payroll:read",
    "payroll:calculate",
    "payroll:validate",
    "payroll:close",
    "payslip:read:own",
    "export:read",
  ],
  HR_MANAGER: [
    "org:read",
    "settings:read",
    "employee:read",
    "employee:write",
    "employee:salary",
    "employee:import",
    "payslip:read:own",
    "export:read",
  ],
  MANAGER: ["org:read", "employee:read:team", "payslip:read:own"],
  EMPLOYEE: ["payslip:read:own"],
};

export function permissionsFor(role: RoleName): ReadonlySet<Permission> {
  return new Set(MAP[role]);
}

export function can(role: RoleName, permission: Permission): boolean {
  return MAP[role].includes(permission);
}
