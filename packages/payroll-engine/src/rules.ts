import { D, dec, type DecimalInput } from "./money";
import {
  PayrollError,
  type FamilyReduction,
  type IsoDate,
  type PayrollRules,
  type TaxBracket,
} from "./types";

/** Codes of the scalar legal parameters stored as data (never hard-coded). */
export const RULE_CODES = {
  WORK_MONTHLY_HOURS: "WORK_MONTHLY_HOURS",
  ABSENCE_DIVISOR: "ABSENCE_DIVISOR",
  SENIORITY_MIN_YEARS: "SENIORITY_MIN_YEARS",
  SENIORITY_START_RATE: "SENIORITY_START_RATE",
  SENIORITY_YEARLY_INCREMENT: "SENIORITY_YEARLY_INCREMENT",
  SENIORITY_MAX_RATE: "SENIORITY_MAX_RATE",
  CNPS_PENSION_EMPLOYEE_RATE: "CNPS_PENSION_EMPLOYEE_RATE",
  CNPS_PENSION_EMPLOYER_RATE: "CNPS_PENSION_EMPLOYER_RATE",
  CNPS_PENSION_CEILING: "CNPS_PENSION_CEILING",
  CNPS_FAMILY_RATE: "CNPS_FAMILY_RATE",
  CNPS_FAMILY_CEILING: "CNPS_FAMILY_CEILING",
  CNPS_MATERNITY_RATE: "CNPS_MATERNITY_RATE",
  CNPS_MATERNITY_CEILING: "CNPS_MATERNITY_CEILING",
  CNPS_WORK_ACCIDENT_RATE: "CNPS_WORK_ACCIDENT_RATE",
  CNPS_WORK_ACCIDENT_CEILING: "CNPS_WORK_ACCIDENT_CEILING",
  CMU_EMPLOYEE_AMOUNT: "CMU_EMPLOYEE_AMOUNT",
  CMU_EMPLOYER_AMOUNT: "CMU_EMPLOYER_AMOUNT",
  CMU_PER_BENEFICIARY_AMOUNT: "CMU_PER_BENEFICIARY_AMOUNT",
  CMU_PER_BENEFICIARY_EMPLOYEE_AMOUNT: "CMU_PER_BENEFICIARY_EMPLOYEE_AMOUNT",
  ITS_ABATEMENT_RATE: "ITS_ABATEMENT_RATE",
  ITS_DEDUCT_EMPLOYEE_PENSION: "ITS_DEDUCT_EMPLOYEE_PENSION",
  TAX_APPRENTICESHIP_RATE: "TAX_APPRENTICESHIP_RATE",
  TAX_CONTINUING_TRAINING_RATE: "TAX_CONTINUING_TRAINING_RATE",
  TAX_NATIONAL_CONTRIBUTION_RATE: "TAX_NATIONAL_CONTRIBUTION_RATE",
} as const;

export type RuleCode = (typeof RULE_CODES)[keyof typeof RULE_CODES];

export interface LegalRuleRow {
  code: string;
  value: DecimalInput;
  effectiveFrom: IsoDate;
}

export interface TaxBracketRow {
  effectiveFrom: IsoDate;
  lowerBound: DecimalInput;
  upperBound: DecimalInput | null;
  rate: DecimalInput;
}

export interface FamilyReductionRow {
  effectiveFrom: IsoDate;
  parts: DecimalInput;
  amount: DecimalInput;
}

export interface RuleSource {
  rules: LegalRuleRow[];
  brackets: TaxBracketRow[];
  familyReductions: FamilyReductionRow[];
}

/**
 * Picks, for every code, the version with the latest `effectiveFrom <= asOf`.
 * This is what allows a past period to be recomputed with the rules of its time.
 */
function latestScalarValues(rows: LegalRuleRow[], asOf: IsoDate): Map<string, LegalRuleRow> {
  const out = new Map<string, LegalRuleRow>();
  for (const row of rows) {
    if (row.effectiveFrom > asOf) continue;
    const current = out.get(row.code);
    if (!current || row.effectiveFrom > current.effectiveFrom) out.set(row.code, row);
  }
  return out;
}

