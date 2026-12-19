import "server-only";
import {
  DEFAULT_PAYROLL_ITEMS,
  NON_SOUMISE_PAYROLL_ITEMS,
  STATUTORY_PAYROLL_ITEMS,
  SYSTEM_PAYSLIP_PAYROLL_ITEMS,
  resolvePayslipLineCode,
} from "@nova/payroll-engine";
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
  CNPS_RETRAITE_S: "3030",
  CNPS_PF: "3031",
  CNPS_MAT: "3032",
  CNPS_AT: "3033",
  CNPS_RETRAITE_P: "3034",
};

const STATUTORY_LETTER_CODES = new Set([
  "CNPS_RETRAITE_S",
  "CNPS_PF",
  "CNPS_MAT",
  "CNPS_AT",
  "CNPS_RETRAITE_P",
  "TAXE_APPRENTISSAGE",
  "FDFP",
]);

function labelKey(label: string): string {
  return label
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isCnpsItem(item: { code: string; label: string }, code: string): boolean {
  if (item.code === code) return true;
  const label = labelKey(item.label);
  if (code === "3030") return /retraite/.test(label) && /salarial/.test(label);
  if (code === "3031") return /prestation/.test(label) && /familial/.test(label);
  if (code === "3032") return /maternite/.test(label);
  if (code === "3033") return /accident/.test(label);
  if (code === "3034") return /retraite/.test(label) && /patronal/.test(label);
  return false;
}

function isApprenticeshipItem(item: { code: string; label: string }): boolean {
  return item.code === "TAXE_APPRENTISSAGE" || item.code === "2040" || /apprentissage/.test(labelKey(item.label));
}

function isFpcItem(item: { code: string; label: string }): boolean {
  const label = labelKey(item.label);
  return (
    item.code === "FDFP" ||
    item.code === "2021" ||
    /\bfpc\b/.test(label) ||
    /\bfdfp\b/.test(label) ||
    /formation professionnelle/.test(label)
  );
}

function isCnItem(item: { code: string; label: string }): boolean {
  const label = labelKey(item.label);
  return (
    item.code === "2022" ||
    /contribution national/.test(label) ||
    label === "cn" ||
    /^cn /.test(label)
  );
}

function firstFreeCode(items: Array<{ code: string }>, preferred: string, fallback: string): string {
  if (!items.some((i) => i.code === preferred)) return preferred;
  if (!items.some((i) => i.code === fallback)) return fallback;
  const used = new Set(items.map((i) => i.code));
  for (let n = Number(fallback) + 1; n < Number(fallback) + 50; n += 1) {
    const code = String(n);
    if (!used.has(code)) return code;
  }
  return fallback;
}

function isTransportAllowance(item: { code: string; label: string; kind?: string }): boolean {
  const label = labelKey(item.label);
  if (!/indemnite de transport/.test(label) && label !== "transport") return false;
  return item.code === "5010" || item.code.startsWith("50");
}

function isAcompteItem(item: { label: string }): boolean {
  return /\bacompte\b/.test(labelKey(item.label));
}

function isAssuranceItem(item: { label: string }): boolean {
  const label = labelKey(item.label);
  return label === "assurance" || /^assurance\b/.test(label);
}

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

async function rewriteItemFormulas(
  organizationId: string,
  renames: ReadonlyMap<string, string>,
): Promise<void> {
  if (renames.size === 0) return;
  const items = await db.payrollItem.findMany({
    where: { organizationId, defaultFormula: { not: null } },
    select: { id: true, defaultFormula: true },
  });
  for (const item of items) {
    let formula = item.defaultFormula ?? "";
    for (const [from, to] of renames) {
      formula = rewriteFormulaCode(formula, from, to);
    }
    if (formula !== item.defaultFormula) {
      await db.payrollItem.update({ where: { id: item.id }, data: { defaultFormula: formula } });
    }
  }
}

function freeAsciiCode(used: Iterable<{ code: string }>, preferred: string): string {
  const items = [...used];
  const preferredNumber = Number(preferred);
  const fallback = Number.isFinite(preferredNumber) ? String(preferredNumber + 100) : "9000";
  return firstFreeCode(items, preferred, fallback);
}

function firstFreePayslipCode(used: Set<string>): string {
  for (let n = 9000; n <= 9999; n += 1) {
    const code = String(n);
    if (!used.has(code)) return code;
  }
  return String(Date.now()).slice(-10);
}

async function withClosedPayslipWrites<T>(needed: boolean, fn: () => Promise<T>): Promise<T> {
  if (!needed) return fn();
  await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" DISABLE TRIGGER "PayslipLine_closed_lock"`);
  try {
    return await fn();
  } finally {
    await db.$executeRawUnsafe(`ALTER TABLE "PayslipLine" ENABLE TRIGGER "PayslipLine_closed_lock"`);
  }
}

/** Rewrite bulletin N° codes so they match the company plan de paie ASCII codes. */
async function remapPayslipLegacyCodes(organizationId: string): Promise<void> {
  const items = await db.payrollItem.findMany({
    where: { organizationId },
    select: { code: true, label: true },
  });
  const payslips = await db.payslip.findMany({
    where: { organizationId },
    select: {
      id: true,
      period: { select: { status: true } },
      lines: { select: { id: true, code: true, label: true, formula: true } },
    },
  });
  if (payslips.length === 0) return;

  const planned = payslips.map((payslip) => {
    const used = new Set<string>();
    const nextCodes = new Map<string, string>();
    const ordered = [...payslip.lines].sort(
      (a, b) => Number(/^\d{1,10}$/.test(b.code)) - Number(/^\d{1,10}$/.test(a.code)),
    );
    for (const line of ordered) {
      let next = resolvePayslipLineCode(line, items, used);
      if (used.has(next) && next !== line.code) {
        next = firstFreePayslipCode(used);
      }
      used.add(next);
      nextCodes.set(line.id, next);
    }
    return { payslip, nextCodes };
  });

  const writes = planned.flatMap(({ payslip, nextCodes }) =>
    payslip.lines.flatMap((line) => {
      const next = nextCodes.get(line.id) ?? line.code;
      let formula = line.formula;
      if (formula) {
        for (const sibling of payslip.lines) {
          const to = nextCodes.get(sibling.id);
          if (!to || to === sibling.code) continue;
          formula = rewriteFormulaCode(formula, sibling.code, to);
        }
      }
      if (next === line.code && formula === line.formula) return [];
      return [{ id: line.id, code: next, formula, closed: payslip.period.status === "CLOSED" }];
    }),
  );
  if (writes.length === 0) return;

  await withClosedPayslipWrites(
    writes.some((w) => w.closed),
    async () => {
      for (const write of writes) {
        await db.payslipLine.update({
          where: { id: write.id },
          data: { code: write.code, formula: write.formula },
        });
      }
    },
  );
}

/**
 * Ensures the company plan de paie uses ASCII numeric codes (1000, 1020, …).
 * Renames legacy letter codes, merges clashes, rewrites bulletin lines, and
 * inserts any missing default rubriques.
 */
async function loadPayrollItemRefs(organizationId: string) {
  return db.payrollItem.findMany({
    where: { organizationId },
    select: { id: true, code: true, label: true, kind: true, taxable: true, cnpsSubject: true },
  });
}

async function ensureNonSoumisePayrollItems(organizationId: string): Promise<void> {
  let items = await loadPayrollItemRefs(organizationId);

  const transportRows = items.filter((i) => i.kind === "GAIN" && isTransportAllowance(i));
  for (const row of transportRows) {
    if (row.taxable || row.cnpsSubject) {
      await db.payrollItem.update({
        where: { id: row.id },
        data: { taxable: false, cnpsSubject: false },
      });
    }
  }

  items = await loadPayrollItemRefs(organizationId);
  const missing = NON_SOUMISE_PAYROLL_ITEMS.filter((def) => {
    if (def.code === "5030") return !items.some((i) => i.kind === "GAIN" && isTransportAllowance(i));
    if (def.code === "5040") return !items.some((i) => isAcompteItem(i));
    if (def.code === "5060") return !items.some((i) => isAssuranceItem(i));
    return !items.some((i) => i.code === def.code);
  }).map((def) => {
    if (def.code === "5030") return { ...def, code: firstFreeCode(items, "5030", "5130") };
    if (def.code === "5040") return { ...def, code: firstFreeCode(items, "5040", "5140") };
    if (def.code === "5060") return { ...def, code: firstFreeCode(items, "5060", "5160") };
    return def;
  });

  if (missing.length === 0) return;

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
      sortOrder: i.sortOrder ?? 50,
    })),
  });
}

