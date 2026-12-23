import "server-only";
import { db } from "@/lib/db";
import { withClosedPayslipWriteTx } from "@/lib/payroll/closed-writes";
import {
  exceptionalLineVisibleOnPayslip,
  isCongesRemovedPayslipLine,
  isCongesReplacedPayslipLine,
  isExceptionalPayrollItem,
  isGratificationPayrollItem,
  isGratificationRemovedPayslipLine,
  isLeaveAllowancePayslipLine,
  payrollItemLabelKey,
} from "@/lib/labels";
import { ensureExceptionalPayrollItems } from "@/lib/payroll/exceptional-items";
import { gratificationLineFormula } from "@/lib/payroll/gratification-nombre";
import { recomputePayslipTotals } from "@/lib/payroll/payslip-totals";

type OrderedLine = { id: string; label: string; sortOrder: number };

/** Gratification is the first earning line on a bulletin de gratification. */
function gratificationAnchor(_lines: OrderedLine[]): number {
  return 0;
}

function gratificationNeedsPlacement(lines: OrderedLine[]): boolean {
  const gratification = lines.find((line) => isGratificationPayrollItem(line));
  if (!gratification) return true;
  const target = gratificationAnchor(lines) + 1;
  if (gratification.sortOrder !== target) return true;
  return lines.some((line) => line.id !== gratification.id && line.sortOrder === target);
}

