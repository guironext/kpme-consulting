import {
  DEFAULT_MONTHLY_HOURS,
  HOURLY_BASE_FORMULA,
  hourlyBaseParts,
} from "@nova/payroll-engine";
import { isBaseSalaryPayslipLine, isHourlyBaseSalaryLine } from "@/lib/labels";

type EmployerLine = {
  code: string;
  label: string;
  section: string;
  base: string | null;
  rate: string | null;
  amount: string;
  formula: string | null;
  note: string | null;
  sortOrder: number;
};

function monthlyHoursOf(value: string | null | undefined): string {
  const raw = value?.trim();
  if (!raw) return DEFAULT_MONTHLY_HOURS;
  const hours = Number(raw);
  if (!Number.isFinite(hours) || hours <= 0) return DEFAULT_MONTHLY_HOURS;
  return raw;
}

/** Old Employer lines stored hours in Base and the hourly rate in Taux. */
export function employerSalaryColumnsSwapped(line: {
  base: string | null;
  rate: string | null;
  note: string | null;
}): boolean {
  const base = Number(String(line.base ?? "").replace(",", "."));
  const rate = Number(String(line.rate ?? "").replace(",", "."));
  if (!Number.isFinite(base) || !Number.isFinite(rate) || base <= 0 || rate <= 0) return false;
  const noteHours = line.note?.match(/^\s*([\d.,]+)\s*h\s*×/i)?.[1];
  if (!noteHours) return false;
  const hours = Number(noteHours.replace(",", "."));
  return Number.isFinite(hours) && Math.abs(base - hours) < 0.001 && rate > base;
}

/**
 * Bulletin Employer pays the company salary rubrique.
 * Base = hourly rate, Taux = hours worked, amount = Base × Taux.
 */
export function employerBulletinLines<T extends EmployerLine>(
  lines: T[],
  monthlyHours: string | null | undefined,
  salaryItem: { code: string; label: string },
): T[] {
  const hourly = lines.find((line) => line.section === "EARNING" && isHourlyBaseSalaryLine(line));
  const salary = lines.find((line) => line.section === "EARNING" && isBaseSalaryPayslipLine(line));
  const rest = lines.filter(
    (line) =>
      !(line.section === "EARNING" && (isHourlyBaseSalaryLine(line) || isBaseSalaryPayslipLine(line))),
  );
  const source = salary ?? hourly;
  if (!source) return rest;

  const engineHours = hourly?.base?.trim() || salary?.rate?.trim() || monthlyHours;
  const hours = monthlyHoursOf(engineHours);
  const paidAmount = hourly?.amount ?? salary?.amount ?? source.amount;
  const parts = hourlyBaseParts(paidAmount, hours);
  const hourlyRate = salary?.base?.trim() || hourly?.rate?.trim() || parts.rate.toString();
  const amount = hourly?.amount?.trim() || salary?.amount?.trim() || parts.amount.toString();
  const paid = {
    ...source,
    code: salaryItem.code,
    label: salaryItem.label,
    base: hourlyRate,
    rate: hours,
    amount,
    formula: HOURLY_BASE_FORMULA,
    note: `${hours} h × ${Number(hourlyRate).toFixed(2)}`,
    sortOrder: salary?.sortOrder ?? hourly?.sortOrder ?? 1,
  };
  return [paid, ...rest];
}
