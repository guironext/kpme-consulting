import "server-only";
import { D, dec, resolvePayslipSystemCodes, roundFcfa, type Dec } from "@nova/payroll-engine";
import { db, INTERACTIVE_TX } from "@/lib/db";
import { exceptionalLineVisibleOnPayslip, isBaseSalaryPayslipLine, isHourlyBaseSalaryLine } from "@/lib/labels";
import { loadDefaultFormulas } from "@/lib/payroll/formula-catalog";
import { ensurePayslipItsAbatement } from "@/lib/payroll/its-abatement";
import { ensurePayslipNationalContribution } from "@/lib/payroll/national-contribution";
import { recomputePayslipTotals } from "@/lib/payroll/payslip-totals";
import { loadRules, periodBounds } from "@/lib/payroll/service";

type Money = { toString(): string } | null;

type PlanItem = {
  id: string;
  code: string;
  label: string;
  kind: "GAIN" | "DEDUCTION";
  calc: "AMOUNT" | "OVERTIME" | "ABSENCE_DAYS" | "RATE_OF_BASE";
  taxable: boolean;
  cnpsSubject: boolean;
  exemptCeiling: Money;
  inKind: boolean;
  defaultRate: Money;
  overtimeCoefficient: Money;
  defaultFormula: string | null;
  sortOrder: number;
};

type ElementValues = {
  amount: Money;
  quantity: Money;
  rate: Money;
};

type ComputedLine = {
  code: string;
  label: string;
  section: "EARNING" | "DEDUCTION";
  base: string | null;
  rate: string | null;
  amount: string;
  formula: string | null;
  note: string | null;
  sortOrder: number;
};

function periodEnd(year: number, month: number): string {
  return periodBounds(year, month).end;
}

