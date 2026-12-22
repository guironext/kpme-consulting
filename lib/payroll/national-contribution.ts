import "server-only";
import { resolvePayslipSystemCodes, roundFcfa } from "@nova/payroll-engine";
import { db, INTERACTIVE_TX } from "@/lib/db";
import { toIsoDate } from "@/lib/format";
import { totalsFromLines } from "@/lib/payroll/formula-catalog";

function periodEnd(year: number, month: number): string {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
}

const RULE_CODE = "TAX_NATIONAL_CONTRIBUTION_RATE";
const DEFAULT_RATE = 0.012;
const RULE_FROM = new Date("2024-01-01T00:00:00.000Z");

function labelKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isNationalContributionLine(line: { code: string; label: string }, cnCode: string): boolean {
  const label = labelKey(line.label);
  return (
    line.code.trim() === cnCode ||
    line.code.trim() === "2022" ||
    /contribution national/.test(label) ||
    label === "cn" ||
    /^cn /.test(label)
  );
}

/** Every company gets the 1.2 % CN rate, including companies created before this parameter existed. */
export async function ensureNationalContributionRule(organizationId: string): Promise<void> {
  const existing = await db.legalRule.findFirst({
    where: { organizationId, code: RULE_CODE },
    select: { id: true },
  });
  if (existing) return;
  await db.legalRule.create({
    data: {
      organizationId,
      code: RULE_CODE,
      label: "Contribution nationale (CN) – taux patronal",
      unit: "RATE",
      group: "TAXES",
      value: String(DEFAULT_RATE),
      effectiveFrom: RULE_FROM,
      source: "CGI art. 146",
    },
  });
}

async function nationalContributionRate(organizationId: string, asOf: string): Promise<number> {
  await ensureNationalContributionRule(organizationId);
  const rows = await db.legalRule.findMany({
    where: { organizationId, code: RULE_CODE },
    select: { value: true, effectiveFrom: true },
    orderBy: { effectiveFrom: "desc" },
  });
  const match = rows.find((row) => toIsoDate(row.effectiveFrom) <= asOf);
  const rate = Number(match?.value ?? DEFAULT_RATE);
  return Number.isFinite(rate) && rate >= 0 ? rate : DEFAULT_RATE;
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

/**
 * Put the employer Contribution nationale on a bulletin and keep employer totals in sync.
 * Net pay is unchanged: CN is paid by the employer, at 1.2 % of the taxable gross.
 */
export async function ensurePayslipNationalContribution(
  organizationId: string,
  payslipId: string,
): Promise<boolean> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    select: { id: true, period: { select: { status: true, year: true, month: true } } },
  });
  if (!payslip) return false;

  const asOf = periodEnd(payslip.period.year, payslip.period.month);
  const [items, rate] = await Promise.all([
    db.payrollItem.findMany({
      where: { organizationId },
      select: { code: true, label: true },
    }),
    nationalContributionRate(organizationId, asOf),
  ]);
  const cnCode = resolvePayslipSystemCodes(items).NATIONAL_CONTRIBUTION;
  const cnItem = items.find((item) => item.code === cnCode);
  const label = cnItem?.label?.trim() || "CN contribution nationale";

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

      const base = Number(fresh.taxableGross);
      const amount = roundFcfa(base * rate).toString();
      const ratePercent = String(Math.round(rate * 10000) / 100);
      const existing = fresh.lines.filter((line) => isNationalContributionLine(line, cnCode));
      const keep = existing[0];
      const duplicates = existing.slice(1);

      if (duplicates.length > 0) {
        await tx.payslipLine.deleteMany({
          where: { payslipId, organizationId, id: { in: duplicates.map((line) => line.id) } },
        });
        changed = true;
      }

      if (!keep) {
        const sortOrder = fresh.lines.reduce((max, line) => Math.max(max, line.sortOrder), 0) + 1;
        await tx.payslipLine.create({
          data: {
            organizationId,
            payslipId,
            code: cnCode,
            label,
            section: "EMPLOYER_TAX",
            base: String(base),
            rate: ratePercent,
            amount,
            formula: "BASE * RATE / 100",
            sortOrder,
          },
        });
        changed = true;
      } else if (Number(keep.amount) === 0 && Number(amount) !== 0) {
        await tx.payslipLine.update({
          where: { id: keep.id },
          data: {
            code: cnCode,
            label,
            section: "EMPLOYER_TAX",
            base: String(base),
            rate: ratePercent,
            amount,
            formula: keep.formula?.trim() || "BASE * RATE / 100",
          },
        });
        changed = true;
      } else if (keep.section !== "EMPLOYER_TAX" || keep.code !== cnCode) {
        await tx.payslipLine.update({
          where: { id: keep.id },
          data: { code: cnCode, section: "EMPLOYER_TAX" },
        });
        changed = true;
      }

      if (!changed) return;

      const lines = await tx.payslipLine.findMany({
        where: { payslipId, organizationId },
        select: { code: true, label: true, section: true, amount: true, rubrique: true },
      });
      const planItems = await tx.payrollItem.findMany({
        where: { organizationId },
        select: { code: true, label: true, kind: true, taxable: true, cnpsSubject: true, active: true },
      });
      const totals = totalsFromLines(
        lines.map((line) => ({
          code: line.code,
          label: line.label,
          section: line.section,
          amount: line.amount.toString(),
          rubrique: line.rubrique,
        })),
        planItems,
      );
      await tx.payslip.update({
        where: { id: payslipId },
        data: {
          employerTaxes: String(totals.employerTaxes),
          employerCost: String(totals.employerCost),
        },
      });
    }, INTERACTIVE_TX);
  });

  return changed;
}

export async function ensurePeriodNationalContribution(organizationId: string, periodId: string): Promise<void> {
  await ensureNationalContributionRule(organizationId);
  const payslips = await db.payslip.findMany({
    where: { organizationId, periodId },
    select: { id: true },
  });
  for (const payslip of payslips) {
    await ensurePayslipNationalContribution(organizationId, payslip.id);
  }
}