async function ensureStatutoryPayrollItems(organizationId: string): Promise<void> {
  let items = await loadPayrollItemRefs(organizationId);

  const apprenticeshipLetter = items.find((i) => i.code.toUpperCase() === "TAXE_APPRENTISSAGE");
  if (apprenticeshipLetter) {
    const existingTax = items.find((i) => i.id !== apprenticeshipLetter.id && isApprenticeshipItem(i));
    if (existingTax) {
      await mergePayrollItemInto(apprenticeshipLetter.id, existingTax.id);
    } else {
      const targetCode = items.some((i) => i.code === "2020" && isApprenticeshipItem(i))
        ? "2020"
        : items.some((i) => i.code === "2020")
          ? "2040"
          : "2020";
      if (!items.some((i) => i.code === targetCode)) {
        await db.payrollItem.update({
          where: { id: apprenticeshipLetter.id },
          data: { code: targetCode },
        });
      }
    }
    items = await loadPayrollItemRefs(organizationId);
  }

  const fdfpLetter = items.find((i) => i.code.toUpperCase() === "FDFP");
  if (fdfpLetter) {
    const existingFpc = items.find((i) => i.id !== fdfpLetter.id && isFpcItem(i));
    if (existingFpc) {
      await mergePayrollItemInto(fdfpLetter.id, existingFpc.id);
    } else {
      const targetCode = firstFreeCode(items, "2021", "2041");
      if (!items.some((i) => i.code === targetCode)) {
        await db.payrollItem.update({
          where: { id: fdfpLetter.id },
          data: { code: targetCode },
        });
      }
    }
    items = await loadPayrollItemRefs(organizationId);
  }

  const missing = STATUTORY_PAYROLL_ITEMS.filter((def) => {
    if (def.code === "2040") return !items.some((i) => isApprenticeshipItem(i));
    if (def.code === "2021") return !items.some((i) => isFpcItem(i));
    if (def.code === "2022") return !items.some((i) => isCnItem(i));
    return !items.some((i) => isCnpsItem(i, def.code));
  }).map((def) => {
    if (def.code === "2040") {
      const taxCode = items.some((i) => i.code === "2020") ? "2040" : "2020";
      return { ...def, code: taxCode };
    }
    if (def.code === "2021") return { ...def, code: firstFreeCode(items, "2021", "2041") };
    if (def.code === "2022") return { ...def, code: firstFreeCode(items, "2022", "2042") };
    return def;
  });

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
        inKind: i.inKind ?? false,
        sortOrder: i.sortOrder ?? 50,
      })),
    });
  }

  await ensureNonSoumisePayrollItems(organizationId);
  await ensureSystemPayslipPayrollItems(organizationId);
}

