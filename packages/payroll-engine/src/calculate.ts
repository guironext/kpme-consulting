import { hourlyBaseParts, resolveHourlyBaseItem } from "./hourly-base";
import { resolvePayslipSystemCodes } from "./line-codes";
import { D, dec, max, min, roundFcfa, type Dec } from "./money";
import {
  PayrollError,
  type IsoDate,
  type ItsBreakdownSlice,
  type LineSection,
  type PayrollContext,
  type PayrollElement,
  type PayrollItemDef,
  type PayrollResult,
  type PayrollRules,
  type PayslipLine,
  type PayslipWarning,
} from "./types";

// ---------------------------------------------------------------------------
// Date helpers (pure, UTC, no timezone surprises)
// ---------------------------------------------------------------------------

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function toUtc(date: IsoDate): number {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) throw new PayrollError("INVALID_INPUT", `Date invalide : ${date}`);
  return Date.UTC(y, m - 1, d);
}

function diffDays(from: IsoDate, to: IsoDate): number {
  return Math.round((toUtc(to) - toUtc(from)) / 86_400_000);
}

/** Completed years of service between two dates. */
export function fullYearsBetween(from: IsoDate, to: IsoDate): number {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  let years = ty - fy;
  if (tm < fm || (tm === fm && td < fd)) years -= 1;
  return Math.max(0, years);
}

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface EarningEntry {
  line: PayslipLine;
  taxablePart: Dec;
  cnpsPart: Dec;
  inKind: boolean;
  /** Hors brut : the amount is paid on the net à payer instead. */
  nonImposable: boolean;
}

const SECTION_ORDER: Record<LineSection, number> = {
  EARNING: 0,
  EMPLOYEE_CONTRIBUTION: 1,
  TAX: 2,
  DEDUCTION: 3,
  EMPLOYER_CONTRIBUTION: 4,
  EMPLOYER_TAX: 5,
};

const pct = (fraction: Dec): Dec => fraction.mul(100);

/**
 * Pure payroll computation for one employee and one period.
 *
 * No database, no clock, no I/O: the same `(context, rules)` always yields the
 * same payslip. Every amount is a Decimal rounded to the FCFA at line level
 * (rule: `rules.rounding`), and every line keeps its base, rate and amount so
 * that the payslip is fully explainable.
 */
