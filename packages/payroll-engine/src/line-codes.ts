import { SYSTEM_LINE_CODES } from "./defaults";

export type PlanItemRef = { code: string; label: string };

const ASCII_CODE = /^\d{1,10}$/;

const LEGACY_TO_SYSTEM: Record<string, keyof typeof SYSTEM_LINE_CODES> = {
  SALAIRE_BASE: "BASE_SALARY",
  SALAIRE_CATEGORIEL: "BASE_SALARY",
  PRIME_ANCIENNETE: "SENIORITY",
  CNPS_RETRAITE_S: "CNPS_PENSION_EMPLOYEE",
  CMU_S: "CMU_EMPLOYEE",
  ITS: "ITS",
  RCF: "FAMILY_TAX_REDUCTION",
  AVN_RETENUE: "IN_KIND_DEDUCTION",
  CNPS_RETRAITE_P: "CNPS_PENSION_EMPLOYER",
  CNPS_PF: "CNPS_FAMILY",
  CNPS_MAT: "CNPS_MATERNITY",
  CNPS_AT: "CNPS_WORK_ACCIDENT",
  CMU_P: "CMU_EMPLOYER",
  TAXE_APPRENTISSAGE: "APPRENTICESHIP_TAX",
  FDFP: "CONTINUING_TRAINING_TAX",
};

const SYSTEM_DEFAULTS: Record<keyof typeof SYSTEM_LINE_CODES, string> = {
  BASE_SALARY: SYSTEM_LINE_CODES.BASE_SALARY,
  SENIORITY: SYSTEM_LINE_CODES.SENIORITY,
  CNPS_PENSION_EMPLOYEE: SYSTEM_LINE_CODES.CNPS_PENSION_EMPLOYEE,
  CMU_EMPLOYEE: SYSTEM_LINE_CODES.CMU_EMPLOYEE,
  ITS: SYSTEM_LINE_CODES.ITS,
  FAMILY_TAX_REDUCTION: SYSTEM_LINE_CODES.FAMILY_TAX_REDUCTION,
  IN_KIND_DEDUCTION: SYSTEM_LINE_CODES.IN_KIND_DEDUCTION,
  CNPS_PENSION_EMPLOYER: SYSTEM_LINE_CODES.CNPS_PENSION_EMPLOYER,
  CNPS_FAMILY: SYSTEM_LINE_CODES.CNPS_FAMILY,
  CNPS_MATERNITY: SYSTEM_LINE_CODES.CNPS_MATERNITY,
  CNPS_WORK_ACCIDENT: SYSTEM_LINE_CODES.CNPS_WORK_ACCIDENT,
  CMU_EMPLOYER: SYSTEM_LINE_CODES.CMU_EMPLOYER,
  APPRENTICESHIP_TAX: SYSTEM_LINE_CODES.APPRENTICESHIP_TAX,
  CONTINUING_TRAINING_TAX: SYSTEM_LINE_CODES.CONTINUING_TRAINING_TAX,
  NATIONAL_CONTRIBUTION: SYSTEM_LINE_CODES.NATIONAL_CONTRIBUTION,
};

export function isAsciiPayslipCode(code: string): boolean {
  return ASCII_CODE.test(code.trim());
}

export function labelKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function firstFreeCode(used: Set<string>, preferred: string): string {
  if (!used.has(preferred)) return preferred;
  const start = Number(preferred);
  const from = Number.isFinite(start) ? start + 1 : 9000;
  for (let n = from; n < from + 200; n += 1) {
    const code = String(n);
    if (!used.has(code)) return code;
  }
  for (let n = 9000; n < 9999; n += 1) {
    const code = String(n);
    if (!used.has(code)) return code;
  }
  return preferred;
}

function findItem(
  items: PlanItemRef[],
  pred: (item: PlanItemRef, label: string) => boolean,
): PlanItemRef | undefined {
  return items.find((item) => pred(item, labelKey(item.label)));
}

