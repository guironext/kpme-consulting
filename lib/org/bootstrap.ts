import "server-only";
import {
  DEFAULTS_EFFECTIVE_FROM,
  DEFAULT_FAMILY_REDUCTIONS,
  DEFAULT_ITS_BRACKETS,
  DEFAULT_LEGAL_RULES,
  DEFAULT_PAYROLL_ITEMS,
  isHourlyBaseSalaryLabel,
} from "@nova/payroll-engine";
import { db } from "@/lib/db";

/** Rubrique 1007 « Salaire base horaire » is no longer part of any company plan. */
function keepTemplatePayrollItem(item: { code: string; label: string }): boolean {
  return !(item.code.trim() === "1007" && isHourlyBaseSalaryLabel(item.label));
}

export const DEFAULTS_SOURCE =
  "Valeur indicative d'initialisation — à valider par un expert paie ivoirien (CNPS / DGI / Code du travail).";

const TEMPLATE_SOURCE =
  "Recopié depuis une société existante du gestionnaire — modifiable à tout moment.";

export type BootstrapOptions = {
  /** Prefer this org as the parameter template (usually the gestionnaire's active company). */
  preferredTemplateOrganizationId?: string | null;
  /** Clerk user whose ACTIVE companies can serve as template. */
  clerkUserId?: string | null;
};

/**
 * Pick the company whose parameters should seed a new one:
 * preferred org (if it already has a plan de paie), else the oldest ACTIVE
 * membership org that has payroll items.
 */