async function placeGratificationLine(
  organizationId: string,
  payslipId: string,
  closed: boolean,
): Promise<boolean> {
  await ensureExceptionalPayrollItems(organizationId);
  const [payslip, planItems] = await Promise.all([
    db.payslip.findFirst({
      where: { id: payslipId, organizationId, type: "GRATIFICATION" },
      select: {
        lines: { select: { id: true, label: true, sortOrder: true } },
      },
    }),
    db.payrollItem.findMany({
      where: { organizationId, active: true },
      select: { code: true, label: true, kind: true, defaultFormula: true },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
  ]);
  if (!payslip || !gratificationNeedsPlacement(payslip.lines)) return false;

  const planItem =
    planItems.find((item) => isGratificationPayrollItem(item)) ?? {
      code: "1006",
      label: "Gratification",
      kind: "GAIN" as const,
      defaultFormula: null,
    };

  await withClosedPayslipWriteTx(closed, async (tx) => {
    const lines = await tx.payslipLine.findMany({
      where: { payslipId, organizationId },
      select: { id: true, label: true, sortOrder: true },
    });
    let gratification = lines.find((line) => isGratificationPayrollItem(line));
    if (!gratification) {
      const created = await tx.payslipLine.create({
        data: {
          organizationId,
          payslipId,
          code: planItem.code,
          label: planItem.label,
          section: planItem.kind === "DEDUCTION" ? "DEDUCTION" : "EARNING",
          base: null,
          rate: null,
          amount: "0",
          formula: gratificationLineFormula(planItem.defaultFormula),
          note: null,
          sortOrder: gratificationAnchor(lines) + 1,
        },
        select: { id: true, label: true, sortOrder: true },
      });
      gratification = created;
      lines.push(created);
    }

    const anchor = gratificationAnchor(lines);
    const target = anchor + 1;
    const toShift = lines.filter(
      (line) => line.id !== gratification.id && line.sortOrder > anchor,
    );
    for (const line of toShift) {
      await tx.payslipLine.update({
        where: { id: line.id },
        data: { sortOrder: line.sortOrder + 1 },
      });
    }
    if (gratification.sortOrder !== target) {
      await tx.payslipLine.update({
        where: { id: gratification.id },
        data: { sortOrder: target },
      });
    }
  });

  await recomputePayslipTotals(organizationId, payslipId);
  return true;
}

/**
 * Bulletin de congés shows Allocation de congé, including a zero amount.
 * Gratification stays off the bulletin de congés.
 * N° 9000, 5010, 3040 and 3041 stay off the bulletin de congés.
 * A bulletin de gratification keeps Gratification and drops Salaire de base, Prime d'ancienneté,
 * Indemnité de transport, CMU part salariale, and N° 3031, 3032, 3033, 3041, 1010 and 9010.
 * Other bulletin types drop the lines that do not belong on them.
 */
export async function ensurePayslipExceptionalLines(
  organizationId: string,
  payslipId: string,
): Promise<boolean> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    include: {
      period: { select: { status: true } },
      lines: { select: { id: true, code: true, label: true, amount: true, sortOrder: true, manual: true, rubrique: true } },
    },
  });
  if (!payslip) return false;

  const planItems = await db.payrollItem.findMany({
    where: { organizationId, active: true },
    select: { code: true, label: true, kind: true, sortOrder: true, defaultFormula: true },
    orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
  });

  const hiddenIds = payslip.lines
    .filter((line) => {
      if (payslip.type === "CONGES" && isGratificationPayrollItem(line)) return true;
      if (payslip.type === "CONGES" && isCongesRemovedPayslipLine(line)) return true;
      if (payslip.type === "GRATIFICATION" && isGratificationRemovedPayslipLine(line)) return true;
      return !line.manual && !line.rubrique && !exceptionalLineVisibleOnPayslip(line, payslip.type);
    })
    .map((line) => line.id);
  const removedGratificationSalary = payslip.lines.some(
    (line) => payslip.type === "GRATIFICATION" && isGratificationRemovedPayslipLine(line),
  );
  const removedCongesLines = payslip.lines.some(
    (line) => payslip.type === "CONGES" && isCongesRemovedPayslipLine(line),
  );

  const usedLabels = new Set(payslip.lines.map((line) => payrollItemLabelKey(line.label)));
  const usedCodes = new Set(payslip.lines.map((line) => line.code.trim()));
  const missing =
    payslip.type === "CONGES"
      ? planItems.filter((item) => {
          if (!isExceptionalPayrollItem(item) || isGratificationPayrollItem(item)) return false;
          if (usedCodes.has(item.code)) return false;
          const key = payrollItemLabelKey(item.label);
          return !key || !usedLabels.has(key);
        })
      : [];

  const replaced =
    payslip.type === "CONGES"
      ? payslip.lines.filter((line) => !line.manual && !line.rubrique && isCongesReplacedPayslipLine(line))
      : [];

  const gratificationWork =
    payslip.type === "GRATIFICATION" && gratificationNeedsPlacement(payslip.lines);

  if (
    hiddenIds.length === 0 &&
    missing.length === 0 &&
    replaced.length === 0 &&
    !gratificationWork &&
    !removedGratificationSalary &&
    !removedCongesLines
  ) {
    return false;
  }

  if (hiddenIds.length > 0 || missing.length > 0 || replaced.length > 0) {
    await withClosedPayslipWriteTx(payslip.period.status === "CLOSED", async (tx) => {
      if (hiddenIds.length > 0) {
        await tx.payslipLine.deleteMany({
          where: { payslipId, organizationId, id: { in: hiddenIds } },
        });
      }
      if (missing.length > 0) {
        let sortOrder = payslip.lines.reduce((max, line) => Math.max(max, line.sortOrder), 0);
        await tx.payslipLine.createMany({
          data: missing.map((item) => {
            sortOrder += 1;
            return {
              organizationId,
              payslipId,
              code: item.code,
              label: item.label,
              section: item.kind === "DEDUCTION" ? "DEDUCTION" : "EARNING",
              base: null,
              rate: null,
              amount: "0",
              formula: item.defaultFormula?.trim() || null,
              note: null,
              sortOrder,
            };
          }),
        });
      }
      if (replaced.length > 0) {
        const moved = replaced.reduce((sum, line) => sum + Number(line.amount), 0);
        const lines = await tx.payslipLine.findMany({
          where: { payslipId, organizationId },
          select: { id: true, label: true, amount: true },
        });
        const allocation = lines.find((line) => isLeaveAllowancePayslipLine(line));
        if (allocation && moved !== 0) {
          const nextAmount = Number(allocation.amount) + moved;
          await tx.payslipLine.update({
            where: { id: allocation.id },
            data: { amount: String(nextAmount), base: String(nextAmount), rate: null },
          });
        }
        await tx.payslipLine.deleteMany({
          where: { payslipId, organizationId, id: { in: replaced.map((line) => line.id) } },
        });
      }
    });
  }

  if (payslip.type === "GRATIFICATION") {
    await placeGratificationLine(organizationId, payslipId, payslip.period.status === "CLOSED");
  }

  if (removedGratificationSalary || removedCongesLines) {
    const { refreshPayslipStatutoryAmounts } = await import("@/lib/payroll/recurring-lines");
    await refreshPayslipStatutoryAmounts(organizationId, payslipId);
  } else {
    await recomputePayslipTotals(organizationId, payslipId);
  }
  return true;
}

