import "server-only";
import {
  D,
  DEFAULT_MONTHLY_HOURS,
  HOURLY_BASE_FORMULA,
  hourlyBaseParts,
  resolveHourlyBaseItem,
} from "@nova/payroll-engine";
import { db, INTERACTIVE_TX } from "@/lib/db";
import { isBaseSalaryPayslipLine, isHourlyBaseSalaryLine } from "@/lib/labels";
import { allowClosedPayslipWrite, withClosedPayslipWriteTx } from "@/lib/payroll/closed-writes";
import { employerBulletinLines, employerSalaryColumnsSwapped } from "@/lib/payroll/employer-bulletin";

const ensuredItems = new Map<string, { code: string; label: string }>();

function monthlyHoursOf(calcInput: unknown): string {
  if (!calcInput || typeof calcInput !== "object") return DEFAULT_MONTHLY_HOURS;
  const contract = (calcInput as { contract?: { monthlyHours?: unknown } }).contract;
  const raw = contract?.monthlyHours;
  if (raw === null || raw === undefined || String(raw).trim() === "") return DEFAULT_MONTHLY_HOURS;
  const hours = new D(String(raw));
  if (!hours.isFinite() || hours.lessThanOrEqualTo(0)) return DEFAULT_MONTHLY_HOURS;
  return hours.toString();
}

function sameMoney(left: { toString(): string } | string | null, right: string): boolean {
  if (left === null) return false;
  return new D(left.toString()).equals(new D(right));
}

/** Create or reuse the hourly-base rubrique on one company plan. */
export async function ensureHourlyBaseSalaryItem(
  organizationId: string,
): Promise<{ code: string; label: string }> {
  const cached = ensuredItems.get(organizationId);
  if (cached) return cached;

  const items = await db.payrollItem.findMany({
    where: { organizationId },
    select: { id: true, code: true, label: true, active: true },
  });
  const resolved = resolveHourlyBaseItem(items);
  const existing = items.find((item) => item.code === resolved.code && isHourlyBaseSalaryLine(item));
  if (existing) {
    if (!existing.active) {
      await db.payrollItem.update({ where: { id: existing.id }, data: { active: true } });
    }
    const item = { code: existing.code, label: existing.label };
    ensuredItems.set(organizationId, item);
    return item;
  }

  await db.payrollItem.create({
    data: {
      organizationId,
      code: resolved.code,
      label: resolved.label,
      description:
        "Heures mensuelles multipliées par le taux horaire. Affiché sous le salaire catégoriel. Le montant reprend le salaire déjà compté dans le brut.",
      kind: "GAIN",
      calc: "AMOUNT",
      taxable: true,
      cnpsSubject: true,
      sortOrder: 2,
      active: true,
    },
  });
  const item = { code: resolved.code, label: resolved.label };
  ensuredItems.set(organizationId, item);
  return item;
}

/**
 * Put the hourly base line immediately after the categorical salary.
 * Base = monthly hours, rate = hourly rate, amount = hours × rate.
 * The amount is already included in the categorical salary, so totals ignore this line.
 */
