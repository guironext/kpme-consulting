import type { BadgeTone } from "@/components/ui/badge";
import { isHourlyBaseSalaryLabel } from "@nova/payroll-engine";

/** French labels for enums (display only). */

export const PERIOD_STATUS: Record<
  "OPEN" | "CALCULATED" | "VALIDATED" | "CLOSED",
  { label: string; tone: BadgeTone }
> = {
  OPEN: { label: "Ouverte", tone: "neutral" },
  CALCULATED: { label: "Calculée", tone: "primary" },
  VALIDATED: { label: "Validée", tone: "warning" },
  CLOSED: { label: "Clôturée", tone: "success" },
};

export const CONTRACT_TYPES = {
  CDI: "CDI",
  CDD: "CDD",
  STAGE: "Stage",
  JOURNALIER: "Journalier",
} as const;

export const PAYSLIP_TYPES = {
  NORMAL: "Bulletin normal",
  CONGES: "Bulletin de congés",
  GRATIFICATION: "Bulletin de gratification",
  EMPLOYER: "Bulletin Employer",
  RECTIFICATIVE: "Bulletin rectificatif",
} as const;

export function payslipTypeTone(type: string): BadgeTone {
  if (type === "NORMAL") return "primary";
  if (type === "CONGES") return "warning";
  if (type === "EMPLOYER") return "neutral";
  return "success";
}

export const EMPLOYEE_STATUS: Record<"ACTIVE" | "SUSPENDED" | "LEFT", { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: "Actif", tone: "success" },
  SUSPENDED: { label: "Suspendu", tone: "warning" },
  LEFT: { label: "Sorti", tone: "neutral" },
};

export const MARITAL_STATUS = {
  SINGLE: "Célibataire",
  MARRIED: "Marié(e)",
  DIVORCED: "Divorcé(e)",
  WIDOWED: "Veuf / veuve",
} as const;

export const GENDER = { M: "Homme", F: "Femme" } as const;

export const RELATION = { SPOUSE: "Conjoint(e)", CHILD: "Enfant", OTHER: "Autre" } as const;

export const LINE_SECTIONS = {
  EARNING: "Gains",
  EMPLOYEE_CONTRIBUTION: "Cotisations salariales",
  TAX: "Impôt",
  DEDUCTION: "Retenues",
  EMPLOYER_CONTRIBUTION: "Cotisations patronales",
  EMPLOYER_TAX: "Taxes patronales",
} as const;

/** Rubriques offered in the bulletin Section list, including the display groups. */
export const PAYSLIP_RUBRIQUE_CHOICES = [
  { value: "EARNING", label: "Gains" },
  { value: "NON_IMPOSABLE", label: "Non imposable" },
  { value: "EXCEPTIONAL", label: "Exceptionnelle" },
  { value: "EMPLOYEE_CONTRIBUTION", label: "Cotisations salariales" },
  { value: "TAX", label: "Impôt" },
  { value: "DEDUCTION", label: "Retenues" },
  { value: "EMPLOYER_CONTRIBUTION", label: "Cotisations patronales" },
  { value: "EMPLOYER_TAX", label: "Taxes patronales" },
] as const;

export type PayslipRubriqueChoice = (typeof PAYSLIP_RUBRIQUE_CHOICES)[number]["value"];

const LINE_SECTION_VALUES = new Set<string>(Object.keys(LINE_SECTIONS));

export function isPayslipRubriqueChoice(value: string): value is PayslipRubriqueChoice {
  return PAYSLIP_RUBRIQUE_CHOICES.some((choice) => choice.value === value);
}

export function lineSectionForRubrique(
  choice: PayslipRubriqueChoice,
  current: keyof typeof LINE_SECTIONS,
): keyof typeof LINE_SECTIONS {
  if (choice === "NON_IMPOSABLE") return current === "EARNING" ? "EARNING" : "DEDUCTION";
  if (choice === "EXCEPTIONAL") return "EARNING";
  return choice;
}

export const ITEM_KIND = { GAIN: "Gain", DEDUCTION: "Retenue" } as const;

