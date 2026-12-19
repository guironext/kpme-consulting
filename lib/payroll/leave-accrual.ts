/** Paid-leave counters for Côte d'Ivoire payslips (Code du travail, art. 25.1, 25.2 and 25.4). */

const DEFAULT_ACCRUAL_PER_MONTH = 2.2;

export type LeaveCounter = {
  taken: string;
  accrued: string;
  remaining: string;
  periods: Array<{ start: string; end: string }>;
};

export type LeaveRequestSlice = {
  startDate: string;
  endDate: string;
  days: number;
  status: string;
};

function utcDate(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function maxIso(a: string, b: string): string {
  return a > b ? a : b;
}

function minIso(a: string, b: string): string {
  return a < b ? a : b;
}

function addYears(iso: string, years: number): string {
  const date = utcDate(iso);
  const month = date.getUTCMonth();
  date.setUTCFullYear(date.getUTCFullYear() + years);
  // 29 Feb rolls to 1 Mar in non-leap years; keep the anniversary inside the month.
  if (date.getUTCMonth() !== month) date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
}

/** Whole years of seniority on the payslip date. */
export function seniorityYears(fromIso: string, toIso: string): number {
  const from = utcDate(fromIso);
  const to = utcDate(toIso);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to < from) return 0;
  let years = to.getUTCFullYear() - from.getUTCFullYear();
  const anniversaryMonth = from.getUTCMonth();
  const anniversaryDay = from.getUTCDate();
  const anniversary = Date.UTC(to.getUTCFullYear(), anniversaryMonth, anniversaryDay);
  if (to.getTime() < anniversary) years -= 1;
  return Math.max(0, years);
}

/** Extra working days after 5, 10, 15, 20, 25 and 30 years (art. 25.2). */
export function seniorityLeaveDays(years: number): number {
  if (years >= 30) return 8;
  if (years >= 25) return 7;
  if (years >= 20) return 5;
  if (years >= 15) return 3;
  if (years >= 10) return 2;
  if (years >= 5) return 1;
  return 0;
}

/**
 * Extra annual days for children in the employee's care (art. 25.2).
 * Under 21: 2 days per child. Older than 18: 2 days from the 4th child.
 */
export function childLeaveDays(ageYears: number | null, children: number): number {
  if (ageYears == null || children <= 0) return 0;
  if (ageYears < 21) return children * 2;
  if (ageYears > 18) return Math.max(0, children - 3) * 2;
  return 0;
}

/** Months of effective service from hire through the bulletin date, prorated by calendar days. */
export function serviceMonths(opts: {
  hireDate: string;
  exitDate?: string | null;
  periodEnd: string;
}): number {
  const start = opts.hireDate.slice(0, 10);
  const end = minIso(opts.exitDate?.slice(0, 10) ?? opts.periodEnd, opts.periodEnd);
  if (!start || end < start) return 0;

  let months = 0;
  let cursor = utcDate(start);
  const last = utcDate(end);
  while (cursor <= last) {
    const year = cursor.getUTCFullYear();
    const month = cursor.getUTCMonth() + 1;
    const monthStart = `${year}-${String(month).padStart(2, "0")}-01`;
    const dim = daysInMonth(year, month);
    const monthEnd = `${year}-${String(month).padStart(2, "0")}-${String(dim).padStart(2, "0")}`;
    const from = maxIso(start, monthStart);
    const to = minIso(end, monthEnd);
    const days = Math.round((utcDate(to).getTime() - utcDate(from).getTime()) / 86_400_000) + 1;
    months += days / dim;
    cursor = utcDate(monthEnd);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return months;
}

/**
 * Annual seniority and child supplements, once for each completed year of service.
 * Art. 25.4 opens the right to take leave after one year; the supplements follow that annual duration.
 */
export function annualLeaveSupplements(opts: {
  hireDate: string;
  seniorityDate?: string | null;
  birthDate?: string | null;
  childrenCount: number;
  periodEnd: string;
}): number {
  const hire = opts.hireDate.slice(0, 10);
  const seniorityFrom = (opts.seniorityDate || opts.hireDate).slice(0, 10);
  const completedYears = seniorityYears(hire, opts.periodEnd);
  let extra = 0;
  for (let year = 1; year <= completedYears; year += 1) {
    const anniversary = addYears(hire, year);
    if (anniversary > opts.periodEnd) break;
    const seniority = seniorityYears(seniorityFrom, anniversary);
    const age = opts.birthDate ? seniorityYears(opts.birthDate, anniversary) : null;
    extra += seniorityLeaveDays(seniority) + childLeaveDays(age, opts.childrenCount);
  }
  return extra;
}

export function accruedPaidLeaveDays(opts: {
  hireDate: string;
  seniorityDate?: string | null;
  exitDate?: string | null;
  birthDate?: string | null;
  childrenCount: number;
  accrualPerMonth?: number | null;
  periodEnd: string;
}): number {
  const months = serviceMonths(opts);
  if (months <= 0) return 0;
  const rate =
    opts.accrualPerMonth && opts.accrualPerMonth > 0 ? opts.accrualPerMonth : DEFAULT_ACCRUAL_PER_MONTH;
  return round2(months * rate + annualLeaveSupplements(opts));
}

export function leaveDaysTaken(
  requests: LeaveRequestSlice[],
  hireDate: string,
  periodEnd: string,
): number {
  const startBound = hireDate.slice(0, 10);
  let taken = 0;
  for (const request of requests) {
    if (request.status !== "APPROVED") continue;
    const start = request.startDate.slice(0, 10);
    const stop = request.endDate.slice(0, 10);
    if (stop < startBound || start > periodEnd) continue;
    const overlapStart = maxIso(start, startBound);
    const overlapEnd = minIso(stop, periodEnd);
    const fullDays = Math.round((utcDate(stop).getTime() - utcDate(start).getTime()) / 86_400_000) + 1;
    const overlapDays =
      Math.round((utcDate(overlapEnd).getTime() - utcDate(overlapStart).getTime()) / 86_400_000) + 1;
    if (fullDays <= 0 || overlapDays <= 0) continue;
    taken += request.days * (overlapDays / fullDays);
  }
  return round2(taken);
}

export function buildLeaveCounter(opts: {
  hireDate: string;
  seniorityDate?: string | null;
  exitDate?: string | null;
  birthDate?: string | null;
  childrenCount: number;
  accrualPerMonth?: number | null;
  periodEnd: string;
  storedAccrued?: number | null;
  storedTaken?: number | null;
  requests: LeaveRequestSlice[];
}): LeaveCounter {
  const calculated = accruedPaidLeaveDays(opts);
  const accrued = round2(Math.max(calculated, opts.storedAccrued ?? 0));
  const requested = leaveDaysTaken(opts.requests, opts.hireDate, opts.periodEnd);
  // Opening "jours déjà pris" is stored on the balance; approved requests are added on top.
  const taken = round2((opts.storedTaken ?? 0) + requested);
  const periods = opts.requests
    .filter((request) => request.status === "APPROVED")
    .filter((request) => {
      const start = request.startDate.slice(0, 10);
      const end = request.endDate.slice(0, 10);
      return end >= opts.hireDate.slice(0, 10) && start <= opts.periodEnd;
    })
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .slice(0, 3)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map((request) => ({ start: request.startDate.slice(0, 10), end: request.endDate.slice(0, 10) }));

  return {
    taken: taken.toFixed(2),
    accrued: accrued.toFixed(2),
    remaining: Math.max(0, round2(accrued - taken)).toFixed(2),
    periods,
  };
}

export function formatLeaveDay(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split("-");
  return `${day}/${month}/${year.slice(2)}`;
}