function latestSet<T extends { effectiveFrom: IsoDate }>(rows: T[], asOf: IsoDate): T[] {
  let best: IsoDate | null = null;
  for (const row of rows) {
    if (row.effectiveFrom <= asOf && (best === null || row.effectiveFrom > best)) {
      best = row.effectiveFrom;
    }
  }
  return best === null ? [] : rows.filter((r) => r.effectiveFrom === best);
}

/** Builds the typed rules for a given date from flat, versioned rows. */
export function buildRules(source: RuleSource, asOf: IsoDate): PayrollRules {
  const scalars = latestScalarValues(source.rules, asOf);
  const get = (code: RuleCode) => {
    const row = scalars.get(code);
    if (!row) {
      throw new PayrollError(
        "MISSING_RULE",
        `Paramètre légal manquant : ${code} (en vigueur au ${asOf}).`,
      );
    }
    return new D(row.value);
  };

  const brackets: TaxBracket[] = latestSet(source.brackets, asOf)
    .map((b) => ({
      from: dec(b.lowerBound),
      to: b.upperBound === null ? null : dec(b.upperBound),
      rate: dec(b.rate),
    }))
    .sort((a, b) => a.from.comparedTo(b.from));
  if (brackets.length === 0) {
    throw new PayrollError("MISSING_RULE", `Barème ITS manquant (en vigueur au ${asOf}).`);
  }

  const familyReductions: FamilyReduction[] = latestSet(source.familyReductions, asOf)
    .map((r) => ({ parts: dec(r.parts), amount: dec(r.amount) }))
    .sort((a, b) => a.parts.comparedTo(b.parts));

  return {
    asOf,
    rounding: "HALF_UP",
    workTime: {
      monthlyHours: get(RULE_CODES.WORK_MONTHLY_HOURS),
      absenceDivisor: get(RULE_CODES.ABSENCE_DIVISOR),
    },
    seniority: {
      minYears: get(RULE_CODES.SENIORITY_MIN_YEARS),
      startRate: get(RULE_CODES.SENIORITY_START_RATE),
      yearlyIncrement: get(RULE_CODES.SENIORITY_YEARLY_INCREMENT),
      maxRate: get(RULE_CODES.SENIORITY_MAX_RATE),
    },
    cnps: {
      pensionEmployeeRate: get(RULE_CODES.CNPS_PENSION_EMPLOYEE_RATE),
      pensionEmployerRate: get(RULE_CODES.CNPS_PENSION_EMPLOYER_RATE),
      pensionCeiling: get(RULE_CODES.CNPS_PENSION_CEILING),
      familyBenefitsRate: get(RULE_CODES.CNPS_FAMILY_RATE),
      familyBenefitsCeiling: get(RULE_CODES.CNPS_FAMILY_CEILING),
      maternityRate: get(RULE_CODES.CNPS_MATERNITY_RATE),
      maternityCeiling: get(RULE_CODES.CNPS_MATERNITY_CEILING),
      workAccidentRate: get(RULE_CODES.CNPS_WORK_ACCIDENT_RATE),
      workAccidentCeiling: get(RULE_CODES.CNPS_WORK_ACCIDENT_CEILING),
    },
    cmu: {
      employeeAmount: get(RULE_CODES.CMU_EMPLOYEE_AMOUNT),
      employerAmount: get(RULE_CODES.CMU_EMPLOYER_AMOUNT),
      beneficiaryEmployerAmount: get(RULE_CODES.CMU_PER_BENEFICIARY_AMOUNT),
      beneficiaryEmployeeAmount: get(RULE_CODES.CMU_PER_BENEFICIARY_EMPLOYEE_AMOUNT),
    },
    its: {
      abatementRate: get(RULE_CODES.ITS_ABATEMENT_RATE),
      deductEmployeePension: !get(RULE_CODES.ITS_DEDUCT_EMPLOYEE_PENSION).isZero(),
      brackets,
      familyReductions,
    },
    employerTaxes: {
      apprenticeshipRate: get(RULE_CODES.TAX_APPRENTICESHIP_RATE),
      continuingTrainingRate: get(RULE_CODES.TAX_CONTINUING_TRAINING_RATE),
      nationalContributionRate: get(RULE_CODES.TAX_NATIONAL_CONTRIBUTION_RATE),
    },
  };
}