/** CMU, ITS, RCF and in-kind deduction rubriques belong on every company plan. */
async function ensureSystemPayslipPayrollItems(organizationId: string): Promise<void> {
  const items = await db.payrollItem.findMany({
    where: { organizationId },
    select: { code: true, label: true },
  });
  const labels = items.map((item) => item.label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase());
  const missing = SYSTEM_PAYSLIP_PAYROLL_ITEMS.filter((def) => {
    if (items.some((item) => item.code === def.code)) return false;
    const key = def.label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    return !labels.some((label) => label === key || label.includes(key));
  }).map((def) => ({
    ...def,
    code: firstFreeCode(items, def.code, String(Number(def.code) + 100)),
  }));
  const reserved = [...items];
  const rows = missing.map((def) => {
    const code = reserved.some((item) => item.code === def.code)
      ? firstFreeCode(reserved, def.code, String(Number(def.code) + 100))
      : def.code;
    reserved.push({ code, label: def.label });
    return { ...def, code };
  });
  if (rows.length === 0) return;
  await db.payrollItem.createMany({
    skipDuplicates: true,
    data: rows.map((item) => ({
      organizationId,
      code: item.code,
      label: item.label,
      description: item.description,
      kind: item.kind,
      calc: item.calc,
      taxable: item.taxable,
      cnpsSubject: item.cnpsSubject,
      sortOrder: item.sortOrder ?? 50,
    })),
  });
}