/** UI type for plan-de-paie forms (maps to ItemKind + taxable/cnps flags). */
export const ITEM_TYPE_OPTIONS = [
  { value: "", label: "\u00a0" },
  { value: "GAIN", label: "Gain" },
  { value: "DEDUCTION", label: "Retenue" },
  { value: "NON_SOUMIS", label: "Non imposable" },
] as const;

export type ItemTypeUi = "GAIN" | "DEDUCTION" | "NON_SOUMIS";

/** Derive the form type from stored kind + tax/CNPS flags. */
export function itemTypeUi(item: {
  kind: "GAIN" | "DEDUCTION";
  taxable: boolean;
  cnpsSubject: boolean;
}): ItemTypeUi {
  if (item.kind === "DEDUCTION") return "DEDUCTION";
  if (!item.taxable && !item.cnpsSubject) return "NON_SOUMIS";
  return "GAIN";
}

/** Allocation de congé, gratification and the other lines of the Exceptionnelle rubrique. */
export function isExceptionalPayrollItem(item: { label: string }): boolean {
  const label = payrollItemLabelKey(item.label);
  if (!label) return false;
  if (label.includes("gratification")) return true;
  return label.includes("allocation") && label.includes("conge");
}

export function isGratificationPayrollItem(item: { label: string }): boolean {
  return payrollItemLabelKey(item.label).includes("gratification");
}

/** Salaire de base / salaire catégoriel : absent des bulletins de congés et de gratification. */
export function isBaseSalaryPayslipLine(line: { label: string }): boolean {
  const key = payrollItemLabelKey(line.label);
  return key === "salaire de base" || key === "salaire categoriel";
}

/** Détail heures × taux, affiché sous le salaire catégoriel et hors brut. */
export function isHourlyBaseSalaryLine(line: { label: string }): boolean {
  return isHourlyBaseSalaryLabel(line.label);
}

/** On a Bulletin Employer the hourly line is the paid base salary, not a memo. */
export function hourlySalaryCountsInGross(payslipType?: string | null): boolean {
  return payslipType === "EMPLOYER";
}

/** Hourly memo lines stay out of CNPS and ITS bases, except on a Bulletin Employer. */
export function hourlyLineExcludedFromStatutoryBase(
  line: { label: string },
  payslipType?: string | null,
): boolean {
  return isHourlyBaseSalaryLine(line) && !hourlySalaryCountsInGross(payslipType);
}

/** Prime d'ancienneté : absente des bulletins de congés et de gratification. */
export function isSeniorityPayslipLine(line: { label: string }): boolean {
  const key = payrollItemLabelKey(line.label);
  return key === "anciennete" || key === "prime d anciennete" || key.startsWith("prime d anciennete ");
}

/** Indemnité de transport : absente du bulletin de gratification. */
export function isTransportAllowancePayslipLine(line: { label: string }): boolean {
  const key = payrollItemLabelKey(line.label);
  return key === "indemnite de transport" || key.startsWith("indemnite de transport ");
}

/** CMU part salariale : absente du bulletin de gratification. */
export function isCmuEmployeePayslipLine(line: { label: string; code?: string }): boolean {
  const key = payrollItemLabelKey(line.label);
  if (line.code?.trim() === "3040") return true;
  return key.includes("cmu") && key.includes("salarial");
}

/** N° absents du bulletin de gratification, même si le libellé change d'une société à l'autre. */
export const GRATIFICATION_REMOVED_CODES = ["3031", "3032", "3033", "3041", "1010", "9010"] as const;

export function isGratificationRemovedCode(code: string | null | undefined): boolean {
  const value = code?.trim() ?? "";
  return (GRATIFICATION_REMOVED_CODES as readonly string[]).includes(value);
}

/** Lignes absentes du bulletin de gratification. */
export function isGratificationRemovedPayslipLine(line: { label: string; code?: string }): boolean {
  return (
    isGratificationRemovedCode(line.code) ||
    isBaseSalaryPayslipLine(line) ||
    isSeniorityPayslipLine(line) ||
    isTransportAllowancePayslipLine(line) ||
    isCmuEmployeePayslipLine(line)
  );
}

