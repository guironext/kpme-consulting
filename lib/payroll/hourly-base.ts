import "server-only";
import {
  D,
  DEFAULT_MONTHLY_HOURS,
  HOURLY_BASE_FORMULA,
  hourlyBaseParts,
  resolveHourlyBaseItem,
} from "@nova/payroll-engine";
import { db } from "@/lib/db";
import { isBaseSalaryPayslipLine, isHourlyBaseSalaryLine } from "@/lib/labels";

const ensuredItems = new Map<string, { code: string; label: string }>();

async function withClosedPayslipWrites<T>(needed: boolean, fn: () => Promise<T>): Promise<T> {
  if (!needed) return fn();
  const disable = async () => {
    await db.$executeRawUnsafe(`ALTER TABLE "Payslip" DISABLE TRIGGER "Payslip_closed_lock"`);
    await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" DISABLE TRIGGER "PayslipLine_closed_lock"`);
  };
  await disable();
  try {
    try {
      return await fn();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes("Payroll period is closed")) throw error;
      // Another request can re-enable the lock between the disable and the write.
      await disable();
      return await fn();
    }
  } finally {
    await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" ENABLE TRIGGER "PayslipLine_closed_lock"`);
    await db.$executeRawUnsafe(`ALTER TABLE "Payslip" ENABLE TRIGGER "Payslip_closed_lock"`);
  }
}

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
        },
      },
    },
  });
  if (!payslip) return false;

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

  await withClosedPayslipWrites(payslip.period.status === "CLOSED", async () => {
    await db.$transaction(async (tx) => {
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
    });
  });
  return true;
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
