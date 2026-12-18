import "server-only";
import { DEFAULT_PAYROLL_ITEMS } from "@nova/payroll-engine";
import { db } from "@/lib/db";
import {
  rewriteFormulaCode,
  syncPayrollItemToOpenPayslips,
} from "@/lib/payroll/sync-item-to-payslips";

/** Old letter codes → ASCII numeric codes used on the plan de paie. */
export const LEGACY_PAYROLL_ITEM_CODES: Record<string, string> = {
  SALAIRE_BASE: "1000",
  SALAIRE_CATEGORIEL: "1000",
  PRIME_ANCIENNETE: "1020",
  ABS_NON_PAYEE: "1010",
  HS_15: "1019",
  HS_50: "1031",
  HS_75: "1032",
  HS_100: "1033",
  PRIME_TRANSPORT: "5010",
  PRIME_LOGEMENT: "1101",
  PRIME_RESPONSABILITE: "1102",
  PRIME_RENDEMENT: "1103",
  PRIME_EXCEPTIONNELLE: "1104",
  COMMISSION: "1105",
  AVANTAGE_NATURE: "1106",
  REMB_FRAIS: "1107",
  AVANCE: "2010",
  PRET: "2020",
  SAISIE: "2030",
};

const ASCII_CODE = /^\d{1,10}$/;

/** Process cache: first successful pass per company in this runtime. */
const ensuredOrganizations = new Set<string>();

function isAsciiNumericCode(code: string): boolean {
  return ASCII_CODE.test(code.trim());
}

async function mergePayrollItemInto(fromId: string, toId: string): Promise<void> {
  if (fromId === toId) return;

  await db.recurringElement.updateMany({
    where: { itemId: fromId },
    data: { itemId: toId },
  });

  const variables = await db.payrollVariable.findMany({
    where: { itemId: fromId },
    select: { id: true, periodId: true, employeeId: true },
  });
  for (const variable of variables) {
    const clash = await db.payrollVariable.findUnique({
      where: {
        periodId_employeeId_itemId: {
          periodId: variable.periodId,
          employeeId: variable.employeeId,
          itemId: toId,
        },
      },
      select: { id: true },
    });
    if (clash) {
      await db.payrollVariable.delete({ where: { id: variable.id } });
    } else {
      await db.payrollVariable.update({
        where: { id: variable.id },
        data: { itemId: toId },
      });
    }
  }

  await db.payrollItem.delete({ where: { id: fromId } });
}

async function rewriteItemFormulas(organizationId: string): Promise<void> {
  const items = await db.payrollItem.findMany({
    where: { organizationId, defaultFormula: { not: null } },
    select: { id: true, defaultFormula: true },
  });
  for (const item of items) {
    let formula = item.defaultFormula ?? "";
    for (const [from, to] of Object.entries(LEGACY_PAYROLL_ITEM_CODES)) {
      formula = rewriteFormulaCode(formula, from, to);
    }
    if (formula !== item.defaultFormula) {
      await db.payrollItem.update({ where: { id: item.id }, data: { defaultFormula: formula } });
    }
  }
}

async function remapPayslipLegacyCodes(organizationId: string): Promise<void> {
  for (const [from, to] of Object.entries(LEGACY_PAYROLL_ITEM_CODES)) {
    await syncPayrollItemToOpenPayslips({
      organizationId,
      fromCode: from,
      toCode: to,
      includeClosed: true,
    });
  }
}

/**
 * Ensures the company plan de paie uses ASCII numeric codes (1000, 1020, …).
 * Renames legacy letter codes, merges clashes, rewrites bulletin lines, and
 * inserts any missing default rubriques.
 */
export async function ensureAsciiPayrollItemCodes(organizationId: string): Promise<void> {
  if (ensuredOrganizations.has(organizationId)) return;

  const items = await db.payrollItem.findMany({
    where: { organizationId },
    select: { id: true, code: true, label: true },
  });
  const byCode = new Map(items.map((i) => [i.code.toUpperCase(), i]));

  for (const item of items) {
    const next = LEGACY_PAYROLL_ITEM_CODES[item.code.toUpperCase()];
    if (!next || next === item.code) continue;

    const clash = byCode.get(next);
    if (clash && clash.id !== item.id) {
      const sameRubrique =
        clash.label.trim().toLowerCase() === item.label.trim().toLowerCase() ||
        item.code.toUpperCase() === "SALAIRE_BASE" ||
        item.code.toUpperCase() === "SALAIRE_CATEGORIEL" ||
        item.code.toUpperCase() === "PRIME_ANCIENNETE";
      // Keep both rows when the numeric code already belongs to another rubrique
      // (custom Sage plans often reuse 1010 / 1020 / 1031 for different lines).
      if (!sameRubrique) continue;
      await mergePayrollItemInto(item.id, clash.id);
      byCode.delete(item.code.toUpperCase());
      await syncPayrollItemToOpenPayslips({
        organizationId,
        fromCode: item.code,
        toCode: next,
        label: clash.label,
        includeClosed: true,
      });
      continue;
    }

    await db.payrollItem.update({ where: { id: item.id }, data: { code: next } });
    byCode.delete(item.code.toUpperCase());
    byCode.set(next, { ...item, code: next });
    await syncPayrollItemToOpenPayslips({
      organizationId,
      fromCode: item.code,
      toCode: next,
      label: item.label,
      includeClosed: true,
    });
  }

  await remapPayslipLegacyCodes(organizationId);
  await rewriteItemFormulas(organizationId);

  const existing = new Set(
    (
      await db.payrollItem.findMany({
        where: { organizationId },
        select: { code: true },
      })
    ).map((i) => i.code),
  );

  const missing = (
    existing.size === 0
      ? DEFAULT_PAYROLL_ITEMS
      : DEFAULT_PAYROLL_ITEMS.filter((i) => i.code === "1000" || i.code === "1020")
  ).filter((i) => !existing.has(i.code));
  if (missing.length > 0) {
    await db.payrollItem.createMany({
      skipDuplicates: true,
      data: missing.map((i) => ({
        organizationId,
        code: i.code,
        label: i.label,
        description: i.description,
        kind: i.kind,
        calc: i.calc,
        taxable: i.taxable,
        cnpsSubject: i.cnpsSubject,
        exemptCeiling: i.exemptCeiling != null ? String(i.exemptCeiling) : null,
        inKind: i.inKind ?? false,
        defaultRate: i.defaultRate != null ? String(i.defaultRate) : null,
        overtimeCoefficient: i.overtimeCoefficient != null ? String(i.overtimeCoefficient) : null,
        sortOrder: i.sortOrder ?? 50,
      })),
    });
  }

  const leftoverLetters = (
    await db.payrollItem.findMany({
      where: { organizationId },
      select: { code: true },
    })
  ).some((i) => !isAsciiNumericCode(i.code));
  if (!leftoverLetters) ensuredOrganizations.add(organizationId);
}

/**
 * Apply the ASCII numeric plan-de-paie codes to every live company in the database.
 */
export async function ensureAsciiPayrollItemCodesForAllOrganizations(): Promise<{
  organizationCount: number;
}> {
  const orgs = await db.organization.findMany({ select: { id: true } });
  const ids = new Set<string>(orgs.map((o) => o.id));
  for (const id of ids) {
    ensuredOrganizations.delete(id);
    await ensureAsciiPayrollItemCodes(id);
  }
  return { organizationCount: ids.size };
}