function asDate(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

function money(value: Money): string | null {
  if (value === null || value === undefined) return null;
  const text = value.toString().trim();
  return text === "" ? null : text;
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

function minDec(a: Dec, b: Dec): Dec {
  return a.lessThan(b) ? a : b;
}

function maxDec(a: Dec, b: Dec): Dec {
  return a.greaterThan(b) ? a : b;
}

function pct(fraction: Dec): string {
  return fraction.mul(100).toString();
}

function contractInput(calcInput: unknown): {
  baseSalary: string | null;
  monthlyHours: string | null;
  workAccidentRate: string | null;
} {
  const contract = (calcInput as { contract?: Record<string, unknown> } | null)?.contract;
  const text = (value: unknown) => (value === null || value === undefined || value === "" ? null : String(value));
  return {
    baseSalary: text(contract?.baseSalary),
    monthlyHours: text(contract?.monthlyHours),
    workAccidentRate: text(contract?.workAccidentRate),
  };
}

function computeElementLine(
  item: PlanItem,
  values: ElementValues,
  context: {
    baseSalary: Dec;
    baseAmount: Dec;
    monthlyHours: Dec;
    absenceDivisor: Dec;
    round: (value: Dec | number | string) => Dec;
  },
): { base: string | null; rate: string | null; amount: string; note: string | null } {
  const amountText = money(values.amount);
  if (item.calc === "ABSENCE_DAYS") {
    const days = dec(money(values.quantity));
    const dailyRate = context.baseSalary.div(context.absenceDivisor);
    const amount = context.round(dailyRate.mul(days)).negated();
    return {
      base: days.toString(),
      rate: dailyRate.toDecimalPlaces(2).toString(),
      amount: amount.toString(),
      note: days.isZero() ? null : `${days.toString()} j × ${dailyRate.toDecimalPlaces(2).toString()}`,
    };
  }
  if (item.calc === "OVERTIME") {
    const hours = dec(money(values.quantity));
    const coefficient = dec(money(item.overtimeCoefficient));
    const hourlyRate = context.monthlyHours.isZero() ? new D(0) : context.baseSalary.div(context.monthlyHours);
    const unit = hourlyRate.mul(new D(1).plus(coefficient));
    const amount = context.round(unit.mul(hours));
    return {
      base: hours.toString(),
      rate: unit.toDecimalPlaces(2).toString(),
      amount: amount.toString(),
      note: hours.isZero()
        ? null
        : `${hours.toString()} h × ${unit.toDecimalPlaces(2).toString()} (+${pct(coefficient)} %)`,
    };
  }
  if (item.calc === "RATE_OF_BASE") {
    const percent = dec(money(values.rate) ?? money(item.defaultRate));
    const amount = context.round(context.baseAmount.mul(percent).div(100));
    return {
      base: context.baseAmount.toString(),
      rate: percent.toString(),
      amount: amount.toString(),
      note: null,
    };
  }
  if (amountText !== null) {
    return { base: null, rate: null, amount: context.round(dec(amountText)).toString(), note: null };
  }
  const quantity = dec(money(values.quantity));
  const rate = dec(money(values.rate) ?? money(item.defaultRate));
  if (quantity.isZero() || rate.isZero()) {
    return { base: null, rate: null, amount: "0", note: null };
  }
  return {
    base: quantity.toString(),
    rate: rate.toString(),
    amount: context.round(quantity.mul(rate)).toString(),
    note: `${quantity.toString()} × ${rate.toString()}`,
  };
}

function formulaBase(formula: string | null, amount: string, base: string | null): string | null {
  if (formula?.trim().toUpperCase() === "BASE" && (base === null || base === "")) return amount;
  return base;
}

/**
 * Put every recurring element of the employee on a normal bulletin.
 * A monthly variable replaces the recurring value for that rubrique.
 * Existing non-zero manual amounts stay; a zero line is restored when the
 * recurring amount is not zero, and a BASE formula keeps that amount in its base.
 */
export async function ensurePayslipRecurringLines(
  organizationId: string,
  payslipId: string,
): Promise<boolean> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    select: {
      id: true,
      type: true,
      employeeId: true,
      periodId: true,
      calcInput: true,
      period: { select: { status: true, year: true, month: true } },
    },
  });
  if (!payslip || payslip.type !== "NORMAL") return false;

  const bounds = periodBounds(payslip.period.year, payslip.period.month);
  const startDate = asDate(bounds.start);
  const endDate = asDate(bounds.end);
  const asOf = periodEnd(payslip.period.year, payslip.period.month);

  const recurring = await db.recurringElement.findMany({
    where: {
      organizationId,
      employeeId: payslip.employeeId,
      startDate: { lte: endDate },
      OR: [{ endDate: null }, { endDate: { gte: startDate } }],
    },
    include: { item: true },
  });
  if (recurring.length === 0) return false;

  const [variables, lines] = await Promise.all([
    db.payrollVariable.findMany({
      where: { organizationId, periodId: payslip.periodId, employeeId: payslip.employeeId },
      select: { itemId: true },
    }),
    db.payslipLine.findMany({
      where: { payslipId, organizationId },
      select: { code: true, amount: true, base: true, formula: true },
    }),
  ]);
  const variableItemIds = new Set(variables.map((row) => row.itemId));
  const lineByCode = new Map(lines.map((line) => [line.code, line]));
  const alreadyShown = recurring.every((row) => {
    if (!exceptionalLineVisibleOnPayslip(row.item, "NORMAL")) return true;
    const line = lineByCode.get(row.item.code);
    if (!line) return false;
    if (variableItemIds.has(row.itemId)) return false;
    const amount = new D(line.amount.toString());
    const recurringAmount = new D(row.amount?.toString() ?? "0");
    if (amount.isZero() && !recurringAmount.isZero()) return false;
    if (
      line.formula?.trim().toUpperCase() === "BASE" &&
      (line.base === null || line.base.toString() === "") &&
      !recurringAmount.isZero()
    ) {
      return false;
    }
    return true;
  });
  if (alreadyShown) return false;

  const [variableRows, items, formulasByCode, rules] = await Promise.all([
    db.payrollVariable.findMany({
      where: { organizationId, periodId: payslip.periodId, employeeId: payslip.employeeId },
      include: { item: true },
    }),
    db.payrollItem.findMany({ where: { organizationId } }),
    loadDefaultFormulas(organizationId),
    loadRules(organizationId, asOf),
  ]);

  const itemById = new Map(items.map((item) => [item.id, item]));
  const contract = contractInput(payslip.calcInput);
  const round = (value: Dec | number | string) => roundFcfa(value, rules.rounding);
  const monthlyHours = dec(contract.monthlyHours, rules.workTime.monthlyHours);

  const byItem = new Map<string, { item: PlanItem; values: ElementValues; fromVariable: boolean }>();
  for (const row of recurring) {
    const item = itemById.get(row.itemId) ?? row.item;
    if (!exceptionalLineVisibleOnPayslip(item, "NORMAL")) continue;
    byItem.set(item.code, {
      item: item as PlanItem,
      values: { amount: row.amount, quantity: row.quantity, rate: row.rate },
      fromVariable: false,
    });
  }
  for (const row of variableRows) {
    const item = itemById.get(row.itemId) ?? row.item;
    if (!byItem.has(item.code)) continue;
    if (!exceptionalLineVisibleOnPayslip(item, "NORMAL")) continue;
    byItem.set(item.code, {
      item: item as PlanItem,
      values: { amount: row.amount, quantity: row.quantity, rate: row.rate },
      fromVariable: true,
    });
  }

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

      const baseLine = fresh.lines.find((line) => line.section === "EARNING" && isBaseSalaryPayslipLine(line));
      const baseSalary = dec(contract.baseSalary ?? baseLine?.amount.toString() ?? 0);
      const baseAmount = dec(baseLine?.amount.toString() ?? contract.baseSalary ?? 0);
      const context = {
        baseSalary,
        baseAmount,
        monthlyHours,
        absenceDivisor: rules.workTime.absenceDivisor,
        round,
      };

      const existingByCode = new Map(fresh.lines.map((line) => [line.code, line]));
      for (const entry of byItem.values()) {
        const computed = computeElementLine(entry.item, entry.values, context);
        const formula =
          formulasByCode.get(entry.item.code.toUpperCase()) ?? entry.item.defaultFormula?.trim() ?? null;
        const base = formulaBase(formula, computed.amount, computed.base);
        const section = entry.item.kind === "DEDUCTION" ? "DEDUCTION" : "EARNING";
        const existing = existingByCode.get(entry.item.code);
        if (!existing) {
          await tx.payslipLine.create({
            data: {
              organizationId,
              payslipId,
              code: entry.item.code,
              label: entry.item.label,
              section,
              base,
              rate: computed.rate,
              amount: computed.amount,
              formula,
              note: computed.note,
              sortOrder: entry.item.sortOrder,
            },
          });
          changed = true;
          continue;
        }

        const currentAmount = new D(existing.amount.toString());
        const targetAmount = new D(computed.amount);
        const shouldRestore =
          entry.fromVariable ||
          (currentAmount.isZero() && !targetAmount.isZero()) ||
          (existing.formula?.trim().toUpperCase() === "BASE" &&
            (existing.base === null || existing.base.toString() === "") &&
            !targetAmount.isZero());
        if (!shouldRestore) continue;
        if (
          currentAmount.equals(targetAmount) &&
          (existing.base?.toString() ?? null) === base &&
          (existing.formula?.trim() || null) === formula
        ) {
          continue;
        }
        await tx.payslipLine.update({
          where: { id: existing.id },
          data: {
            label: entry.item.label,
            section,
            base,
            rate: computed.rate,
            amount: computed.amount,
            formula: formula ?? existing.formula,
            note: computed.note,
          },
        });
        changed = true;
      }

    }, INTERACTIVE_TX);
  });

  if (!changed) return false;

  await refreshPayslipStatutoryAmounts(organizationId, payslipId);
  return true;
}