export async function resolveParameterTemplateOrgId(
  clerkUserId: string,
  preferredOrganizationId?: string | null,
): Promise<string | null> {
  if (preferredOrganizationId) {
    const count = await db.payrollItem.count({
      where: { organizationId: preferredOrganizationId },
    });
    if (count > 0) return preferredOrganizationId;
  }

  const memberships = await db.membership.findMany({
    where: { clerkUserId, status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { organizationId: true },
  });

  for (const m of memberships) {
    if (m.organizationId === preferredOrganizationId) continue;
    const count = await db.payrollItem.count({ where: { organizationId: m.organizationId } });
    if (count > 0) return m.organizationId;
  }
  return null;
}

async function bootstrapFromTemplate(
  organizationId: string,
  templateOrganizationId: string,
): Promise<void> {
  const [items, rules, brackets, reductions, leaveTypes] = await Promise.all([
    db.payrollItem.findMany({ where: { organizationId: templateOrganizationId } }),
    db.legalRule.findMany({ where: { organizationId: templateOrganizationId } }),
    db.incomeTaxBracket.findMany({ where: { organizationId: templateOrganizationId } }),
    db.familyTaxReduction.findMany({ where: { organizationId: templateOrganizationId } }),
    db.leaveType.findMany({ where: { organizationId: templateOrganizationId } }),
  ]);

  await db.$transaction([
    db.payrollItem.createMany({
      skipDuplicates: true,
      data: items.filter(keepTemplatePayrollItem).map((i) => ({
        organizationId,
        code: i.code,
        label: i.label,
        description: i.description,
        kind: i.kind,
        calc: i.calc,
        taxable: i.taxable,
        cnpsSubject: i.cnpsSubject,
        exemptCeiling: i.exemptCeiling,
        inKind: i.inKind,
        defaultRate: i.defaultRate,
        defaultFormula: i.defaultFormula,
        overtimeCoefficient: i.overtimeCoefficient,
        sortOrder: i.sortOrder,
        active: i.active,
      })),
    }),
    db.legalRule.createMany({
      skipDuplicates: true,
      data: rules.map((r) => ({
        organizationId,
        code: r.code,
        label: r.label,
        unit: r.unit,
        group: r.group,
        value: r.value,
        effectiveFrom: r.effectiveFrom,
        source: r.source ? `${TEMPLATE_SOURCE} (${r.source})` : TEMPLATE_SOURCE,
        createdBy: r.createdBy,
      })),
    }),
    db.incomeTaxBracket.createMany({
      skipDuplicates: true,
      data: brackets.map((b) => ({
        organizationId,
        effectiveFrom: b.effectiveFrom,
        lowerBound: b.lowerBound,
        upperBound: b.upperBound,
        rate: b.rate,
      })),
    }),
    db.familyTaxReduction.createMany({
      skipDuplicates: true,
      data: reductions.map((r) => ({
        organizationId,
        effectiveFrom: r.effectiveFrom,
        parts: r.parts,
        amount: r.amount,
      })),
    }),
    db.leaveType.createMany({
      skipDuplicates: true,
      data:
        leaveTypes.length > 0
          ? leaveTypes.map((l) => ({
              organizationId,
              code: l.code,
              label: l.label,
              paid: l.paid,
              accrualPerMonth: l.accrualPerMonth,
            }))
          : [
              { organizationId, code: "CP", label: "Congé payé", paid: true, accrualPerMonth: "2.2" },
              { organizationId, code: "MAL", label: "Maladie", paid: true, accrualPerMonth: "0" },
              { organizationId, code: "SSOLDE", label: "Sans solde", paid: false, accrualPerMonth: "0" },
            ],
    }),
  ]);
}

async function bootstrapFromEngineDefaults(organizationId: string): Promise<void> {
  const effectiveFrom = new Date(`${DEFAULTS_EFFECTIVE_FROM}T00:00:00.000Z`);

  await db.$transaction([
    db.legalRule.createMany({
      skipDuplicates: true,
      data: DEFAULT_LEGAL_RULES.map((r) => ({
        organizationId,
        code: r.code,
        label: r.label,
        unit: r.unit,
        group: r.group,
        value: r.value,
        effectiveFrom,
        source: DEFAULTS_SOURCE,
      })),
    }),
    db.incomeTaxBracket.createMany({
      skipDuplicates: true,
      data: DEFAULT_ITS_BRACKETS.map((b) => ({
        organizationId,
        effectiveFrom,
        lowerBound: b.lowerBound,
        upperBound: b.upperBound,
        rate: b.rate,
      })),
    }),
    db.familyTaxReduction.createMany({
      skipDuplicates: true,
      data: DEFAULT_FAMILY_REDUCTIONS.map((r) => ({
        organizationId,
        effectiveFrom,
        parts: r.parts,
        amount: r.amount,
      })),
    }),
    db.payrollItem.createMany({
      skipDuplicates: true,
      data: DEFAULT_PAYROLL_ITEMS.map((i) => ({
        organizationId,
        code: i.code,
        label: i.label,
        description: i.description,
        kind: i.kind,
        calc: i.calc,
        taxable: i.taxable,
        cnpsSubject: i.cnpsSubject,
        exemptCeiling: i.exemptCeiling != null ? String(i.exemptCeiling) : null,
        inKind: i.inKind ?? false,
        defaultRate: i.defaultRate != null ? String(i.defaultRate) : null,
        overtimeCoefficient: i.overtimeCoefficient != null ? String(i.overtimeCoefficient) : null,
        sortOrder: i.sortOrder ?? 50,
      })),
    }),
    db.leaveType.createMany({
      skipDuplicates: true,
      data: [
        { organizationId, code: "CP", label: "Congé payé", paid: true, accrualPerMonth: "2.2" },
        { organizationId, code: "MAL", label: "Maladie", paid: true, accrualPerMonth: "0" },
        { organizationId, code: "SSOLDE", label: "Sans solde", paid: false, accrualPerMonth: "0" },
      ],
    }),
  ]);
}

/**
 * Seeds payroll plan + legal parameters for a new organization.
 * If the gestionnaire already configured another company, that company's
 * parameters are copied; otherwise engine defaults are used.
 */
export async function bootstrapOrganization(
  organizationId: string,
  opts?: BootstrapOptions,
): Promise<void> {
  let templateId = opts?.preferredTemplateOrganizationId ?? null;
  if (opts?.clerkUserId) {
    templateId = await resolveParameterTemplateOrgId(opts.clerkUserId, templateId);
  } else if (templateId) {
    const count = await db.payrollItem.count({ where: { organizationId: templateId } });
    if (count === 0) templateId = null;
  }

  const { ensureAsciiPayrollItemCodes } = await import("@/lib/payroll/ascii-item-codes");
  if (templateId && templateId !== organizationId) {
    // Remap the source company first so the copy already uses ASCII numeric codes.
    await ensureAsciiPayrollItemCodes(templateId);
    await bootstrapFromTemplate(organizationId, templateId);
  } else {
    await bootstrapFromEngineDefaults(organizationId);
  }
  await ensureAsciiPayrollItemCodes(organizationId);
  const { ensurePayrollRollout } = await import("@/lib/payroll/rollout");
  await ensurePayrollRollout(organizationId);
}
