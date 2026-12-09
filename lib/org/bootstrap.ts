import "server-only";
import {
  DEFAULTS_EFFECTIVE_FROM,
  DEFAULT_FAMILY_REDUCTIONS,
  DEFAULT_ITS_BRACKETS,
  DEFAULT_LEGAL_RULES,
  DEFAULT_PAYROLL_ITEMS,
} from "@nova/payroll-engine";
import { db } from "@/lib/db";

export const DEFAULTS_SOURCE =
  "Valeur indicative d'initialisation — à valider par un expert paie ivoirien (CNPS / DGI / Code du travail).";

/**
 * Copies the indicative default payroll plan and legal parameters into a new
 * organization. From then on the organization owns (and versions) its data:
 * no redeployment is ever needed to change a rate or a bracket.
 */
export async function bootstrapOrganization(organizationId: string): Promise<void> {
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
