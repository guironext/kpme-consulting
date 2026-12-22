import "server-only";
import { D, roundFcfa, resolvePayslipSystemCodes } from "@nova/payroll-engine";
import { db, INTERACTIVE_TX } from "@/lib/db";
import { isHourlyBaseSalaryLine } from "@/lib/labels";
import { toIsoDate } from "@/lib/format";
import { loadRules } from "@/lib/payroll/service";
import { recomputePayslipTotals } from "@/lib/payroll/payslip-totals";

const RULE_CODE = "ITS_ABATEMENT_RATE";
const RULE_LABEL = "ITS – abattement sur le brut imposable";

function periodEnd(year: number, month: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}

async function withClosedPayslipWrites<T>(needed: boolean, fn: () => Promise<T>): Promise<T> {
  if (!needed) return fn();
  await db.$executeRawUnsafe(`ALTER TABLE "Payslip" DISABLE TRIGGER "Payslip_closed_lock"`);
  await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" DISABLE TRIGGER "PayslipLine_closed_lock"`);
  try {
    return await fn();
  } finally {
    await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" ENABLE TRIGGER "PayslipLine_closed_lock"`);
    await db.$executeRawUnsafe(`ALTER TABLE "Payslip" ENABLE TRIGGER "Payslip_closed_lock"`);
  }
}

async function existingOrganizationIds(exceptId?: string): Promise<string[]> {
  const organizations = await db.organization.findMany({ select: { id: true } });
  return organizations.map((organization) => organization.id).filter((id) => id !== exceptId);
}

/** Latest saved abatement, shared by every company. */
export async function latestItsAbatement(exceptOrganizationId?: string): Promise<{
  value: string;
  effectiveFrom: Date;
  source: string | null;
} | null> {
  const organizationIds = await existingOrganizationIds(exceptOrganizationId);
  if (organizationIds.length === 0) return null;
  const row = await db.legalRule.findFirst({
    where: { code: RULE_CODE, organizationId: { in: organizationIds } },
    orderBy: [{ createdAt: "desc" }, { effectiveFrom: "desc" }],
    select: { value: true, effectiveFrom: true, source: true },
  });
  if (!row) return null;
  return { value: row.value.toString(), effectiveFrom: row.effectiveFrom, source: row.source };
}

/** Copy the abatement already used by the other companies onto this one. */
export async function applySharedItsAbatementToOrganization(organizationId: string): Promise<void> {
  const latest = await latestItsAbatement(organizationId);
  if (!latest) return;
  const existing = await db.legalRule.findMany({
    where: { organizationId, code: RULE_CODE },
    select: { id: true, value: true, effectiveFrom: true },
  });
  if (existing.length === 0) {
    await db.legalRule.create({
      data: {
        organizationId,
        code: RULE_CODE,
        label: RULE_LABEL,
        unit: "RATE",
        group: "ITS",
        value: latest.value,
        effectiveFrom: latest.effectiveFrom,
        source: latest.source,
      },
    });
    return;
  }
  if (existing.every((row) => row.value.toString() === latest.value)) return;
  await db.legalRule.updateMany({
    where: { organizationId, code: RULE_CODE },
    data: { value: latest.value, source: latest.source },
  });
  const hasDate = existing.some((row) => toIsoDate(row.effectiveFrom) === toIsoDate(latest.effectiveFrom));
  if (!hasDate) {
    await db.legalRule.create({
      data: {
        organizationId,
        code: RULE_CODE,
        label: RULE_LABEL,
        unit: "RATE",
        group: "ITS",
        value: latest.value,
        effectiveFrom: latest.effectiveFrom,
        source: latest.source,
      },
    });
  }
}

/**
 * Store the abatement on every company. Existing versions are updated so a later
 * date cannot keep an older rate in force for current bulletins.
 */
