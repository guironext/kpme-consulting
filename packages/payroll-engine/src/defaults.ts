import { RULE_CODES } from "./rules";
import type { PayrollItemDef } from "./types";

/**
 * Indicative defaults used to bootstrap a new organization.
 *
 * ⚠️ These values are starting points ONLY. Every rate, ceiling and bracket
 * must be validated by an Ivorian payroll expert against the official sources
 * (CNPS, DGI, Code du travail, convention collective) before real use.
 * They are copied into the organization's own versioned parameters, where
 * they can be edited without any redeployment.
 */
export const DEFAULTS_EFFECTIVE_FROM = "2024-01-01";

export interface DefaultRuleDef {
  code: string;
  label: string;
  value: string;
  /** `RATE` values are stored as fractions (0.063 = 6.3 %). */
  unit: "RATE" | "AMOUNT" | "NUMBER" | "FLAG";
  group: "TEMPS" | "ANCIENNETE" | "CNPS" | "CMU" | "ITS" | "TAXES";
}

export const DEFAULT_LEGAL_RULES: DefaultRuleDef[] = [
  { code: RULE_CODES.WORK_MONTHLY_HOURS, label: "Heures mensuelles (base horaire)", value: "173.33", unit: "NUMBER", group: "TEMPS" },
  { code: RULE_CODES.ABSENCE_DIVISOR, label: "Diviseur journalier des absences", value: "30", unit: "NUMBER", group: "TEMPS" },

  { code: RULE_CODES.SENIORITY_MIN_YEARS, label: "Ancienneté minimale (années)", value: "2", unit: "NUMBER", group: "ANCIENNETE" },
  { code: RULE_CODES.SENIORITY_START_RATE, label: "Taux de la prime à l'ancienneté minimale", value: "0.02", unit: "RATE", group: "ANCIENNETE" },
  { code: RULE_CODES.SENIORITY_YEARLY_INCREMENT, label: "Majoration par année supplémentaire", value: "0.01", unit: "RATE", group: "ANCIENNETE" },
  { code: RULE_CODES.SENIORITY_MAX_RATE, label: "Taux maximum de la prime d'ancienneté", value: "0.25", unit: "RATE", group: "ANCIENNETE" },

  { code: RULE_CODES.CNPS_PENSION_EMPLOYEE_RATE, label: "CNPS retraite – part salariale", value: "0.063", unit: "RATE", group: "CNPS" },
  { code: RULE_CODES.CNPS_PENSION_EMPLOYER_RATE, label: "CNPS retraite – part patronale", value: "0.077", unit: "RATE", group: "CNPS" },
  { code: RULE_CODES.CNPS_PENSION_CEILING, label: "CNPS retraite – plafond mensuel", value: "1647315", unit: "AMOUNT", group: "CNPS" },
  { code: RULE_CODES.CNPS_FAMILY_RATE, label: "CNPS prestations familiales – taux patronal", value: "0.0575", unit: "RATE", group: "CNPS" },
  { code: RULE_CODES.CNPS_FAMILY_CEILING, label: "CNPS prestations familiales – plafond mensuel", value: "75000", unit: "AMOUNT", group: "CNPS" },
  { code: RULE_CODES.CNPS_MATERNITY_RATE, label: "CNPS maternité – taux patronal", value: "0.0075", unit: "RATE", group: "CNPS" },
  { code: RULE_CODES.CNPS_MATERNITY_CEILING, label: "CNPS maternité – plafond mensuel", value: "75000", unit: "AMOUNT", group: "CNPS" },
  { code: RULE_CODES.CNPS_WORK_ACCIDENT_RATE, label: "CNPS accidents du travail – taux patronal par défaut", value: "0.02", unit: "RATE", group: "CNPS" },
  { code: RULE_CODES.CNPS_WORK_ACCIDENT_CEILING, label: "CNPS accidents du travail – plafond mensuel", value: "75000", unit: "AMOUNT", group: "CNPS" },

  { code: RULE_CODES.CMU_EMPLOYEE_AMOUNT, label: "CMU – part salariale (salarié)", value: "500", unit: "AMOUNT", group: "CMU" },
  { code: RULE_CODES.CMU_EMPLOYER_AMOUNT, label: "CMU – part patronale", value: "500", unit: "AMOUNT", group: "CMU" },
  { code: RULE_CODES.CMU_PER_BENEFICIARY_AMOUNT, label: "CMU – part ayant droit couvert à la charge de l'employeur", value: "500", unit: "AMOUNT", group: "CMU" },
  { code: RULE_CODES.CMU_PER_BENEFICIARY_EMPLOYEE_AMOUNT, label: "CMU – part ayant droit couvert à la charge de l'employé", value: "500", unit: "AMOUNT", group: "CMU" },

  { code: RULE_CODES.ITS_ABATEMENT_RATE, label: "ITS – abattement sur le brut imposable", value: "0.2", unit: "RATE", group: "ITS" },
  { code: RULE_CODES.ITS_DEDUCT_EMPLOYEE_PENSION, label: "ITS – déduire la retraite salariale de l'assiette (1 = oui)", value: "0", unit: "FLAG", group: "ITS" },

  { code: RULE_CODES.TAX_APPRENTICESHIP_RATE, label: "Taxe d'apprentissage – taux patronal", value: "0.004", unit: "RATE", group: "TAXES" },
  { code: RULE_CODES.TAX_CONTINUING_TRAINING_RATE, label: "Formation professionnelle continue (FDFP) – taux patronal", value: "0.012", unit: "RATE", group: "TAXES" },
  { code: RULE_CODES.TAX_NATIONAL_CONTRIBUTION_RATE, label: "Contribution nationale (CN) – taux patronal", value: "0.012", unit: "RATE", group: "TAXES" },
];