export async function ensurePayslipHourlyBaseLine(
  organizationId: string,
  payslipId: string,
): Promise<boolean> {
  const item = await ensureHourlyBaseSalaryItem(organizationId);
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    select: {
      id: true,
      type: true,
      calcInput: true,
      period: { select: { status: true } },
      lines: {
        select: {
          id: true,
          code: true,
          label: true,
          section: true,
          base: true,
          rate: true,
          amount: true,
          formula: true,
          note: true,
          sortOrder: true,
          manual: true,
        },
      },
    },
  });
  if (!payslip) return false;

  if (payslip.type === "EMPLOYER") {
    return ensureEmployerHourlySalaryLine(organizationId, payslipId, payslip, item);
  }

  const salary = payslip.lines.find(
    (line) => line.section === "EARNING" && isBaseSalaryPayslipLine(line),
  );
  if (!salary) return false;

  const parts = hourlyBaseParts(salary.amount.toString(), monthlyHoursOf(payslip.calcInput));
  const hours = parts.hours.toString();
  const rate = parts.rate.toString();
  const amount = parts.amount.toString();
  const note = `${hours} h × ${parts.rate.toDecimalPlaces(2).toString()}`;
  const targetSort = salary.sortOrder + 1;
  const hourlyLines = payslip.lines.filter((line) => isHourlyBaseSalaryLine(line));
  const hourly = hourlyLines[0];
  const collision = payslip.lines.some(
    (line) => line.id !== hourly?.id && line.sortOrder === targetSort,
  );
  const extras = hourlyLines.slice(1);
  const alreadyShown =
    hourly &&
    extras.length === 0 &&
    hourly.code === item.code &&
    hourly.label === item.label &&
    sameMoney(hourly.base, hours) &&
    sameMoney(hourly.rate, rate) &&
    sameMoney(hourly.amount, amount) &&
    (hourly.formula?.trim() || "") === HOURLY_BASE_FORMULA &&
    hourly.sortOrder === targetSort &&
    !collision;
  if (alreadyShown) return false;

  await db.$transaction(async (tx) => {
      await allowClosedPayslipWrite(tx, payslip.period.status === "CLOSED");
      await tx.$queryRaw`
        SELECT id FROM "Payslip"
        WHERE id = ${payslipId} AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;
      const fresh = await tx.payslipLine.findMany({
        where: { payslipId, organizationId },
        select: { id: true, label: true, section: true, sortOrder: true },
      });
      const salaryLine = fresh.find(
        (line) => line.section === "EARNING" && isBaseSalaryPayslipLine(line),
      );
      if (!salaryLine) return;
      const sortOrder = salaryLine.sortOrder + 1;
      const current = fresh.filter((line) => isHourlyBaseSalaryLine(line));
      const keep = current[0];
      for (const extra of current.slice(1)) {
        await tx.payslipLine.delete({ where: { id: extra.id } });
      }
      const needsBump = fresh.some(
        (line) => line.id !== keep?.id && line.sortOrder >= sortOrder && !isHourlyBaseSalaryLine(line),
      );
      if (needsBump && (!keep || keep.sortOrder !== sortOrder || fresh.some((line) => line.id !== keep.id && line.sortOrder === sortOrder))) {
        const toBump = fresh.filter(
          (line) => line.id !== keep?.id && line.sortOrder >= sortOrder && !isHourlyBaseSalaryLine(line),
        );
        for (const line of toBump) {
          await tx.payslipLine.update({
            where: { id: line.id },
            data: { sortOrder: line.sortOrder + 1 },
          });
        }
      }
      const data = {
        code: item.code,
        label: item.label,
        section: "EARNING" as const,
        base: hours,
        rate,
        amount,
        formula: HOURLY_BASE_FORMULA,
        note,
        sortOrder,
      };
      if (keep) {
        await tx.payslipLine.update({ where: { id: keep.id }, data });
      } else {
        await tx.payslipLine.create({
          data: { organizationId, payslipId, ...data },
        });
      }
    }, INTERACTIVE_TX);
  return true;
}

function contractSalaryOf(calcInput: unknown): string | null {
  if (!calcInput || typeof calcInput !== "object") return null;
  const raw = (calcInput as { contract?: { baseSalary?: unknown } }).contract?.baseSalary;
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const salary = new D(String(raw));
  if (!salary.isFinite() || salary.isNegative()) return null;
  return salary.toString();
}

/**
 * Bulletin Employer: Salaire base horaire is the paid salary.
 * Leave hours, rate and amount as edited; only restore the line if it is missing
 * and drop a leftover salaire de base.
 */
async function ensureEmployerHourlySalaryLine(
  organizationId: string,
  payslipId: string,
  payslip: {
    calcInput: unknown;
    period: { status: string };
    lines: Array<{
      id: string;
      code: string;
      label: string;
      section: string;
      base: { toString(): string } | null;
      rate: { toString(): string } | null;
      amount: { toString(): string };
      formula: string | null;
      note: string | null;
      sortOrder: number;
      manual: boolean;
    }>;
  },
  item: { code: string; label: string },
): Promise<boolean> {
  const hourlyLines = payslip.lines.filter((line) => isHourlyBaseSalaryLine(line));
  const leftoverBase = payslip.lines.filter(
    (line) => line.section === "EARNING" && isBaseSalaryPayslipLine(line) && !line.manual,
  );
  const keep = hourlyLines[0];
  const extras = hourlyLines.slice(1);
  const formulaMissing = Boolean(keep) && !(keep.formula?.trim());
  const labelMissing = Boolean(keep) && (keep.code !== item.code || keep.label !== item.label);
  const columnsSwapped = Boolean(
    keep &&
      employerSalaryColumnsSwapped({
        base: keep.base?.toString() ?? null,
        rate: keep.rate?.toString() ?? null,
        note: keep.note,
      }),
  );
  const hoursForCheck = columnsSwapped ? keep?.base?.toString() : keep?.rate?.toString();
  const rateForCheck = columnsSwapped ? keep?.rate?.toString() : keep?.base?.toString();
  const rateDrift = Boolean(
    keep &&
      hoursForCheck &&
      rateForCheck &&
      !new D(hoursForCheck).mul(rateForCheck).toDecimalPlaces(0).equals(new D(keep.amount.toString()).toDecimalPlaces(0)),
  );
  if (
    keep &&
    extras.length === 0 &&
    leftoverBase.length === 0 &&
    !formulaMissing &&
    !labelMissing &&
    !columnsSwapped &&
    !rateDrift
  ) {
    return false;
  }

  const salaryAmount = keep?.amount.toString() ?? contractSalaryOf(payslip.calcInput);
  if (!keep && !salaryAmount) {
    if (leftoverBase.length === 0) return false;
    return dropEmployerBaseLines(organizationId, payslipId, payslip, leftoverBase);
  }

  await db.$transaction(async (tx) => {
      await allowClosedPayslipWrite(tx, payslip.period.status === "CLOSED");
      await tx.$queryRaw`
        SELECT id FROM "Payslip"
        WHERE id = ${payslipId} AND "organizationId" = ${organizationId}
        FOR UPDATE
      `;
      for (const line of leftoverBase) {
        await tx.payslipLine.delete({ where: { id: line.id } });
      }
      for (const extra of extras) {
        await tx.payslipLine.delete({ where: { id: extra.id } });
      }
      if (keep) {
        const swapped = employerSalaryColumnsSwapped({
          base: keep.base?.toString() ?? null,
          rate: keep.rate?.toString() ?? null,
          note: keep.note,
        });
        const hours = swapped ? keep.base?.toString() ?? null : keep.rate?.toString() ?? null;
        const storedRate = swapped ? keep.rate?.toString() ?? null : keep.base?.toString() ?? null;
        const preciseRate =
          hours && keep.amount
            ? hourlyBaseParts(keep.amount.toString(), hours).rate.toString()
            : storedRate;
        const rateDrift =
          Boolean(hours && storedRate && preciseRate) &&
          !new D(hours!).mul(storedRate!).toDecimalPlaces(0).equals(new D(keep.amount.toString()).toDecimalPlaces(0));
        await tx.payslipLine.update({
          where: { id: keep.id },
          data: {
            code: item.code,
            label: item.label,
            formula: keep.formula?.trim() || HOURLY_BASE_FORMULA,
            ...(swapped || rateDrift
              ? {
                  base: preciseRate ?? storedRate,
                  rate: hours,
                  note:
                    hours && (preciseRate || storedRate)
                      ? `${hours} h × ${Number(preciseRate ?? storedRate).toFixed(2)}`
                      : keep.note,
                }
              : {}),
          },
        });
        return;
      }
      const hours = monthlyHoursOf(payslip.calcInput);
      const prepared = employerBulletinLines(
        [
          {
            code: "1000",
            label: "Salaire de base",
            section: "EARNING",
            base: salaryAmount,
            rate: null,
            amount: salaryAmount ?? "0",
            formula: null,
            note: null,
            sortOrder: 1,
          },
        ],
        hours,
        item,
      );
      const paid = prepared[0];
      if (!paid) return;
      await tx.payslipLine.create({
        data: {
          organizationId,
          payslipId,
          code: paid.code,
          label: paid.label,
          section: "EARNING",
          base: paid.base,
          rate: paid.rate,
          amount: paid.amount,
          formula: paid.formula,
          note: paid.note,
          sortOrder: paid.sortOrder,
        },
      });
    }, INTERACTIVE_TX);
  return true;
}

async function dropEmployerBaseLines(
  organizationId: string,
  payslipId: string,
  payslip: { period: { status: string } },
  leftoverBase: Array<{ id: string }>,
): Promise<boolean> {
  await withClosedPayslipWriteTx(payslip.period.status === "CLOSED", async (tx) => {
    await tx.payslipLine.deleteMany({
      where: { organizationId, payslipId, id: { in: leftoverBase.map((line) => line.id) } },
    });
  });
  return leftoverBase.length > 0;
}

/** Apply the hourly base line to every bulletin of every company. */
export async function ensureHourlyBaseSalaryForAllOrganizations(): Promise<void> {
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    await ensureHourlyBaseSalaryItem(organization.id);
    const payslips = await db.payslip.findMany({
      where: { organizationId: organization.id },
      select: { id: true },
    });
    for (const payslip of payslips) {
      await ensurePayslipHourlyBaseLine(organization.id, payslip.id);
    }
  }
}
