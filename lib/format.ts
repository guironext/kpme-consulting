/** Display helpers (fr-FR / FCFA). Never used for calculation. */

const nf = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 4 });

type Numeric = number | string | { toString(): string } | null | undefined;

function toNumber(value: Numeric): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value.toString());
  return Number.isFinite(n) ? n : null;
}

/** 1 234 567 (narrow no-break spaces replaced by plain spaces for PDF/Excel safety). */
export function formatFcfa(value: Numeric, withUnit = false): string {
  const n = toNumber(value);
  if (n === null) return "—";
  const s = nf.format(n).replace(/[\u202f\u00a0]/g, " ");
  return withUnit ? `${s} FCFA` : s;
}

export function formatNumber(value: Numeric): string {
  const n = toNumber(value);
  return n === null ? "—" : nf2.format(n).replace(/[\u202f\u00a0]/g, " ");
}

export function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", dateStyle: "short" }).format(d);
}

export function formatDateTime(value: Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Africa/Abidjan",
  }).format(value);
}

const MONTHS = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
];

export function monthName(month: number): string {
  return MONTHS[month - 1] ?? String(month);
}

export function periodLabel(year: number, month: number): string {
  return `${monthName(month)} ${year}`;
}

/** Date-only value (`@db.Date`) → ISO `YYYY-MM-DD`. */
export function toIsoDate(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

/** `YYYY-MM-DD` form value → Date at UTC midnight (what `@db.Date` expects). */
export function fromIsoDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}