/** Apply recurring elements to every normal bulletin of one employee. */
export async function ensureEmployeeNormalPayslipRecurringLines(
  organizationId: string,
  employeeId: string,
): Promise<void> {
  const payslips = await db.payslip.findMany({
    where: { organizationId, employeeId, type: "NORMAL" },
    select: { id: true },
  });
  for (const payslip of payslips) {
    await ensurePayslipRecurringLines(organizationId, payslip.id);
  }
}

/**
 * Drop a removed recurring rubrique from normal bulletins when no variable
 * replaces it, then realign contributions.
 */
export async function removeRecurringLinesFromEmployeePayslips(
  organizationId: string,
  employeeId: string,
  item: { id: string; code: string; label: string },
  removed: ElementValues,
): Promise<void> {
  const payslips = await db.payslip.findMany({
    where: { organizationId, employeeId, type: "NORMAL" },
    select: {
      id: true,
      periodId: true,
      calcInput: true,
      period: { select: { status: true, year: true, month: true } },
    },
  });
  for (const payslip of payslips) {
    const bounds = periodBounds(payslip.period.year, payslip.period.month);
    const startDate = asDate(bounds.start);
    const endDate = asDate(bounds.end);
    const [stillRecurring, variable] = await Promise.all([
      db.recurringElement.findFirst({
        where: {
          organizationId,
          employeeId,
          itemId: item.id,
          startDate: { lte: endDate },
          OR: [{ endDate: null }, { endDate: { gte: startDate } }],
        },
        select: { id: true },
      }),
      db.payrollVariable.findFirst({
        where: { organizationId, periodId: payslip.periodId, employeeId, itemId: item.id },
        select: { id: true },
      }),
    ]);
    if (stillRecurring || variable) {
      await ensurePayslipRecurringLines(organizationId, payslip.id);
      continue;
    }
    if (isBaseSalaryPayslipLine(item) && item.code === "1000") continue;

    const rules = await loadRules(organizationId, periodEnd(payslip.period.year, payslip.period.month));
    const planItem = await db.payrollItem.findFirst({ where: { id: item.id, organizationId } });
    if (!planItem) continue;
    const lines = await db.payslipLine.findMany({
      where: { payslipId: payslip.id, organizationId, code: item.code },
    });
    const baseLine = await db.payslipLine.findFirst({
      where: { payslipId: payslip.id, organizationId, section: "EARNING" },
      orderBy: { sortOrder: "asc" },
    });
    const contract = contractInput(payslip.calcInput);
    const computed = computeElementLine(planItem as PlanItem, removed, {
      baseSalary: dec(contract.baseSalary ?? baseLine?.amount.toString() ?? 0),
      baseAmount: dec(baseLine?.amount.toString() ?? contract.baseSalary ?? 0),
      monthlyHours: dec(contract.monthlyHours, rules.workTime.monthlyHours),
      absenceDivisor: rules.workTime.absenceDivisor,
      round: (value) => roundFcfa(value, rules.rounding),
    });
    const removable = lines.filter((line) => new D(line.amount.toString()).equals(new D(computed.amount)));
    if (removable.length === 0) continue;

    await withClosedPayslipWrites(payslip.period.status === "CLOSED", async () => {
      await db.payslipLine.deleteMany({
        where: { organizationId, payslipId: payslip.id, id: { in: removable.map((line) => line.id) } },
      });
    });
    await refreshPayslipStatutoryAmounts(organizationId, payslip.id);
  }
}