/** Keep Gratification first, without the lines that stay off a bulletin de gratification, for one company. */
export async function ensureGratificationBulletinLines(organizationId: string): Promise<void> {
  const payslips = await db.payslip.findMany({
    where: { organizationId, type: "GRATIFICATION" },
    select: { id: true },
  });
  for (const payslip of payslips) {
    await ensurePayslipExceptionalLines(organizationId, payslip.id);
  }
}

/** Keep the gratification formula Base × Taux × Nombre on the plan and on every gratification bulletin. */
export async function ensureGratificationFormulas(organizationId: string): Promise<void> {
  const items = await db.payrollItem.findMany({
    where: { organizationId },
    select: { id: true, label: true, defaultFormula: true },
  });
  for (const item of items) {
    if (!isGratificationPayrollItem(item)) continue;
    const next = gratificationLineFormula(item.defaultFormula);
    if ((item.defaultFormula?.trim() || "") === next) continue;
    await db.payrollItem.update({
      where: { id: item.id },
      data: { defaultFormula: next },
    });
  }

  const lines = await db.payslipLine.findMany({
    where: { organizationId, payslip: { type: "GRATIFICATION" } },
    select: {
      id: true,
      label: true,
      formula: true,
      payslip: { select: { period: { select: { status: true } } } },
    },
  });
  for (const line of lines) {
    if (!isGratificationPayrollItem(line)) continue;
    const next = gratificationLineFormula(line.formula);
    if ((line.formula?.trim() || "") === next) continue;
    const closed = line.payslip.period.status === "CLOSED";
    await withClosedPayslipWriteTx(closed, async (tx) => {
      await tx.payslipLine.update({
        where: { id: line.id },
        data: { formula: next },
      });
    });
  }
}

/** Keep the gratification formula on every company plan and bulletin. */
export async function ensureGratificationFormulasForAllOrganizations(): Promise<void> {
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    await ensureGratificationFormulas(organization.id);
  }
}

/** Keep Gratification, without the lines that stay off a bulletin de gratification. */
export async function ensureGratificationBulletinsForAllOrganizations(): Promise<void> {
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    await ensureGratificationBulletinLines(organization.id);
  }
}

/** Keep N° 9000, 5010, 3040 and 3041 off every bulletin de congés of one company. */
export async function ensureCongesBulletinLines(organizationId: string): Promise<void> {
  const payslips = await db.payslip.findMany({
    where: { organizationId, type: "CONGES" },
    select: { id: true },
  });
  for (const payslip of payslips) {
    await ensurePayslipExceptionalLines(organizationId, payslip.id);
  }
}

/** Keep N° 9000, 5010, 3040 and 3041 off every bulletin de congés. */
export async function ensureCongesBulletinsForAllOrganizations(): Promise<void> {
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    await ensureCongesBulletinLines(organization.id);
  }
}

/** Drop Gratification from every bulletin de congés of one company. */
export async function removeCongesGratificationLines(organizationId: string): Promise<void> {
  const lines = await db.payslipLine.findMany({
    where: { organizationId, payslip: { type: "CONGES" } },
    select: { payslipId: true, label: true },
  });
  const payslipIds = new Set(
    lines.filter((line) => isGratificationPayrollItem(line)).map((line) => line.payslipId),
  );
  for (const payslipId of payslipIds) {
    await ensurePayslipExceptionalLines(organizationId, payslipId);
  }
}

/** Drop Gratification from every bulletin de congés. */
export async function removeCongesGratificationForAllOrganizations(): Promise<void> {
  const organizations = await db.organization.findMany({ select: { id: true } });
  for (const organization of organizations) {
    await removeCongesGratificationLines(organization.id);
  }
}