export function calculate(context: PayrollContext, rules: PayrollRules): PayrollResult {
  const round = (v: Dec | number | string) => roundFcfa(v, rules.rounding);
  const { year, month } = context.period;
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new PayrollError("INVALID_INPUT", `Période invalide : ${year}-${month}`);
  }

  // --- Period & proration -------------------------------------------------
  const dim = daysInMonth(year, month);
  const periodStart = `${year}-${pad(month)}-01`;
  const periodEnd = `${year}-${pad(month)}-${pad(dim)}`;
  const effStart = context.contract.startDate > periodStart ? context.contract.startDate : periodStart;
  const contractEnd = context.contract.endDate ?? periodEnd;
  const effEnd = contractEnd < periodEnd ? contractEnd : periodEnd;
  if (effStart > effEnd) {
    throw new PayrollError(
      "NO_CONTRACT_IN_PERIOD",
      `Aucun contrat actif sur la période ${periodStart} – ${periodEnd}.`,
    );
  }
  const presentDays = diffDays(effStart, effEnd) + 1;
  const prorataRatio = new D(presentDays).div(dim);
  const isPartial = presentDays < dim;

  const baseSalary = dec(context.contract.baseSalary);
  if (baseSalary.isNegative()) throw new PayrollError("INVALID_INPUT", "Salaire de base négatif.");
  const monthlyHours = dec(context.contract.monthlyHours, rules.workTime.monthlyHours);
  const hourlyRate = baseSalary.div(monthlyHours);

  const itemsByCode = new Map<string, PayrollItemDef>(context.items.map((i) => [i.code, i]));
  const lineCodes = resolvePayslipSystemCodes(context.items);

  // --- Earnings -----------------------------------------------------------
  const earnings: EarningEntry[] = [];
  const deductionLines: PayslipLine[] = [];

  const baseAmount = round(baseSalary.mul(prorataRatio));
  earnings.push({
    line: {
      code: lineCodes.BASE_SALARY,
      label: "Salaire de base",
      section: "EARNING",
      base: baseSalary,
      rate: isPartial ? pct(prorataRatio).toDecimalPlaces(4) : null,
      amount: baseAmount,
      note: isPartial ? `Prorata ${presentDays}/${dim} jours` : undefined,
      sortOrder: 1,
    },
    taxablePart: baseAmount,
    cnpsPart: baseAmount,
    inKind: false,
    nonImposable: false,
  });

  const addEarning = (
    item: PayrollItemDef,
    line: Omit<PayslipLine, "code" | "label" | "section" | "sortOrder">,
  ) => {
    const amount = line.amount;
    const ceiling = item.exemptCeiling != null ? dec(item.exemptCeiling) : null;
    const exempt = ceiling && amount.greaterThan(0) ? min(amount, ceiling) : new D(0);
    earnings.push({
      line: {
        code: item.code,
        label: item.label,
        section: "EARNING",
        sortOrder: item.sortOrder ?? 50,
        ...line,
      },
      taxablePart: item.taxable ? amount.minus(exempt) : new D(0),
      cnpsPart: item.cnpsSubject ? amount.minus(exempt) : new D(0),
      inKind: Boolean(item.inKind),
      nonImposable: !item.taxable && !item.cnpsSubject,
    });
  };

  const requireItem = (el: PayrollElement): PayrollItemDef => {
    const item = itemsByCode.get(el.itemCode);
    if (!item) {
      throw new PayrollError("UNKNOWN_ITEM", `Rubrique inconnue : ${el.itemCode}.`);
    }
    return item;
  };

  const elements = context.elements.map((el) => ({ el, item: requireItem(el) }));

  // Absences first: they also reduce the seniority bonus base.
  let absenceTotal = new D(0);
  for (const { el, item } of elements) {
    if (item.kind !== "GAIN" || item.calc !== "ABSENCE_DAYS") continue;
    const days = dec(el.quantity);
    if (days.isZero()) continue;
    const dailyRate = baseSalary.div(rules.workTime.absenceDivisor);
    const amount = round(dailyRate.mul(days)).negated();
    absenceTotal = absenceTotal.plus(amount);
    addEarning(item, {
      base: days,
      rate: dailyRate.toDecimalPlaces(2),
      amount,
      note: `${days.toString()} j × ${dailyRate.toDecimalPlaces(2).toString()}`,
    });
  }

  // Seniority bonus.
  const seniorityYears = fullYearsBetween(context.employee.seniorityDate, periodEnd);
  let seniorityRate = new D(0);
  if (new D(seniorityYears).greaterThanOrEqualTo(rules.seniority.minYears)) {
    seniorityRate = min(
      rules.seniority.maxRate,
      rules.seniority.startRate.plus(
        new D(seniorityYears).minus(rules.seniority.minYears).mul(rules.seniority.yearlyIncrement),
      ),
    );
  }
  if (seniorityRate.greaterThan(0)) {
    const basis = max(new D(0), baseAmount.plus(absenceTotal));
    const amount = round(basis.mul(seniorityRate));
    earnings.push({
      line: {
        code: lineCodes.SENIORITY,
        label: "Prime d'ancienneté",
        section: "EARNING",
        base: basis,
        rate: pct(seniorityRate),
        amount,
        note: `${seniorityYears} an(s) d'ancienneté`,
        sortOrder: 3,
      },
      taxablePart: amount,
      cnpsPart: amount,
      inKind: false,
      nonImposable: false,
    });
  }

  // Other elements.
  for (const { el, item } of elements) {
    if (item.kind === "GAIN") {
      if (item.calc === "ABSENCE_DAYS") continue;
      if (item.calc === "OVERTIME") {
        const hours = dec(el.quantity);
        if (hours.isZero()) continue;
        const coefficient = dec(item.overtimeCoefficient);
        const unit = hourlyRate.mul(new D(1).plus(coefficient));
        const amount = round(unit.mul(hours));
        addEarning(item, {
          base: hours,
          rate: unit.toDecimalPlaces(2),
          amount,
          note: `${hours.toString()} h × ${unit.toDecimalPlaces(2).toString()} (+${pct(coefficient).toString()} %)`,
        });
      } else if (item.calc === "RATE_OF_BASE") {
        const percent = dec(el.rate ?? item.defaultRate);
        const amount = round(baseAmount.mul(percent).div(100));
        addEarning(item, { base: baseAmount, rate: percent, amount });
      } else {
        const result = simpleAmount(el, item, round);
        if (!result) continue;
        addEarning(item, result);
      }
    } else {
      if (item.calc !== "AMOUNT") {
        throw new PayrollError(
          "INVALID_INPUT",
          `La retenue ${item.code} ne supporte que le calcul par montant.`,
        );
      }
      const result = simpleAmount(el, item, round);
      if (!result || result.amount.isZero()) continue;
      deductionLines.push({
        code: item.code,
        label: item.label,
        section: "DEDUCTION",
        sortOrder: item.sortOrder ?? 80,
        ...result,
      });
    }
  }

  // --- Totals on earnings -------------------------------------------------
  const sum = (values: Dec[]) => values.reduce((acc, v) => acc.plus(v), new D(0));
  // Non-imposable gains (transport, frais) stay off the brut and are added to the net.
  const gross = sum(earnings.filter((e) => !e.nonImposable).map((e) => e.line.amount));
  const nonImposablePay = sum(earnings.filter((e) => e.nonImposable).map((e) => e.line.amount));
  const taxableGross = max(new D(0), sum(earnings.map((e) => e.taxablePart)));
  const cnpsBase = max(new D(0), sum(earnings.map((e) => e.cnpsPart)));
  const inKindTotal = sum(earnings.filter((e) => e.inKind).map((e) => e.line.amount));

  const lines: PayslipLine[] = earnings.map((e) => e.line);
  if (!monthlyHours.isZero()) {
    const hourlyItem = resolveHourlyBaseItem(context.items);
    const parts = hourlyBaseParts(baseAmount, monthlyHours);
    lines.push({
      code: hourlyItem.code,
      label: hourlyItem.label,
      section: "EARNING",
      base: parts.hours,
      rate: parts.rate,
      amount: parts.amount,
      note: `${parts.hours.toString()} h × ${parts.rate.toDecimalPlaces(2).toString()}`,
      sortOrder: 2,
    });
  }

  // --- Employee contributions --------------------------------------------
  const c = rules.cnps;
  const pensionBase = min(cnpsBase, c.pensionCeiling);
  const pensionEmployee = round(pensionBase.mul(c.pensionEmployeeRate));
  lines.push({
    code: lineCodes.CNPS_PENSION_EMPLOYEE,
    label: "CNPS – Retraite (part salariale)",
    section: "EMPLOYEE_CONTRIBUTION",
    base: pensionBase,
    rate: pct(c.pensionEmployeeRate),
    amount: pensionEmployee,
    sortOrder: 100,
  });

  const beneficiaries = context.employee.cmuBeneficiaries ?? 0;
  const cmuEmployee = round(
    rules.cmu.employeeAmount.plus(rules.cmu.beneficiaryEmployeeAmount.mul(beneficiaries)),
  );
  lines.push({
    code: lineCodes.CMU_EMPLOYEE,
    label: "CMU (part salariale)",
    section: "EMPLOYEE_CONTRIBUTION",
    base: null,
    rate: null,
    amount: cmuEmployee,
    note: beneficiaries > 0 ? `dont ${beneficiaries} ayant(s) droit` : undefined,
    sortOrder: 101,
  });

  // --- ITS ------------------------------------------------------------------
  let itsBase = round(taxableGross.mul(new D(1).minus(rules.its.abatementRate)));
  if (rules.its.deductEmployeePension) itsBase = max(new D(0), itsBase.minus(pensionEmployee));

  const itsBreakdown: ItsBreakdownSlice[] = [];
  let itsGross = new D(0);
  for (const bracket of rules.its.brackets) {
    if (itsBase.lessThanOrEqualTo(bracket.from)) break;
    const upper = bracket.to === null ? itsBase : min(itsBase, bracket.to);
    const sliceBase = upper.minus(bracket.from);
    const sliceAmount = sliceBase.mul(bracket.rate);
    itsBreakdown.push({
      from: bracket.from,
      to: bracket.to,
      rate: bracket.rate,
      base: sliceBase,
      amount: sliceAmount,
    });
    itsGross = itsGross.plus(sliceAmount);
  }
  const taxParts = dec(context.employee.taxParts, 1);
  let itsFamilyReduction = new D(0);
  for (const reduction of rules.its.familyReductions) {
    if (reduction.parts.lessThanOrEqualTo(taxParts)) itsFamilyReduction = reduction.amount;
  }
  const itsBeforeRcf = round(itsGross);
  // Bulletin: ITS and RCF appear together only when ITS > RCF; otherwise neither line.
  const showItsAndRcf = itsBeforeRcf.greaterThan(itsFamilyReduction);
  const its = showItsAndRcf ? itsBeforeRcf.minus(itsFamilyReduction) : new D(0);
  if (showItsAndRcf) {
    lines.push({
      code: lineCodes.ITS,
      label: "Impôt sur traitements et salaires (ITS)",
      section: "TAX",
      base: itsBase,
      rate: null,
      amount: itsBeforeRcf,
      note: `${taxParts.toString()} part(s)`,
      sortOrder: 200,
    });
    if (itsFamilyReduction.greaterThan(0)) {
      lines.push({
        code: lineCodes.FAMILY_TAX_REDUCTION,
        label: "Réduction pour charges de famille (RCF)",
        section: "TAX",
        base: taxParts,
        rate: null,
        amount: itsFamilyReduction.negated(),
        note: `${taxParts.toString()} part(s)`,
        sortOrder: 201,
      });
    }
  }

  // --- Deductions -----------------------------------------------------------
  if (inKindTotal.greaterThan(0)) {
    lines.push({
      code: lineCodes.IN_KIND_DEDUCTION,
      label: "Avantages en nature (déduction)",
      section: "DEDUCTION",
      base: null,
      rate: null,
      amount: inKindTotal,
      sortOrder: 79,
    });
  }
  lines.push(...deductionLines);

  // --- Employer contributions & taxes --------------------------------------
  const employerLines: PayslipLine[] = [];
  const familyBase = min(cnpsBase, c.familyBenefitsCeiling);
  const maternityBase = min(cnpsBase, c.maternityCeiling);
  const accidentBase = min(cnpsBase, c.workAccidentCeiling);
  const accidentRate = dec(context.contract.workAccidentRate, c.workAccidentRate);

  const pensionEmployer = round(pensionBase.mul(c.pensionEmployerRate));
  employerLines.push({
    code: lineCodes.CNPS_PENSION_EMPLOYER,
    label: "CNPS – Retraite (part patronale)",
    section: "EMPLOYER_CONTRIBUTION",
    base: pensionBase,
    rate: pct(c.pensionEmployerRate),
    amount: pensionEmployer,
    sortOrder: 300,
  });
  employerLines.push({
    code: lineCodes.CNPS_FAMILY,
    label: "CNPS – Prestations familiales",
    section: "EMPLOYER_CONTRIBUTION",
    base: familyBase,
    rate: pct(c.familyBenefitsRate),
    amount: round(familyBase.mul(c.familyBenefitsRate)),
    sortOrder: 301,
  });
  employerLines.push({
    code: lineCodes.CNPS_MATERNITY,
    label: "CNPS – Maternité",
    section: "EMPLOYER_CONTRIBUTION",
    base: maternityBase,
    rate: pct(c.maternityRate),
    amount: round(maternityBase.mul(c.maternityRate)),
    sortOrder: 302,
  });
  employerLines.push({
    code: lineCodes.CNPS_WORK_ACCIDENT,
    label: "CNPS – Accidents du travail",
    section: "EMPLOYER_CONTRIBUTION",
    base: accidentBase,
    rate: pct(accidentRate),
    amount: round(accidentBase.mul(accidentRate)),
    sortOrder: 303,
  });
  employerLines.push({
    code: lineCodes.CMU_EMPLOYER,
    label: "CMU (part patronale)",
    section: "EMPLOYER_CONTRIBUTION",
    base: null,
    rate: null,
    amount: round(rules.cmu.employerAmount.plus(rules.cmu.beneficiaryEmployerAmount.mul(beneficiaries))),
    note: beneficiaries > 0 ? `dont ${beneficiaries} ayant(s) droit` : undefined,
    sortOrder: 304,
  });
  const taxBase = taxableGross;
  employerLines.push({
    code: lineCodes.APPRENTICESHIP_TAX,
    label: "Taxe d'apprentissage",
    section: "EMPLOYER_TAX",
    base: taxBase,
    rate: pct(rules.employerTaxes.apprenticeshipRate),
    amount: round(taxBase.mul(rules.employerTaxes.apprenticeshipRate)),
    sortOrder: 400,
  });
  employerLines.push({
    code: lineCodes.CONTINUING_TRAINING_TAX,
    label: "Formation professionnelle continue (FDFP)",
    section: "EMPLOYER_TAX",
    base: taxBase,
    rate: pct(rules.employerTaxes.continuingTrainingRate),
    amount: round(taxBase.mul(rules.employerTaxes.continuingTrainingRate)),
    sortOrder: 401,
  });
  employerLines.push({
    code: lineCodes.NATIONAL_CONTRIBUTION,
    label: "CN contribution nationale",
    section: "EMPLOYER_TAX",
    base: taxBase,
    rate: pct(rules.employerTaxes.nationalContributionRate),
    amount: round(taxBase.mul(rules.employerTaxes.nationalContributionRate)),
    sortOrder: 402,
  });
  lines.push(...employerLines);

  lines.sort(
    (a, b) => SECTION_ORDER[a.section] - SECTION_ORDER[b.section] || a.sortOrder - b.sortOrder,
  );

  // --- Totals --------------------------------------------------------------
  const amountOf = (section: LineSection) =>
    sum(lines.filter((l) => l.section === section).map((l) => l.amount));
  const employeeContributions = amountOf("EMPLOYEE_CONTRIBUTION");
  const deductions = amountOf("DEDUCTION");
  const employerContributions = amountOf("EMPLOYER_CONTRIBUTION");
  const employerTaxes = amountOf("EMPLOYER_TAX");
  const netPay = gross.minus(employeeContributions).minus(its).minus(deductions).plus(nonImposablePay);
  const netTaxable = max(new D(0), taxableGross.minus(pensionEmployee));

  const warnings: PayslipWarning[] = [];
  if (netPay.isNegative()) {
    warnings.push({ code: "NET_NEGATIVE", message: "Le net à payer est négatif." });
  }
  if (gross.isZero()) warnings.push({ code: "ZERO_GROSS", message: "Le brut est nul." });
  if (isPartial) {
    warnings.push({
      code: "PARTIAL_PERIOD",
      message: `Période partielle : ${presentDays} jour(s) sur ${dim}.`,
    });
  }

  return {
    lines,
    totals: {
      gross,
      cnpsBase,
      taxableGross,
      itsBase,
      employeeContributions,
      its,
      deductions,
      netTaxable,
      netPay,
      employerContributions,
      employerTaxes,
      employerCost: gross.plus(nonImposablePay).plus(employerContributions).plus(employerTaxes),
    },
    seniorityYears,
    seniorityRate,
    prorataRatio,
    itsBreakdown,
    itsFamilyReduction,
    warnings,
  };
}

function simpleAmount(
  el: PayrollElement,
  item: PayrollItemDef,
  round: (v: Dec | number | string) => Dec,
): { base: Dec | null; rate: Dec | null; amount: Dec; note?: string } | null {
  if (el.amount !== null && el.amount !== undefined && el.amount !== "") {
    return { base: null, rate: null, amount: round(dec(el.amount)) };
  }
  const quantity = dec(el.quantity);
  const rate = dec(el.rate ?? item.defaultRate);
  if (quantity.isZero() || rate.isZero()) return null;
  return {
    base: quantity,
    rate,
    amount: round(quantity.mul(rate)),
    note: `${quantity.toString()} × ${rate.toString()}`,
  };
}