/** Monthly ITS scale (tranches). `to: null` = no upper bound. */
export const DEFAULT_ITS_BRACKETS = [
  { lowerBound: "0", upperBound: "75000", rate: "0" },
  { lowerBound: "75000", upperBound: "240000", rate: "0.16" },
  { lowerBound: "240000", upperBound: "800000", rate: "0.21" },
  { lowerBound: "800000", upperBound: "2400000", rate: "0.24" },
  { lowerBound: "2400000", upperBound: "8000000", rate: "0.28" },
  { lowerBound: "8000000", upperBound: null, rate: "0.32" },
] as const;

/** Monthly tax reduction granted per number of family parts. */
export const DEFAULT_FAMILY_REDUCTIONS = [
  { parts: "1", amount: "0" },
  { parts: "1.5", amount: "5500" },
  { parts: "2", amount: "11000" },
  { parts: "2.5", amount: "16500" },
  { parts: "3", amount: "22000" },
  { parts: "3.5", amount: "27500" },
  { parts: "4", amount: "33000" },
  { parts: "4.5", amount: "38500" },
  { parts: "5", amount: "44000" },
] as const;

/** Reserved ASCII codes for the lines the engine produces itself. */
export const SYSTEM_LINE_CODES = {
  BASE_SALARY: "1000",
  SENIORITY: "1020",
  CNPS_PENSION_EMPLOYEE: "3030",
  CMU_EMPLOYEE: "3040",
  ITS: "4010",
  /** Réduction d'impôt pour charges de famille (affichée sur le bulletin). */
  FAMILY_TAX_REDUCTION: "4011",
  IN_KIND_DEDUCTION: "2070",
  CNPS_PENSION_EMPLOYER: "3034",
  CNPS_FAMILY: "3031",
  CNPS_MATERNITY: "3032",
  CNPS_WORK_ACCIDENT: "3033",
  CMU_EMPLOYER: "3041",
  APPRENTICESHIP_TAX: "2040",
  CONTINUING_TRAINING_TAX: "2021",
  NATIONAL_CONTRIBUTION: "2022",
} as const;

/** Default payroll plan (rubriques) created for a new organization. */
export const DEFAULT_PAYROLL_ITEMS: Array<
  PayrollItemDef & { description?: string; recurring?: boolean }
