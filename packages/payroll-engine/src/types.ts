import type { Dec, DecimalInput, RoundingMode } from "./money";

/** ISO calendar date, `YYYY-MM-DD`. Dates are plain strings to stay timezone-proof. */
export type IsoDate = string;

// ---------------------------------------------------------------------------
// Rules (legal parameters, resolved for a given date)
// ---------------------------------------------------------------------------

export interface TaxBracket {
  /** Lower bound of the slice (exclusive), monthly FCFA. */
  from: Dec;
  /** Upper bound of the slice (inclusive). `null` = no upper bound. */
  to: Dec | null;
  /** Rate as a fraction (0.16 = 16 %). */
  rate: Dec;
}

export interface FamilyReduction {
  parts: Dec;
  amount: Dec;
}

export interface PayrollRules {
  /** Date the rules were resolved for (informational, kept on the payslip). */
  asOf: IsoDate;
  rounding: RoundingMode;
  workTime: {
    /** Monthly hours used to derive the hourly rate (40h/week => 173.33). */
    monthlyHours: Dec;
    /** Divisor used to convert a monthly salary to a daily one for absences. */
    absenceDivisor: Dec;
  };
  seniority: {
    /** Years of service before the bonus starts. */
    minYears: Dec;
    /** Rate granted at `minYears` (fraction). */
    startRate: Dec;
    /** Extra rate for each additional year (fraction). */
    yearlyIncrement: Dec;
    /** Maximum rate (fraction). */
    maxRate: Dec;
  };
  cnps: {
    pensionEmployeeRate: Dec;
    pensionEmployerRate: Dec;
    pensionCeiling: Dec;
    familyBenefitsRate: Dec;
    familyBenefitsCeiling: Dec;
    maternityRate: Dec;
    maternityCeiling: Dec;
    /** Default work-accident rate (2 % to 5 % depending on the sector risk). */
    workAccidentRate: Dec;
    workAccidentCeiling: Dec;
  };
  cmu: {
    employeeAmount: Dec;
    employerAmount: Dec;
    /** Employer share per covered dependant. */
    beneficiaryEmployerAmount: Dec;
    /** Employee share per covered dependant. */
    beneficiaryEmployeeAmount: Dec;
  };
  its: {
    /** Abatement applied to the taxable gross before the scale (fraction). */
    abatementRate: Dec;
    /** Whether employee social contributions reduce the ITS base. */
    deductEmployeePension: boolean;
    brackets: TaxBracket[];
    familyReductions: FamilyReduction[];
  };
  employerTaxes: {
    apprenticeshipRate: Dec;
    continuingTrainingRate: Dec;
    nationalContributionRate: Dec;
  };
}

// ---------------------------------------------------------------------------
// Payroll plan (rubriques)
// ---------------------------------------------------------------------------

export type ItemKind = "GAIN" | "DEDUCTION";

/**
 * How the amount of an item is computed:
 * - AMOUNT: `amount` given, or `quantity * rate`.
 * - OVERTIME: `quantity` hours paid `hourlyRate * (1 + overtimeCoefficient)`.
 * - ABSENCE_DAYS: `quantity` unpaid days deducted from the gross.
 * - RATE_OF_BASE: `rate` % of the (prorated) base salary.
 */
export type ItemCalc = "AMOUNT" | "OVERTIME" | "ABSENCE_DAYS" | "RATE_OF_BASE";

export interface PayrollItemDef {
  code: string;
  label: string;
  kind: ItemKind;
  calc: ItemCalc;
  /** Taxable for ITS (GAIN only). */
  taxable: boolean;
  /** Subject to CNPS contributions (GAIN only). */
  cnpsSubject: boolean;
  /** Part of the amount exempt from ITS and CNPS (e.g. transport allowance). */
  exemptCeiling?: DecimalInput | null;
  /** Benefit in kind: counted in the gross, then deducted from the net pay. */
  inKind?: boolean;
  /** Default rate (fraction for AMOUNT quantity*rate, percent for RATE_OF_BASE). */
  defaultRate?: DecimalInput | null;
  /** Overtime premium as a fraction (0.15 = +15 %). */
  overtimeCoefficient?: DecimalInput | null;
  sortOrder?: number;
}

/** A monthly variable or recurring element applied to an employee. */
export interface PayrollElement {
  itemCode: string;
  quantity?: DecimalInput | null;
  amount?: DecimalInput | null;
  rate?: DecimalInput | null;
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

export interface PayrollContext {
  period: { year: number; month: number };
  employee: {
    /** Number of tax parts (quotient familial): 1, 1.5, 2, ... */
    taxParts: DecimalInput;
    /** Date used for the seniority bonus. */
    seniorityDate: IsoDate;
    /** Dependants covered by the CMU. Each one adds the employee and employer shares. */
    cmuBeneficiaries?: number;
  };
  contract: {
    baseSalary: DecimalInput;
    startDate: IsoDate;
    endDate?: IsoDate | null;
    /** Overrides the rules' monthly hours (part-time contracts). */
    monthlyHours?: DecimalInput | null;
    /** Work-accident rate for this company (overrides the legal default). */
    workAccidentRate?: DecimalInput | null;
  };
  items: PayrollItemDef[];
  elements: PayrollElement[];
}

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

export type LineSection =
  | "EARNING"
  | "EMPLOYEE_CONTRIBUTION"
  | "TAX"
  | "DEDUCTION"
  | "EMPLOYER_CONTRIBUTION"
  | "EMPLOYER_TAX";

export interface PayslipLine {
  code: string;
  label: string;
  section: LineSection;
  /** Base on which the rate/quantity applies (explainability). */
  base: Dec | null;
  /** Rate as a percentage (6.3 = 6.3 %), or a unit rate for hours. */
  rate: Dec | null;
  amount: Dec;
  /** Short human-readable explanation of the computation. */
  note?: string;
  sortOrder: number;
}

export interface ItsBreakdownSlice {
  from: Dec;
  to: Dec | null;
  rate: Dec;
  base: Dec;
  amount: Dec;
}

export type PayslipWarningCode = "NET_NEGATIVE" | "ZERO_GROSS" | "PARTIAL_PERIOD";

export interface PayslipWarning {
  code: PayslipWarningCode;
  message: string;
}

export interface PayrollResult {
  lines: PayslipLine[];
  totals: {
    gross: Dec;
    cnpsBase: Dec;
    taxableGross: Dec;
    itsBase: Dec;
    employeeContributions: Dec;
    its: Dec;
    deductions: Dec;
    netTaxable: Dec;
    netPay: Dec;
    employerContributions: Dec;
    employerTaxes: Dec;
    employerCost: Dec;
  };
  seniorityYears: number;
  seniorityRate: Dec;
  /** Share of the month worked (entry/exit proration). */
  prorataRatio: Dec;
  itsBreakdown: ItsBreakdownSlice[];
  itsFamilyReduction: Dec;
  warnings: PayslipWarning[];
}

export class PayrollError extends Error {
  constructor(
    public readonly code:
      | "MISSING_RULE"
      | "UNKNOWN_ITEM"
      | "NO_CONTRACT_IN_PERIOD"
      | "INVALID_INPUT",
    message: string,
  ) {
    super(message);
    this.name = "PayrollError";
  }
}