function matchSystemItem(
  items: PlanItemRef[],
  key: keyof typeof SYSTEM_LINE_CODES,
): PlanItemRef | undefined {
  switch (key) {
    case "BASE_SALARY":
      return (
        items.find((i) => i.code === "1000" && isBaseSalaryLabel(labelKey(i.label))) ??
        findItem(items, (_i, label) => isBaseSalaryLabel(label))
      );
    case "SENIORITY":
      return findItem(items, (_i, label) => /prime d anciennete/.test(label) || label === "anciennete");
    case "CNPS_PENSION_EMPLOYEE":
      return (
        items.find((i) => i.code === "3030") ??
        findItem(items, (_i, label) => /retraite/.test(label) && /salarial/.test(label))
      );
    case "CNPS_FAMILY":
      return (
        items.find((i) => i.code === "3031") ??
        findItem(items, (_i, label) => /prestation/.test(label) && /familial/.test(label))
      );
    case "CNPS_MATERNITY":
      return items.find((i) => i.code === "3032") ?? findItem(items, (_i, label) => /maternite/.test(label));
    case "CNPS_WORK_ACCIDENT":
      return (
        items.find((i) => i.code === "3033") ??
        findItem(items, (_i, label) => /accident/.test(label) && /travail/.test(label))
      );
    case "CNPS_PENSION_EMPLOYER":
      return (
        items.find((i) => i.code === "3034") ??
        findItem(items, (_i, label) => /retraite/.test(label) && /patronal/.test(label))
      );
    case "APPRENTICESHIP_TAX":
      return findItem(
        items,
        (i, label) => i.code === "TAXE_APPRENTISSAGE" || /apprentissage/.test(label),
      );
    case "CONTINUING_TRAINING_TAX":
      return findItem(
        items,
        (i, label) =>
          i.code === "FDFP" ||
          /\bfpc\b/.test(label) ||
          /\bfdfp\b/.test(label) ||
          /formation professionnelle/.test(label),
      );
    case "NATIONAL_CONTRIBUTION":
      return findItem(
        items,
        (i, label) =>
          i.code === "2022" ||
          /contribution national/.test(label) ||
          label === "cn" ||
          /^cn /.test(label),
      );
    case "CMU_EMPLOYEE":
      return findItem(items, (_i, label) => /\bcmu\b/.test(label) && /salarial/.test(label));
    case "CMU_EMPLOYER":
      return findItem(items, (_i, label) => /\bcmu\b/.test(label) && /patronal/.test(label));
    case "ITS":
      return findItem(
        items,
        (_i, label) => /\bits\b/.test(label) || /impot sur traitements/.test(label),
      );
    case "FAMILY_TAX_REDUCTION":
      return findItem(
        items,
        (_i, label) => /\brcf\b/.test(label) || /charges de famille/.test(label),
      );
    case "IN_KIND_DEDUCTION":
      return findItem(
        items,
        (_i, label) => /avantage/.test(label) && /retenue|deduction/.test(label),
      );
    default:
      return undefined;
  }
}

function stripCnpsPrefix(label: string): string {
  return label.replace(/^cnps\s+/, "").trim();
}

function isBaseSalaryLabel(label: string): boolean {
  return /^(salaire|salaire de base|salaire categoriel)$/.test(label);
}

function labelsCompatible(lineLabel: string, itemLabel: string): boolean {
  const a = labelKey(lineLabel);
  const b = labelKey(itemLabel);
  if (!a || !b) return false;
  if (a === b || stripCnpsPrefix(a) === stripCnpsPrefix(b)) return true;
  if (isBaseSalaryLabel(a) && isBaseSalaryLabel(b)) return true;
  if (/anciennete/.test(a) && /anciennete/.test(b)) return true;
  if (/apprentissage/.test(a) && /apprentissage/.test(b)) return true;
  if ((/\bfpc\b|\bfdfp\b|formation professionnelle/.test(a) && /\bfpc\b|\bfdfp\b|formation professionnelle/.test(b))) {
    return true;
  }
  if (/contribution national/.test(a) && /contribution national/.test(b)) return true;
  if (/\bcmu\b/.test(a) && /\bcmu\b/.test(b) && /salarial/.test(a) === /salarial/.test(b)) return true;
  if ((/\bits\b|impot sur traitements/.test(a) && /\bits\b|impot sur traitements/.test(b))) return true;
  if ((/\brcf\b|charges de famille/.test(a) && /\brcf\b|charges de famille/.test(b))) return true;
  if (/retraite/.test(a) && /retraite/.test(b) && /salarial/.test(a) === /salarial/.test(b)) return true;
  if (/prestation/.test(a) && /prestation/.test(b)) return true;
  if (/maternite/.test(a) && /maternite/.test(b)) return true;
  if (/accident/.test(a) && /accident/.test(b)) return true;
  return false;
}