export async function ensureAsciiPayrollItemCodes(organizationId: string): Promise<void> {
  if (ensuredOrganizations.has(organizationId)) {
    await ensureStatutoryPayrollItems(organizationId);
    await remapPayslipLegacyCodes(organizationId);
    return;
  }

  const items = await db.payrollItem.findMany({
    where: { organizationId },
    select: { id: true, code: true, label: true },
  });
  const byCode = new Map(items.map((i) => [i.code.toUpperCase(), i]));
  const renames = new Map<string, string>();

  const renameItem = async (item: { id: string; code: string; label: string }, next: string) => {
    await db.payrollItem.update({ where: { id: item.id }, data: { code: next } });
    byCode.delete(item.code.toUpperCase());
    byCode.set(next, { ...item, code: next });
    renames.set(item.code, next);
    await syncPayrollItemToOpenPayslips({
      organizationId,
      fromCode: item.code,
      toCode: next,
      label: item.label,
      includeClosed: true,
    });
  };

  for (const item of items) {
    const preferred = LEGACY_PAYROLL_ITEM_CODES[item.code.toUpperCase()];
    if (!preferred || preferred === item.code) continue;

    const clash = byCode.get(preferred);
    if (clash && clash.id !== item.id) {
      const sameRubrique =
        clash.label.trim().toLowerCase() === item.label.trim().toLowerCase() ||
        item.code.toUpperCase() === "SALAIRE_BASE" ||
        item.code.toUpperCase() === "SALAIRE_CATEGORIEL" ||
        item.code.toUpperCase() === "PRIME_ANCIENNETE" ||
        STATUTORY_LETTER_CODES.has(item.code.toUpperCase());
      // Keep the custom numeric code when it already belongs to another rubrique
      // (Sage plans often reuse 1010 / 1020 / 1031 / 2020). The letter code still
      // becomes a free ASCII number so every company plan stays numeric.
      if (!sameRubrique) {
        await renameItem(item, freeAsciiCode(byCode.values(), preferred));
        continue;
      }
      await mergePayrollItemInto(item.id, clash.id);
      byCode.delete(item.code.toUpperCase());
      renames.set(item.code, preferred);
      await syncPayrollItemToOpenPayslips({
        organizationId,
        fromCode: item.code,
        toCode: preferred,
        label: clash.label,
        includeClosed: true,
      });
      continue;
    }

    await renameItem(item, preferred);
  }

  for (const item of [...byCode.values()]) {
    if (isAsciiNumericCode(item.code)) continue;
    await renameItem(item, freeAsciiCode(byCode.values(), "9000"));
  }

  await remapPayslipLegacyCodes(organizationId);
  await rewriteItemFormulas(organizationId, renames);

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

  await ensureStatutoryPayrollItems(organizationId);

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