export function isLeaveAllowancePayslipLine(line: { label: string }): boolean {
  const key = payrollItemLabelKey(line.label);
  return key.includes("allocation") && key.includes("conge");
}

/** N° absents du bulletin de congés, même si le libellé change d'une société à l'autre. */
export const CONGES_REMOVED_CODES = ["9000", "5010", "3040", "3041"] as const;

export function isCongesRemovedCode(code: string | null | undefined): boolean {
  const value = code?.trim() ?? "";
  return (CONGES_REMOVED_CODES as readonly string[]).includes(value);
}

export function isCongesRemovedPayslipLine(line: { code?: string }): boolean {
  return isCongesRemovedCode(line.code);
}

/** Lignes du bulletin normal qui ne figurent pas sur le bulletin de congés. */
export function isCongesReplacedPayslipLine(line: { label: string }): boolean {
  return isBaseSalaryPayslipLine(line) || isSeniorityPayslipLine(line) || isHourlyBaseSalaryLine(line);
}

/**
 * Allocation de congé appears on a bulletin de congés.
 * Gratification stays on the bulletin de gratification, not on the bulletin de congés.
 */
export function exceptionalLineVisibleOnPayslip(
  line: { label: string },
  payslipType: string,
): boolean {
  if (!isExceptionalPayrollItem(line)) return true;
  if (payslipType === "CONGES") return !isGratificationPayrollItem(line);
  if (payslipType === "GRATIFICATION" && isGratificationPayrollItem(line)) return true;
  return false;
}

/** A line added on the bulletin stays visible for a normal bulletin, a congé, or a gratification. */
export function payslipLineShownOnBulletin(
  line: { label: string; code?: string; manual?: boolean | null; rubrique?: string | null },
  payslipType: string,
): boolean {
  if (payslipType === "GRATIFICATION" && isGratificationRemovedPayslipLine(line)) return false;
  if (payslipType === "CONGES" && isCongesRemovedPayslipLine(line)) return false;
  if (line.manual || line.rubrique) return true;
  return (
    exceptionalLineVisibleOnPayslip(line, payslipType) &&
    !(payslipType === "CONGES" && isCongesReplacedPayslipLine(line))
  );
}

type RubriqueLine = {
  code: string;
  label: string;
  section?: string;
  rubrique?: string | null;
  manual?: boolean | null;
};

export function payslipLineIsNonImposable(
  line: RubriqueLine,
  planItems: ReadonlyArray<PayrollPlanItemRef>,
): boolean {
  if (line.rubrique === "NON_IMPOSABLE") return true;
  if (line.rubrique) return false;
  return isNonImposablePayslipLine(line, planItems);
}

export function payslipLineIsExceptional(line: { label: string; rubrique?: string | null }): boolean {
  if (line.rubrique === "EXCEPTIONAL") return true;
  if (line.rubrique) return false;
  return isExceptionalPayrollItem(line);
}

/** Lines printed under Exceptionnelle. A chosen rubrique wins over the automatic placement. */
export function payslipLineInExceptionalRubrique(
  line: { label: string; rubrique?: string | null; manual?: boolean | null },
  payslipType: string,
): boolean {
  if (!payslipLineIsExceptional(line)) return false;
  if (line.rubrique === "EXCEPTIONAL") return true;
  if (line.rubrique) return false;
  if (line.manual) return false;
  return payslipType === "CONGES";
}

export function payslipLineSectionChoice(
  line: RubriqueLine,
  planItems: ReadonlyArray<PayrollPlanItemRef>,
  payslipType: string,
): PayslipRubriqueChoice {
  if (payslipLineIsNonImposable(line, planItems)) return "NON_IMPOSABLE";
  if (payslipLineInExceptionalRubrique(line, payslipType)) return "EXCEPTIONAL";
  if (line.rubrique === "EXCEPTIONAL") return "EXCEPTIONAL";
  if (line.rubrique && LINE_SECTION_VALUES.has(line.rubrique)) {
    return line.rubrique as PayslipRubriqueChoice;
  }
  if (line.section && LINE_SECTION_VALUES.has(line.section)) {
    return line.section as PayslipRubriqueChoice;
  }
  return "EARNING";
}