/** ASCII codes for engine-owned bulletin lines, using the company plan when it exists. */
export function resolvePayslipSystemCodes(items: PlanItemRef[]): Record<keyof typeof SYSTEM_LINE_CODES, string> {
  const used = new Set(items.map((i) => i.code));
  const resolved = { ...SYSTEM_DEFAULTS };
  (Object.keys(SYSTEM_DEFAULTS) as Array<keyof typeof SYSTEM_LINE_CODES>).forEach((key) => {
    const match = matchSystemItem(items, key);
    if (match && isAsciiPayslipCode(match.code)) {
      resolved[key] = match.code;
      used.add(match.code);
      return;
    }
    resolved[key] = firstFreeCode(used, SYSTEM_DEFAULTS[key]);
    used.add(resolved[key]);
  });
  return resolved;
}

function systemKeyForLine(code: string, label: string): keyof typeof SYSTEM_LINE_CODES | null {
  const upper = code.trim().toUpperCase();
  if (LEGACY_TO_SYSTEM[upper]) return LEGACY_TO_SYSTEM[upper];
  const fromDefault = (Object.entries(SYSTEM_DEFAULTS) as Array<[keyof typeof SYSTEM_LINE_CODES, string]>).find(
    ([, value]) => value === upper,
  );
  if (fromDefault) return fromDefault[0];
  const key = labelKey(label);
  if (/salaire de base/.test(key) || /salaire categoriel/.test(key)) return "BASE_SALARY";
  if (/prime d anciennete/.test(key)) return "SENIORITY";
  if (/retraite/.test(key) && /salarial/.test(key)) return "CNPS_PENSION_EMPLOYEE";
  if (/retraite/.test(key) && /patronal/.test(key)) return "CNPS_PENSION_EMPLOYER";
  if (/prestation/.test(key) && /familial/.test(key)) return "CNPS_FAMILY";
  if (/maternite/.test(key)) return "CNPS_MATERNITY";
  if (/accident/.test(key) && /travail/.test(key)) return "CNPS_WORK_ACCIDENT";
  if (/\bcmu\b/.test(key) && /salarial/.test(key)) return "CMU_EMPLOYEE";
  if (/\bcmu\b/.test(key) && /patronal/.test(key)) return "CMU_EMPLOYER";
  if (/\bits\b/.test(key) || /impot sur traitements/.test(key)) return "ITS";
  if (/\brcf\b/.test(key) || /charges de famille/.test(key)) return "FAMILY_TAX_REDUCTION";
  if (/apprentissage/.test(key)) return "APPRENTICESHIP_TAX";
  if (/\bfpc\b|\bfdfp\b|formation professionnelle/.test(key)) return "CONTINUING_TRAINING_TAX";
  if (/contribution national/.test(key) || key === "cn" || /^cn /.test(key)) return "NATIONAL_CONTRIBUTION";
  if (/avantage/.test(key) && /retenue|deduction/.test(key)) return "IN_KIND_DEDUCTION";
  return null;
}

/**
 * Pick the ASCII N° for an existing bulletin line so it matches the company plan de paie.
 */
export function resolvePayslipLineCode(
  line: { code: string; label: string },
  items: PlanItemRef[],
  usedOnPayslip: Set<string>,
): string {
  const current = line.code.trim();
  const planByCode = new Map(items.map((i) => [i.code, i]));
  const systemCodes = resolvePayslipSystemCodes(items);
  const systemKey = systemKeyForLine(current, line.label);

  if (isAsciiPayslipCode(current)) {
    const planItem = planByCode.get(current);
    if (planItem && labelsCompatible(line.label, planItem.label)) return current;
    if (!planItem && !systemKey) return current;
  }

  const byLabel = items.find((item) => labelsCompatible(line.label, item.label) && isAsciiPayslipCode(item.code));
  if (byLabel && (!usedOnPayslip.has(byLabel.code) || byLabel.code === current)) {
    return byLabel.code;
  }

  if (systemKey) {
    const next = systemCodes[systemKey];
    if (!usedOnPayslip.has(next) || next === current) return next;
  }

  if (isAsciiPayslipCode(current)) return current;
  return firstFreeCode(new Set([...usedOnPayslip, ...items.map((i) => i.code)]), "9000");
}
