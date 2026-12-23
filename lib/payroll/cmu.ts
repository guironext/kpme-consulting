import "server-only";
import { resolvePayslipSystemCodes, roundFcfa, D } from "@nova/payroll-engine";
import { db } from "@/lib/db";
import { isCmuEmployeePayslipLine } from "@/lib/labels";
import { withClosedPayslipWriteTx } from "@/lib/payroll/closed-writes";
import { toIsoDate } from "@/lib/format";
import { loadRules } from "@/lib/payroll/service";
import { recomputePayslipTotals } from "@/lib/payroll/payslip-totals";

const RULE_FROM = new Date("2024-01-01T00:00:00.000Z");
const DEFAULT_AMOUNT = "500";

export const CMU_RULES = [
  {
    code: "CMU_EMPLOYEE_AMOUNT",
    label: "CMU – part salariale (salarié)",
  },
  {
    code: "CMU_EMPLOYER_AMOUNT",
    label: "CMU – part patronale",
  },
  {
    code: "CMU_PER_BENEFICIARY_AMOUNT",
    label: "CMU – part ayant droit couvert à la charge de l'employeur",
  },
  {
    code: "CMU_PER_BENEFICIARY_EMPLOYEE_AMOUNT",
    label: "CMU – part ayant droit couvert à la charge de l'employé",
  },
] as const;

const CMU_CODES = new Set<string>(CMU_RULES.map((rule) => rule.code));

export function isCmuRuleCode(code: string): boolean {
  return CMU_CODES.has(code);
}

function periodEnd(year: number, month: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}

/** Every company has the four CMU amounts, including the employee share of a covered dependant. */
export async function ensureCmuRules(organizationId: string): Promise<void> {
  for (const rule of CMU_RULES) {
    const existing = await db.legalRule.findMany({
      where: { organizationId, code: rule.code },
      select: { id: true, label: true },
    });
    if (existing.length === 0) {
      await db.legalRule.create({
        data: {
          organizationId,
          code: rule.code,
          label: rule.label,
          unit: "AMOUNT",
          group: "CMU",
          value: DEFAULT_AMOUNT,
          effectiveFrom: RULE_FROM,
        },
      });
      continue;
    }
    const stale = existing.filter((row) => row.label !== rule.label);
    if (stale.length > 0) {
      await db.legalRule.updateMany({
        where: { organizationId, code: rule.code },
        data: { label: rule.label },
      });
    }
  }
}

/**
 * Store one CMU amount on every company. Existing versions are updated so an
 * older date cannot keep the previous amount in force.
 */
export async function saveCmuRuleForAllOrganizations(input: {
  code: string;
  value: string;
  effectiveFrom: Date;
  source: string | null;
  createdBy: string | null;
}): Promise<void> {
  const definition = CMU_RULES.find((rule) => rule.code === input.code);
  if (!definition) return;
  const savedAt = new Date();
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    await ensureCmuRules(organization.id);
    await db.legalRule.updateMany({
      where: { organizationId: organization.id, code: definition.code },
      data: {
        value: input.value,
        label: definition.label,
        source: input.source,
        createdAt: savedAt,
      },
    });
    const hasDate = await db.legalRule.findFirst({
      where: {
        organizationId: organization.id,
        code: definition.code,
        effectiveFrom: input.effectiveFrom,
      },
      select: { id: true },
    });
    if (!hasDate) {
      await db.legalRule.create({
        data: {
          organizationId: organization.id,
          code: definition.code,
          label: definition.label,
          unit: "AMOUNT",
          group: "CMU",
          value: input.value,
          effectiveFrom: input.effectiveFrom,
          source: input.source,
          createdBy: input.createdBy,
          createdAt: savedAt,
        },
      });
    }
  }
}

/** Copy the CMU amounts already used by the other companies onto this one. */
export async function applySharedCmuAmountsToOrganization(organizationId: string): Promise<void> {
  await ensureCmuRules(organizationId);
  const organizations = await db.organization.findMany({ select: { id: true } });
  const otherIds = organizations.map((organization) => organization.id).filter((id) => id !== organizationId);
  for (const rule of CMU_RULES) {
    const latest =
      otherIds.length === 0
        ? null
        : await db.legalRule.findFirst({
            where: { code: rule.code, organizationId: { in: otherIds } },
            orderBy: [{ createdAt: "desc" }, { effectiveFrom: "desc" }],
            select: { value: true },
          });
    const value = latest?.value.toString() ?? DEFAULT_AMOUNT;
    await db.legalRule.updateMany({
      where: { organizationId, code: rule.code },
      data: { value, label: rule.label },
    });
  }
}

/** Set every CMU amount to 500 F on every company. */
export async function applyCmuAmountsOf500(): Promise<void> {
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    await ensureCmuRules(organization.id);
    await db.legalRule.updateMany({
      where: { organizationId: organization.id, code: { in: [...CMU_CODES] } },
      data: { value: DEFAULT_AMOUNT },
    });
  }
}