export async function saveItsAbatementForAllOrganizations(input: {
  value: string;
  effectiveFrom: Date;
  source: string | null;
  createdBy: string | null;
}): Promise<void> {
  const savedAt = new Date();
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    const existing = await db.legalRule.findMany({
      where: { organizationId: organization.id, code: RULE_CODE },
      select: { id: true, effectiveFrom: true },
    });
    if (existing.length === 0) {
      await db.legalRule.create({
        data: {
          organizationId: organization.id,
          code: RULE_CODE,
          label: RULE_LABEL,
          unit: "RATE",
          group: "ITS",
          value: input.value,
          effectiveFrom: input.effectiveFrom,
          source: input.source,
          createdBy: input.createdBy,
          createdAt: savedAt,
        },
      });
      continue;
    }
    await db.legalRule.updateMany({
      where: { organizationId: organization.id, code: RULE_CODE },
      data: { value: input.value, source: input.source, createdAt: savedAt },
    });
    const hasDate = existing.some(
      (row) => toIsoDate(row.effectiveFrom) === toIsoDate(input.effectiveFrom),
    );
    if (!hasDate) {
      await db.legalRule.create({
        data: {
          organizationId: organization.id,
          code: RULE_CODE,
          label: RULE_LABEL,
          unit: "RATE",
          group: "ITS",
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

/** Copy the latest saved abatement onto every company, then refresh its bulletins. */
export async function alignItsAbatementAcrossOrganizations(): Promise<void> {
  const latest = await latestItsAbatement();
  if (!latest) return;
  const organizations = await db.organization.findMany({ select: { id: true } });
  const mismatched = await db.legalRule.findFirst({
    where: { code: RULE_CODE, NOT: { value: latest.value } },
    select: { id: true },
  });
  if (mismatched) {
    await saveItsAbatementForAllOrganizations({
      value: latest.value,
      effectiveFrom: latest.effectiveFrom,
      source: latest.source,
      createdBy: null,
    });
  }
  for (const organization of organizations) {
    const payslips = await db.payslip.findMany({
      where: { organizationId: organization.id },
      select: { id: true },
    });
    for (const payslip of payslips) {
      await ensurePayslipItsAbatement(organization.id, payslip.id);
    }
  }
}

function taxableGrossFromLines(
  lines: Array<{ code: string; section: string; amount: { toString(): string }; label?: string }>,
  items: Array<{ code: string; taxable: boolean; exemptCeiling: { toString(): string } | null }>,
): number {
  const byCode = new Map(items.map((item) => [item.code, item]));
  let taxable = new D(0);
  for (const line of lines) {
    if (line.section !== "EARNING") continue;
    if (line.label && isHourlyBaseSalaryLine({ label: line.label })) continue;
    const item = byCode.get(line.code);
    if (item && !item.taxable) continue;
    let amount = new D(line.amount.toString());
    const ceiling = item?.exemptCeiling ? new D(item.exemptCeiling.toString()) : null;
    if (ceiling && amount.greaterThan(0)) {
      const exempt = amount.lessThan(ceiling) ? amount : ceiling;
      amount = amount.minus(exempt);
    }
    taxable = taxable.plus(amount);
  }
  return taxable.lessThan(0) ? 0 : Number(roundFcfa(taxable));
}

/**
 * Recompute the bulletin ITS from the saved abatement and the current taxable lines.
 * The abatement reduces the taxable gross before the ITS scale is applied.
 */
export async function ensurePayslipItsAbatement(
  organizationId: string,
  payslipId: string,
): Promise<boolean> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    select: {
      id: true,
      employeeSnapshot: true,
      period: { select: { status: true, year: true, month: true } },
    },
  });
  if (!payslip) return false;

  const asOf = periodEnd(payslip.period.year, payslip.period.month);
  const [rules, items] = await Promise.all([
    loadRules(organizationId, asOf),
    db.payrollItem.findMany({
      where: { organizationId },
      select: { code: true, label: true, taxable: true, exemptCeiling: true },
    }),
  ]);
  const codes = resolvePayslipSystemCodes(items);

  let changed = false;
  await withClosedPayslipWrites(payslip.period.status === "CLOSED", async () => {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM "Payslip"
        WHERE id = ${payslipId} AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;
      const fresh = await tx.payslip.findFirst({
        where: { id: payslipId, organizationId },
        include: { lines: { orderBy: { sortOrder: "asc" } } },
      });
      if (!fresh) return;

      const taxableGross = taxableGrossFromLines(fresh.lines, items);
      let itsBase = roundFcfa(new D(taxableGross).mul(new D(1).minus(rules.its.abatementRate)));
      if (rules.its.deductEmployeePension) {
        const pension = fresh.lines
          .filter(
            (line) =>
              line.code === codes.CNPS_PENSION_EMPLOYEE ||
              (line.section === "EMPLOYEE_CONTRIBUTION" && /retraite/i.test(line.label)),
          )
          .reduce((sum, line) => sum.plus(line.amount.toString()), new D(0));
        itsBase = itsBase.minus(pension);
        if (itsBase.lessThan(0)) itsBase = new D(0);
      }

      let itsGross = new D(0);
      for (const bracket of rules.its.brackets) {
        if (itsBase.lessThanOrEqualTo(bracket.from)) break;
        const upper = bracket.to === null ? itsBase : itsBase.lessThan(bracket.to) ? itsBase : bracket.to;
        itsGross = itsGross.plus(upper.minus(bracket.from).mul(bracket.rate));
      }
      const itsBeforeRcf = roundFcfa(itsGross);
      const snapshot = fresh.employeeSnapshot as { taxParts?: string | number | null };
      const taxParts = new D(snapshot.taxParts ?? 1);
      let familyReduction = new D(0);
      for (const reduction of rules.its.familyReductions) {
        if (reduction.parts.lessThanOrEqualTo(taxParts)) familyReduction = reduction.amount;
      }
      const showIts = itsBeforeRcf.greaterThan(familyReduction);
      const netIts = showIts ? itsBeforeRcf.minus(familyReduction) : new D(0);

      const itsLines = fresh.lines.filter(
        (line) => line.code === codes.ITS || line.code === "4010" || /\bits\b/i.test(line.label),
      );
      const rcfLines = fresh.lines.filter(
        (line) =>
          line.code === codes.FAMILY_TAX_REDUCTION ||
          line.code === "4011" ||
          /charges de famille|réduction pour charges/i.test(line.label),
      );

      const sortOrder = fresh.lines.reduce((max, line) => Math.max(max, line.sortOrder), 0);
      if (!showIts) {
        const removeIds = [...itsLines, ...rcfLines].map((line) => line.id);
        if (removeIds.length > 0) {
          await tx.payslipLine.deleteMany({
            where: { payslipId, organizationId, id: { in: removeIds } },
          });
          changed = true;
        }
      } else {
        const keepIts = itsLines[0];
        const extraIts = itsLines.slice(1);
        if (extraIts.length > 0) {
          await tx.payslipLine.deleteMany({
            where: { payslipId, organizationId, id: { in: extraIts.map((line) => line.id) } },
          });
          changed = true;
        }
        const itsData = {
          code: codes.ITS,
          label: "Impôt sur traitements et salaires (ITS)",
          section: "TAX" as const,
          base: itsBase.toString(),
          amount: itsBeforeRcf.toString(),
          note: `${taxParts.toString()} part(s)`,
        };
        if (!keepIts) {
          await tx.payslipLine.create({
            data: { organizationId, payslipId, ...itsData, sortOrder: sortOrder + 1 },
          });
          changed = true;
        } else if (
          Number(keepIts.amount) !== Number(itsData.amount) ||
          Number(keepIts.base ?? 0) !== Number(itsData.base) ||
          keepIts.code !== itsData.code
        ) {
          await tx.payslipLine.update({ where: { id: keepIts.id }, data: itsData });
          changed = true;
        }

        const showRcf = familyReduction.greaterThan(0);
        const keepRcf = rcfLines[0];
        const extraRcf = rcfLines.slice(1);
        if (extraRcf.length > 0) {
          await tx.payslipLine.deleteMany({
            where: { payslipId, organizationId, id: { in: extraRcf.map((line) => line.id) } },
          });
          changed = true;
        }
        if (!showRcf && keepRcf) {
          await tx.payslipLine.delete({ where: { id: keepRcf.id } });
          changed = true;
        } else if (showRcf) {
          const rcfData = {
            code: codes.FAMILY_TAX_REDUCTION,
            label: "Réduction pour charges de famille (RCF)",
            section: "TAX" as const,
            base: taxParts.toString(),
            amount: familyReduction.negated().toString(),
          };
          if (!keepRcf) {
            await tx.payslipLine.create({
              data: { organizationId, payslipId, ...rcfData, sortOrder: sortOrder + 2 },
            });
            changed = true;
          } else if (
            Number(keepRcf.amount) !== Number(rcfData.amount) ||
            keepRcf.code !== rcfData.code
          ) {
            await tx.payslipLine.update({ where: { id: keepRcf.id }, data: rcfData });
            changed = true;
          }
        }
      }

      if (
        Number(fresh.itsBase) !== Number(itsBase) ||
        Number(fresh.taxableGross) !== taxableGross ||
        Number(fresh.its) !== Number(netIts)
      ) {
        await tx.payslip.update({
          where: { id: payslipId },
          data: {
            itsBase: itsBase.toString(),
            taxableGross: String(taxableGross),
            its: netIts.toString(),
          },
        });
        changed = true;
      }
    }, INTERACTIVE_TX);
  });

  if (changed) await recomputePayslipTotals(organizationId, payslipId);
  return changed;
}
