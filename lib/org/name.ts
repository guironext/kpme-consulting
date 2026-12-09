/**
 * Normalized company name used to recognize a company a newcomer declares:
 * trimmed, single spaces, lower-case. Keep in sync with the SQL backfill of
 * `Organization.nameKey` (migration 20261208130000).
 */
export function companyKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Display form: trimmed, single spaces, original case. */
export function cleanCompanyName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}