function beneficiaryCount(calcInput: unknown): number {
  const employee = (calcInput as { employee?: { cmuBeneficiaries?: unknown } } | null)?.employee;
  const count = Number(employee?.cmuBeneficiaries ?? 0);
  return Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
}

/** Recompute the bulletin CMU lines from the saved legal amounts. */
export async function ensurePayslipCmu(organizationId: string, payslipId: string): Promise<boolean> {
  await ensureCmuRules(organizationId);
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    select: {
      id: true,
      type: true,
      calcInput: true,
      period: { select: { status: true, year: true, month: true } },
    },
  });
  if (!payslip) return false;

  const asOf = periodEnd(payslip.period.year, payslip.period.month);
  const [rules, items] = await Promise.all([
    loadRules(organizationId, asOf),
    db.payrollItem.findMany({
      where: { organizationId },
      select: { code: true, label: true },
    }),
  ]);
  const codes = resolvePayslipSystemCodes(items);
  const beneficiaries = beneficiaryCount(payslip.calcInput);
  const employeeAmount = roundFcfa(
    rules.cmu.employeeAmount.plus(rules.cmu.beneficiaryEmployeeAmount.mul(beneficiaries)),
  );
  const employerAmount = roundFcfa(
    rules.cmu.employerAmount.plus(rules.cmu.beneficiaryEmployerAmount.mul(beneficiaries)),
  );
  const note = beneficiaries > 0 ? `dont ${beneficiaries} ayant(s) droit` : null;

  let changed = false;
  await withClosedPayslipWriteTx(payslip.period.status === "CLOSED", async (tx) => {
    const lines = await tx.payslipLine.findMany({
      where: { payslipId, organizationId },
      select: { id: true, code: true, label: true, amount: true, note: true, sortOrder: true },
    });
    const employeeLines = lines.filter(
      (line) =>
        line.code === codes.CMU_EMPLOYEE ||
        isCmuEmployeePayslipLine(line) ||
        (/\bcmu\b/i.test(line.label) && /salarial/i.test(line.label)),
    );
    const employerLines = lines.filter(
      (line) => line.code === codes.CMU_EMPLOYER || line.code === "3041" || (/\bcmu\b/i.test(line.label) && /patronal/i.test(line.label)),
    );

    if ((payslip.type === "GRATIFICATION" || payslip.type === "CONGES") && employeeLines.length > 0) {
      await tx.payslipLine.deleteMany({
        where: { payslipId, organizationId, id: { in: employeeLines.map((line) => line.id) } },
      });
      changed = true;
    }

    const sync = async (
      matches: typeof lines,
      code: string,
      label: string,
      section: "EMPLOYEE_CONTRIBUTION" | "EMPLOYER_CONTRIBUTION",
      amount: typeof employeeAmount,
      sortOrder: number,
    ) => {
      const keep = matches[0];
      const extra = matches.slice(1);
      if (extra.length > 0) {
        await tx.payslipLine.deleteMany({
          where: { payslipId, organizationId, id: { in: extra.map((line) => line.id) } },
        });
        changed = true;
      }
      if (!keep) {
        await tx.payslipLine.create({
          data: {
            organizationId,
            payslipId,
            code,
            label,
            section,
            amount: amount.toString(),
            note,
            sortOrder,
          },
        });
        changed = true;
        return;
      }
      if (
        keep.code !== code ||
        keep.label !== label ||
        new D(keep.amount.toString()).comparedTo(amount) !== 0 ||
        (keep.note ?? null) !== note
      ) {
        await tx.payslipLine.update({
          where: { id: keep.id },
          data: { code, label, amount: amount.toString(), note },
        });
        changed = true;
      }
    };

    if (payslip.type !== "GRATIFICATION" && payslip.type !== "CONGES") {
      await sync(employeeLines, codes.CMU_EMPLOYEE, "CMU (part salariale)", "EMPLOYEE_CONTRIBUTION", employeeAmount, 101);
    }
    if (payslip.type === "GRATIFICATION" || payslip.type === "CONGES") {
      if (employerLines.length > 0) {
        await tx.payslipLine.deleteMany({
          where: { payslipId, organizationId, id: { in: employerLines.map((line) => line.id) } },
        });
        changed = true;
      }
    } else {
      await sync(employerLines, codes.CMU_EMPLOYER, "CMU (part patronale)", "EMPLOYER_CONTRIBUTION", employerAmount, 304);
    }
  });

  if (changed) await recomputePayslipTotals(organizationId, payslipId);
  return changed;
}

/** Apply the saved CMU amounts to every bulletin of every company. */
export async function alignCmuAcrossOrganizations(): Promise<void> {
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    await ensureCmuRules(organization.id);
    const payslips = await db.payslip.findMany({
      where: { organizationId: organization.id },
      select: { id: true },
    });
    for (const payslip of payslips) {
      await ensurePayslipCmu(organization.id, payslip.id);
    }
  }
}