> = [
  { code: "1000", label: "Salaire catégoriel", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 1, description: "Repris automatiquement depuis le contrat (ligne système 1000)." },
  { code: "1007", label: "Salaire base horaire", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 2, description: "Heures mensuelles multipliées par le taux horaire. Affiché sous le salaire catégoriel. Le montant reprend le salaire déjà compté dans le brut." },
  { code: "1020", label: "Prime d'ancienneté", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 3, description: "Calculée automatiquement selon l'ancienneté (ligne système 1020)." },
  { code: "5010", label: "Indemnité de transport", kind: "GAIN", calc: "AMOUNT", taxable: false, cnpsSubject: false, exemptCeiling: "30000", sortOrder: 30, recurring: true, description: "Rubrique non imposable : hors ITS et hors CNPS." },
  { code: "1101", label: "Indemnité de logement", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 31, recurring: true },
  { code: "1102", label: "Prime de responsabilité", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 32, recurring: true },
  { code: "1103", label: "Prime de rendement", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 33 },
  { code: "1104", label: "Prime exceptionnelle", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 34 },
  { code: "1105", label: "Commissions", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 35 },
  { code: "1106", label: "Avantage en nature", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, inKind: true, sortOrder: 36, recurring: true, description: "Inclus dans le brut puis déduit du net à payer." },
  { code: "1107", label: "Remboursement de frais", kind: "GAIN", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 37 },
  { code: "5040", label: "Acompte paie", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 83, description: "Rubrique non imposable : acompte déjà versé, retenu sur le net." },
  { code: "5060", label: "Assurance", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 84, description: "Rubrique non imposable : retenue d'assurance sur le net." },
  { code: "1019", label: "Heures supplémentaires à 15 %", kind: "GAIN", calc: "OVERTIME", overtimeCoefficient: "0.15", taxable: true, cnpsSubject: true, sortOrder: 20 },
  { code: "1031", label: "Heures supplémentaires à 50 %", kind: "GAIN", calc: "OVERTIME", overtimeCoefficient: "0.5", taxable: true, cnpsSubject: true, sortOrder: 21 },
  { code: "1032", label: "Heures supplémentaires à 75 % (nuit, dimanche, férié)", kind: "GAIN", calc: "OVERTIME", overtimeCoefficient: "0.75", taxable: true, cnpsSubject: true, sortOrder: 22 },
  { code: "1033", label: "Heures supplémentaires à 100 % (nuit dimanche/férié)", kind: "GAIN", calc: "OVERTIME", overtimeCoefficient: "1", taxable: true, cnpsSubject: true, sortOrder: 23 },
  { code: "1010", label: "Absences non payées (jours)", kind: "GAIN", calc: "ABSENCE_DAYS", taxable: true, cnpsSubject: true, sortOrder: 10 },
  { code: "2010", label: "Remboursement d'avance sur salaire", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 80 },
  { code: "2020", label: "Remboursement de prêt", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 81 },
  { code: "2030", label: "Saisie / retenue sur salaire", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 82 },
  { code: "3030", label: "CNPS – Retraite (part salariale)", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 90, description: "Cotisation CNPS retraite salariale, calculée automatiquement sur le bulletin." },
  { code: "3031", label: "CNPS – Prestations familiales", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 91, description: "Cotisation CNPS prestations familiales (part patronale), calculée automatiquement." },
  { code: "3032", label: "CNPS – Maternité", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 92, description: "Cotisation CNPS maternité (part patronale), calculée automatiquement." },
  { code: "3033", label: "CNPS – Accidents du travail", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 93, description: "Cotisation CNPS accidents du travail (part patronale), calculée automatiquement." },
  { code: "3034", label: "CNPS – Retraite (part patronale)", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 94, description: "Cotisation CNPS retraite patronale, calculée automatiquement sur le bulletin." },
  { code: "2040", label: "Taxe d'apprentissage", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 95, description: "Taxe d'apprentissage patronale, calculée automatiquement sur le bulletin." },
  { code: "2021", label: "Taxe FPC", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 96, description: "Formation professionnelle continue (FPC / FDFP), calculée automatiquement sur le bulletin." },
  { code: "2022", label: "CN contribution nationale", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 97, description: "Contribution nationale patronale (1,2 % du brut imposable), calculée automatiquement sur le bulletin." },
];

/** CNPS, apprenticeship tax, FPC and CN rubriques shown on every company plan de paie. */
export const STATUTORY_PAYROLL_ITEMS = DEFAULT_PAYROLL_ITEMS.filter((i) =>
  ["3030", "3031", "3032", "3033", "3034", "2040", "2021", "2022"].includes(i.code),
);

/** Engine-owned bulletin lines that must appear on every company plan de paie. */
export const SYSTEM_PAYSLIP_PAYROLL_ITEMS: Array<
  PayrollItemDef & { description?: string }
> = [
  { code: "3040", label: "CMU (part salariale)", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 89, description: "Cotisation CMU salariale, calculée automatiquement sur le bulletin." },
  { code: "3041", label: "CMU (part patronale)", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 98, description: "Cotisation CMU patronale, calculée automatiquement sur le bulletin." },
  { code: "4010", label: "Impôt sur traitements et salaires (ITS)", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 88, description: "ITS calculé automatiquement sur le bulletin." },
  { code: "4011", label: "Réduction pour charges de famille (RCF)", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 87, description: "Réduction ITS pour charges de famille, affichée sur le bulletin." },
  { code: "2070", label: "Avantages en nature (déduction)", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 79, description: "Contrepartie des avantages en nature, déduite du net à payer." },
];

/** Exceptional lines shown on every company plan de paie and on bulletins de congés. */
export const EXCEPTIONAL_PAYROLL_ITEMS: Array<
  PayrollItemDef & { description?: string }
> = [
  { code: "1005", label: "Allocation de congé", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 39, description: "Rubrique exceptionnelle : allocation de congé, affichée sur le bulletin de congés." },
  { code: "1006", label: "Gratification", kind: "GAIN", calc: "AMOUNT", taxable: true, cnpsSubject: true, sortOrder: 40, description: "Rubrique exceptionnelle : gratification, affichée sur le bulletin de congés." },
];

/** Non-imposable lines shown on every company plan de paie. */
export const NON_SOUMISE_PAYROLL_ITEMS: Array<
  PayrollItemDef & { description?: string; recurring?: boolean }
> = [
  { code: "5030", label: "Indemnité de transport", kind: "GAIN", calc: "AMOUNT", taxable: false, cnpsSubject: false, exemptCeiling: "30000", sortOrder: 38, recurring: true, description: "Rubrique non imposable : indemnité de transport, hors ITS et hors CNPS." },
  { code: "5040", label: "Acompte paie", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 83, description: "Rubrique non imposable : acompte déjà versé, retenu sur le net." },
  { code: "5060", label: "Assurance", kind: "DEDUCTION", calc: "AMOUNT", taxable: false, cnpsSubject: false, sortOrder: 84, description: "Rubrique non imposable : retenue d'assurance sur le net." },
];