async function refreshPayslipContributions(organizationId: string, payslipId: string): Promise<void> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    include: { lines: { orderBy: { sortOrder: "asc" } }, period: { select: { status: true, year: true, month: true } } },
  });
  if (!payslip) return;

  const asOf = periodEnd(payslip.period.year, payslip.period.month);
  const [rules, items] = await Promise.all([
    loadRules(organizationId, asOf),
    db.payrollItem.findMany({
      where: { organizationId },
      select: { code: true, label: true, taxable: true, cnpsSubject: true, exemptCeiling: true },
    }),
  ]);
  const codes = resolvePayslipSystemCodes(items);
  const byCode = new Map(items.map((item) => [item.code, item]));
  const round = (value: Dec | number | string) => roundFcfa(value, rules.rounding);

  let cnpsBase = new D(0);
  let taxableGross = new D(0);
  for (const line of payslip.lines) {
    if (line.section !== "EARNING") continue;
    if (isHourlyBaseSalaryLine(line)) continue;
    const item = byCode.get(line.code);
    const amount = new D(line.amount.toString());
    const ceiling = item?.exemptCeiling ? new D(item.exemptCeiling.toString()) : null;
    const exempt = ceiling && amount.greaterThan(0) ? minDec(amount, ceiling) : new D(0);
    const subject = amount.minus(exempt);
    if (!item || item.cnpsSubject) cnpsBase = cnpsBase.plus(subject);
    if (!item || item.taxable) taxableGross = taxableGross.plus(subject);
  }
  cnpsBase = maxDec(cnpsBase, new D(0));
  taxableGross = maxDec(taxableGross, new D(0));

  const pensionBase = minDec(cnpsBase, rules.cnps.pensionCeiling);
  const familyBase = minDec(cnpsBase, rules.cnps.familyBenefitsCeiling);
  const maternityBase = minDec(cnpsBase, rules.cnps.maternityCeiling);
  const accidentBase = minDec(cnpsBase, rules.cnps.workAccidentCeiling);
  const accidentRate = dec(contractInput(payslip.calcInput).workAccidentRate, rules.cnps.workAccidentRate);

  const updates: Array<{
    code: string;
    label: string;
    section: "EMPLOYEE_CONTRIBUTION" | "EMPLOYER_CONTRIBUTION" | "EMPLOYER_TAX";
    base: string;
    rate: string;
    amount: string;
    sortOrder: number;
    match: (line: { code: string; label: string }) => boolean;
  }> = [
    {
      code: codes.CNPS_PENSION_EMPLOYEE,
      label: "CNPS – Retraite (part salariale)",
      section: "EMPLOYEE_CONTRIBUTION",
      base: pensionBase.toString(),
      rate: pct(rules.cnps.pensionEmployeeRate),
      amount: round(pensionBase.mul(rules.cnps.pensionEmployeeRate)).toString(),
      sortOrder: 100,
      match: (line) =>
        line.code === codes.CNPS_PENSION_EMPLOYEE ||
        line.code === "3030" ||
        (/retraite/i.test(line.label) && /salarial/i.test(line.label)),
    },
    {
      code: codes.CNPS_PENSION_EMPLOYER,
      label: "CNPS – Retraite (part patronale)",
      section: "EMPLOYER_CONTRIBUTION",
      base: pensionBase.toString(),
      rate: pct(rules.cnps.pensionEmployerRate),
      amount: round(pensionBase.mul(rules.cnps.pensionEmployerRate)).toString(),
      sortOrder: 300,
      match: (line) =>
        line.code === codes.CNPS_PENSION_EMPLOYER ||
        line.code === "3034" ||
        (/retraite/i.test(line.label) && /patronal/i.test(line.label)),
    },
    {
      code: codes.CNPS_FAMILY,
      label: "CNPS – Prestations familiales",
      section: "EMPLOYER_CONTRIBUTION",
      base: familyBase.toString(),
      rate: pct(rules.cnps.familyBenefitsRate),
      amount: round(familyBase.mul(rules.cnps.familyBenefitsRate)).toString(),
      sortOrder: 301,
      match: (line) => line.code === codes.CNPS_FAMILY || line.code === "3031" || /prestations familiales/i.test(line.label),
    },
    {
      code: codes.CNPS_MATERNITY,
      label: "CNPS – Maternité",
      section: "EMPLOYER_CONTRIBUTION",
      base: maternityBase.toString(),
      rate: pct(rules.cnps.maternityRate),
      amount: round(maternityBase.mul(rules.cnps.maternityRate)).toString(),
      sortOrder: 302,
      match: (line) => line.code === codes.CNPS_MATERNITY || line.code === "3032" || /maternit/i.test(line.label),
    },
    {
      code: codes.CNPS_WORK_ACCIDENT,
      label: "CNPS – Accidents du travail",
      section: "EMPLOYER_CONTRIBUTION",
      base: accidentBase.toString(),
      rate: pct(accidentRate),
      amount: round(accidentBase.mul(accidentRate)).toString(),
      sortOrder: 303,
      match: (line) =>
        line.code === codes.CNPS_WORK_ACCIDENT || line.code === "3033" || /accidents du travail/i.test(line.label),
    },
    {
      code: codes.APPRENTICESHIP_TAX,
      label: "Taxe d'apprentissage",
      section: "EMPLOYER_TAX",
      base: taxableGross.toString(),
      rate: pct(rules.employerTaxes.apprenticeshipRate),
      amount: round(taxableGross.mul(rules.employerTaxes.apprenticeshipRate)).toString(),
      sortOrder: 400,
      match: (line) => line.code === codes.APPRENTICESHIP_TAX || line.code === "2040" || /apprentissage/i.test(line.label),
    },
    {
      code: codes.CONTINUING_TRAINING_TAX,
      label: "Formation professionnelle continue (FDFP)",
      section: "EMPLOYER_TAX",
      base: taxableGross.toString(),
      rate: pct(rules.employerTaxes.continuingTrainingRate),
      amount: round(taxableGross.mul(rules.employerTaxes.continuingTrainingRate)).toString(),
      sortOrder: 401,
      match: (line) =>
        line.code === codes.CONTINUING_TRAINING_TAX ||
        line.code === "2021" ||
        /formation professionnelle|fdfp/i.test(line.label),
    },
    {
      code: codes.NATIONAL_CONTRIBUTION,
      label: "CN contribution nationale",
      section: "EMPLOYER_TAX",
      base: taxableGross.toString(),
      rate: pct(rules.employerTaxes.nationalContributionRate),
      amount: round(taxableGross.mul(rules.employerTaxes.nationalContributionRate)).toString(),
      sortOrder: 402,
      match: (line) =>
        line.code === codes.NATIONAL_CONTRIBUTION ||
        line.code === "2022" ||
        /contribution national/i.test(line.label),
    },
  ];

  await withClosedPayslipWrites(payslip.period.status === "CLOSED", async () => {
    await db.$transaction(async (tx) => {
      const lines = await tx.payslipLine.findMany({ where: { payslipId, organizationId } });
      for (const update of updates) {
        const matches = lines.filter(update.match);
        const keep = matches[0];
        const extra = matches.slice(1);
        if (extra.length > 0) {
          await tx.payslipLine.deleteMany({
            where: { payslipId, organizationId, id: { in: extra.map((line) => line.id) } },
          });
        }
        const data = {
          code: update.code,
          label: update.label,
          section: update.section,
          base: update.base,
          rate: update.rate,
          amount: update.amount,
        };
        if (!keep) {
          await tx.payslipLine.create({
            data: { organizationId, payslipId, ...data, sortOrder: update.sortOrder },
          });
        } else if (
          Number(keep.amount) !== Number(update.amount) ||
          Number(keep.base ?? 0) !== Number(update.base) ||
          keep.code !== update.code
        ) {
          await tx.payslipLine.update({ where: { id: keep.id }, data });
        }
      }
      await tx.payslip.update({
        where: { id: payslipId },
        data: { cnpsBase: cnpsBase.toString(), taxableGross: taxableGross.toString() },
      });
    }, INTERACTIVE_TX);
  });
}