export function payrollItemLabelKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Transport, acompte, assurance and other hors ITS / CNPS lines. */
export function isNonSoumisePayrollItem(item: {
  code: string;
  label: string;
  kind: "GAIN" | "DEDUCTION";
  taxable: boolean;
  cnpsSubject: boolean;
}): boolean {
  if (itemTypeUi(item) === "NON_SOUMIS") return true;
  const label = payrollItemLabelKey(item.label);
  if (/\bacompte\b/.test(label)) return true;
  if (label === "assurance" || /^assurance\b/.test(label)) return true;
  if (/indemnite de transport/.test(label) && (item.code === "5010" || item.code.startsWith("50"))) {
    return true;
  }
  return false;
}

export type PayrollPlanItemRef = {
  code: string;
  label: string;
  kind: "GAIN" | "DEDUCTION";
  taxable: boolean;
  cnpsSubject: boolean;
  active?: boolean;
};

const TAX_OR_CONTRIBUTION_SECTIONS = new Set([
  "EMPLOYEE_CONTRIBUTION",
  "TAX",
  "EMPLOYER_CONTRIBUTION",
  "EMPLOYER_TAX",
]);

/**
 * Bulletin line that belongs under the "Non imposable" rubrique.
 * Prefer the company plan item (code), then the plan label, then the same
 * label/code rules used on the payroll-items page.
 */
/** Show a non-imposable bulletin line only when its amount is greater than zero. */
export function nonImposableLineVisible(amount: string | number | null | undefined): boolean {
  const value = Number(amount ?? 0);
  return Number.isFinite(value) && value > 0;
}

export function isNonImposablePayslipLine(
  line: { code: string; label: string; section?: string },
  planItems: ReadonlyArray<PayrollPlanItemRef>,
): boolean {
  if (isHourlyBaseSalaryLine(line)) return false;
  const code = line.code.trim();
  const planItem = planItems.find((item) => item.code === code);
  if (planItem) return isNonSoumisePayrollItem(planItem);

  const label = payrollItemLabelKey(line.label);
  if (
    label &&
    planItems.some(
      (item) => isNonSoumisePayrollItem(item) && payrollItemLabelKey(item.label) === label,
    )
  ) {
    return true;
  }

  if (line.section && TAX_OR_CONTRIBUTION_SECTIONS.has(line.section)) return false;

  return isNonSoumisePayrollItem({
    code,
    label: line.label,
    kind: line.section === "DEDUCTION" ? "DEDUCTION" : "GAIN",
    taxable: true,
    cnpsSubject: true,
  });
}

export function itemTypeLabel(item: {
  code?: string;
  label?: string;
  kind: "GAIN" | "DEDUCTION";
  taxable: boolean;
  cnpsSubject: boolean;
}): string {
  if (
    item.code &&
    item.label &&
    isNonSoumisePayrollItem({
      code: item.code,
      label: item.label,
      kind: item.kind,
      taxable: item.taxable,
      cnpsSubject: item.cnpsSubject,
    })
  ) {
    return "Non imposable";
  }
  const ui = itemTypeUi(item);
  if (ui === "NON_SOUMIS") return "Non imposable";
  if (item.label && isExceptionalPayrollItem({ label: item.label })) return "Exceptionnelle";
  return ITEM_KIND[ui];
}

export const ITEM_CALC = {
  AMOUNT: "Montant / quantité × taux",
  OVERTIME: "Heures supplémentaires",
  ABSENCE_DAYS: "Absence (jours)",
  RATE_OF_BASE: "% du salaire de base",
} as const;

export const RULE_GROUPS: Record<string, string> = {
  TEMPS: "Temps de travail",
  ANCIENNETE: "Prime d'ancienneté",
  CNPS: "CNPS",
  CMU: "CMU",
  ITS: "ITS",
  TAXES: "Taxes patronales",
};
