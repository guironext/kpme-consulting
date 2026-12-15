import type { BadgeTone } from "@/components/ui/badge";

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
  RECTIFICATIVE: "Bulletin rectificatif",
} as const;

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

export const ITEM_KIND = { GAIN: "Gain", DEDUCTION: "Retenue" } as const;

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