/** Recompute CNPS, ITS, employer taxes and totals from the bulletin lines. */
export async function refreshPayslipStatutoryAmounts(
  organizationId: string,
  payslipId: string,
): Promise<void> {
  await refreshPayslipContributions(organizationId, payslipId);
  await ensurePayslipItsAbatement(organizationId, payslipId);
  await ensurePayslipNationalContribution(organizationId, payslipId);
  await recomputePayslipTotals(organizationId, payslipId);
  await refreshNetTaxable(organizationId, payslipId);
}

async function refreshNetTaxable(organizationId: string, payslipId: string): Promise<void> {
  const payslip = await db.payslip.findFirst({
    where: { id: payslipId, organizationId },
    include: {
      lines: true,
      period: { select: { status: true, year: true, month: true } },
    },
  });
  if (!payslip) return;
  const items = await db.payrollItem.findMany({
    where: { organizationId },
    select: { code: true, label: true },
  });
  const codes = resolvePayslipSystemCodes(items);
  const pension = payslip.lines
    .filter(
      (line) =>
        line.code === codes.CNPS_PENSION_EMPLOYEE ||
        line.code === "3030" ||
        (/retraite/i.test(line.label) && /salarial/i.test(line.label)),
    )
    .reduce((sum, line) => sum.plus(line.amount.toString()), new D(0));
  const taxable = new D(payslip.taxableGross.toString());
  const netTaxable = maxDec(taxable.minus(pension), new D(0));
  if (Number(payslip.netTaxable) === Number(netTaxable)) return;
  await withClosedPayslipWrites(payslip.period.status === "CLOSED", async () => {
    await db.payslip.update({
      where: { id: payslipId },
      data: { netTaxable: netTaxable.toString() },
    });
  });
}
