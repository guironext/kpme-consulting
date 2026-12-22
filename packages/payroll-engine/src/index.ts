export { calculate, fullYearsBetween } from "./calculate";
export {
  DEFAULT_MONTHLY_HOURS,
  HOURLY_BASE_CODE,
  HOURLY_BASE_FORMULA,
  HOURLY_BASE_LABEL,
  hourlyBaseParts,
  isHourlyBaseSalaryLabel,
  resolveHourlyBaseItem,
} from "./hourly-base";
export {
  isAsciiPayslipCode,
  resolvePayslipLineCode,
  resolvePayslipSystemCodes,
} from "./line-codes";
export { buildRules, RULE_CODES } from "./rules";
export type {
  LegalRuleRow,
  TaxBracketRow,
  FamilyReductionRow,
  RuleSource,
  RuleCode,
} from "./rules";
export {
  DEFAULT_LEGAL_RULES,
  DEFAULT_ITS_BRACKETS,
  DEFAULT_FAMILY_REDUCTIONS,
  DEFAULT_PAYROLL_ITEMS,
  STATUTORY_PAYROLL_ITEMS,
  SYSTEM_PAYSLIP_PAYROLL_ITEMS,
  NON_SOUMISE_PAYROLL_ITEMS,
  EXCEPTIONAL_PAYROLL_ITEMS,
  DEFAULTS_EFFECTIVE_FROM,
  SYSTEM_LINE_CODES,
} from "./defaults";
export type { DefaultRuleDef } from "./defaults";
export { D, dec, roundFcfa } from "./money";
export type { Dec, DecimalInput, RoundingMode } from "./money";
export * from "./types";
