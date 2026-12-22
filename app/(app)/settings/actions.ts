"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { runAction, type ActionState } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { ROLES } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { fromIsoDate } from "@/lib/format";
import { readLogoUpload } from "@/lib/org/logo";
import { cleanCompanyName, companyKey } from "@/lib/org/name";
import { formObject, isoDate, optionalText, positiveMoney, requiredText } from "@/lib/validation/common";

function revalidateSettings(subpath?: string) {
  const suffix = subpath ? `/${subpath}` : "";
  revalidatePath(`/settings${suffix}`);
  revalidatePath(`/gestionnaire/parametres${suffix}`);
}

function revalidatePayrollViews() {
  revalidatePath("/payroll");
  revalidatePath("/gestionnaire");
  revalidatePath("/gestionnaire/paie");
}

function uniqueGuard(error: unknown, message: string): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new UserError(message);
  throw error;
}

// ---------------------------------------------------------------------------
// Company
// ---------------------------------------------------------------------------

const companySchema = z.object({
  /** Optional when the gestionnaire modal sends raison sociale / sigle instead. */
  name: optionalText(120),
  legalName: optionalText(200),
  sigle: optionalText(80),
  formeJuridique: optionalText(80),
  activite: optionalText(200),
  effectif: z
    .string()
    .optional()
    .transform((s) => (s === undefined || s === "" ? undefined : s))
    .pipe(z.string().regex(/^\d+$/, "Effectif invalide.").optional()),
  capital: optionalText(80),
  sirenNgi: optionalText(80),
  rccm: optionalText(80),
  cnpsNumber: optionalText(40),
  codeEtablissement: optionalText(40),
  codeActivite: optionalText(40),
  banque: optionalText(120),
  agence: optionalText(120),
  compte: optionalText(80),
  etablissementPrincipal: optionalText(200),
  apeNaf: optionalText(40),
  codeNaf2008: optionalText(40),
  adressePostale: optionalText(300),
  address: optionalText(300),
  city: optionalText(80),
  codePostal: optionalText(20),
  codeInsee: optionalText(20),
  pays: optionalText(80),
  email: z.email("E-mail invalide.").optional(),
  phone: optionalText(40),
  tel2: optionalText(40),
  confidentialite: optionalText(200),
  taxId: optionalText(40),
  taxRegime: optionalText(80),
  workAccidentRate: z
    .string()
    .optional()
    .transform((s) => (s ? s.replace(",", ".") : undefined))
    .pipe(z.string().regex(/^\d+(\.\d+)?$/, "Taux invalide.").optional())
    .refine((s) => s === undefined || (Number(s) >= 0 && Number(s) <= 10), "Entre 0 et 10 %."),
});

/** Only update columns whose inputs were present in the submitted form (avoids wiping other tabs / partial forms). */
function patchText(
  formData: FormData,
  key: string,
  value: string | undefined,
): Record<string, string | null> {
  if (!formData.has(key)) return {};
  return { [key]: value ?? null };
}

export async function updateCompany(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const input = companySchema.parse(formObject(formData));
    const logo = await readLogoUpload(formData);
    const removeLogo = formData.get("removeLogo") === "1";
    const before = await db.organization.findUniqueOrThrow({
      where: { id: session.organizationId },
    });

    const nameTouched = formData.has("name") || formData.has("sigle") || formData.has("legalName");
    const displayName = nameTouched
      ? cleanCompanyName(input.name || input.sigle || input.legalName || before.name)
      : before.name;
    if (!displayName) throw new UserError("Indiquez au moins la raison sociale ou le sigle.");
    const nameKey = companyKey(displayName);
    // The normalized name is how newcomers find this company at onboarding: it must stay in sync and unique.
    if (nameKey !== before.nameKey) {
      const taken = await db.organization.findUnique({ where: { nameKey }, select: { id: true } });
      if (taken && taken.id !== session.organizationId) throw new UserError("Une autre compagnie porte déjà ce nom.");
    }

    const data: Prisma.OrganizationUpdateInput = {
      ...(nameTouched ? { name: displayName, nameKey } : {}),
      ...patchText(formData, "legalName", input.legalName),
      ...patchText(formData, "sigle", input.sigle),
      ...patchText(formData, "formeJuridique", input.formeJuridique),
      ...patchText(formData, "activite", input.activite),
      ...(formData.has("effectif")
        ? { effectif: input.effectif ? Number(input.effectif) : null }
        : {}),
      ...patchText(formData, "capital", input.capital),
      ...patchText(formData, "sirenNgi", input.sirenNgi),
      ...patchText(formData, "rccm", input.rccm),
      ...patchText(formData, "cnpsNumber", input.cnpsNumber),
      ...patchText(formData, "codeEtablissement", input.codeEtablissement),
      ...patchText(formData, "codeActivite", input.codeActivite),
      ...patchText(formData, "banque", input.banque),
      ...patchText(formData, "agence", input.agence),
      ...patchText(formData, "compte", input.compte),
      ...patchText(formData, "etablissementPrincipal", input.etablissementPrincipal),
      ...patchText(formData, "apeNaf", input.apeNaf),
      ...patchText(formData, "codeNaf2008", input.codeNaf2008),
      ...patchText(formData, "adressePostale", input.adressePostale),
      ...patchText(formData, "address", input.address),
      ...patchText(formData, "city", input.city),
      ...patchText(formData, "codePostal", input.codePostal),
      ...patchText(formData, "codeInsee", input.codeInsee),
      ...patchText(formData, "pays", input.pays),
      ...patchText(formData, "email", input.email),
      ...patchText(formData, "phone", input.phone),
      ...patchText(formData, "tel2", input.tel2),
      ...patchText(formData, "confidentialite", input.confidentialite),
      ...patchText(formData, "taxId", input.taxId),
      ...patchText(formData, "taxRegime", input.taxRegime),
      ...(formData.has("workAccidentRate")
        ? {
            workAccidentRate: input.workAccidentRate
              ? String(Number(input.workAccidentRate) / 100)
              : null,
          }
        : {}),
      ...(logo
        ? { logoMimeType: logo.mimeType, logoBytes: new Uint8Array(logo.bytes) }
        : removeLogo
          ? { logoMimeType: null, logoBytes: null }
          : {}),
    };

    try {
      await db.$transaction(async (tx) => {
        await tx.organization.update({
          where: { id: session.organizationId },
          data,
        });
        const { logoBytes: _logoBytes, ...beforeSafe } = before;
        await audit(
          session,
          {
            action: "organization.update",
            entity: "Organization",
            entityId: session.organizationId,
            summary: "Mise à jour de la société.",
            before: { ...beforeSafe, hasLogo: Boolean(before.logoMimeType) },
            after: { ...input, logoUpdated: Boolean(logo), logoRemoved: removeLogo && !logo },
          },
          tx,
        );
      });
    } catch (error) {
      uniqueGuard(error, "Une autre compagnie porte déjà ce nom.");
    }
    return { message: "Société enregistrée." };
  });
  if (result?.ok) {
    revalidateSettings();
    revalidatePath("/gestionnaire");
    revalidatePath("/api/organization/logo");
  }
  return result;
}

// ---------------------------------------------------------------------------
// Structure
// ---------------------------------------------------------------------------

const structureCode = optionalText(30);

const structureSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("establishment"), name: requiredText("Nom"), code: structureCode, address: optionalText(300) }),
  z.object({ kind: z.literal("department"), name: requiredText("Nom"), code: structureCode }),
  z.object({ kind: z.literal("position"), name: requiredText("Intitulé"), code: structureCode }),
  z.object({
    kind: z.literal("category"),
    code: requiredText("Code", 30),
    step: optionalText(10),
    label: optionalText(80),
    minimumSalary: positiveMoney.optional(),
  }),
]);

export async function addStructure(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const input = structureSchema.parse(formObject(formData));
    const organizationId = session.organizationId;
    try {
      await db.$transaction(async (tx) => {
        let id: string;
        let label: string;
        switch (input.kind) {
          case "establishment":
            id = (
              await tx.establishment.create({
                data: {
                  organizationId,
                  name: input.name,
                  code: input.code ?? null,
                  address: input.address ?? null,
                },
              })
            ).id;
            label = `l'établissement ${input.name}`;
            break;
          case "department":
            id = (
              await tx.department.create({
                data: { organizationId, name: input.name, code: input.code ?? null },
              })
            ).id;
            label = `le service ${input.name}`;
            break;
          case "position":
            id = (
              await tx.position.create({
                data: { organizationId, title: input.name, code: input.code ?? null },
              })
            ).id;
            label = `le poste ${input.name}`;
            break;
          case "category":
            id = (
              await tx.salaryCategory.create({
                data: {
                  organizationId,
                  code: input.code,
                  step: input.step ?? "",
                  label: input.label ?? null,
                  minimumSalary: input.minimumSalary ?? null,
                },
              })
            ).id;
            label = `la catégorie ${input.code}${input.step ?? ""}`;
            break;
        }
        await audit(session, { action: `${input.kind}.create`, entity: input.kind, entityId: id, summary: `Ajout de ${label}.`, after: input }, tx);
      });
    } catch (error) {
      uniqueGuard(error, "Cet élément existe déjà (nom ou code).");
    }
    return { message: "Ajouté." };
  });
  if (result?.ok) revalidateSettings("structure");
  return result;
}

export async function deleteStructure(kind: "establishment" | "department" | "position" | "category", id: string): Promise<void> {
  const session = await requirePermission("settings:write");
  const where = { id, organizationId: session.organizationId };
  await db.$transaction(async (tx) => {
    const del = {
      establishment: () => tx.establishment.deleteMany({ where }),
      department: () => tx.department.deleteMany({ where }),
      position: () => tx.position.deleteMany({ where }),
      category: () => tx.salaryCategory.deleteMany({ where }),
    }[kind];
    const { count } = await del();
    if (count > 0) await audit(session, { action: `${kind}.delete`, entity: kind, entityId: id, summary: `Suppression (${kind}).` }, tx);
  });
  revalidateSettings("structure");
}

// ---------------------------------------------------------------------------
// Payroll items (rubriques)
// ---------------------------------------------------------------------------

const itemCalcEnum = z.enum(["AMOUNT", "OVERTIME", "ABSENCE_DAYS", "RATE_OF_BASE"]);

const itemSchema = z.object({
  code: z
    .string({ message: "Code requis." })
    .trim()
    .toUpperCase()
    .regex(/^\d{1,10}$/, "Code ASCII numérique requis (ex. 1000, 1020)."),
  label: requiredText("Libellé"),
  description: optionalText(300),
  /** GAIN | DEDUCTION | NON_SOUMIS (stored as GAIN with taxable/cnps off). */
  kind: z.enum(["GAIN", "DEDUCTION", "NON_SOUMIS"], { message: "Type requis." }),
  calc: itemCalcEnum,
  taxable: z.string().optional(),
  cnpsSubject: z.string().optional(),
  inKind: z.string().optional(),
  exemptCeiling: positiveMoney.optional(),
  defaultRate: z
    .string()
    .optional()
    .transform((s) => (s ? s.replace(",", ".") : undefined))
    .pipe(z.string().regex(/^\d+(\.\d+)?$/, "Taux invalide.").optional()),
  defaultFormula: optionalText(200),
  overtimeCoefficientPercent: z
    .string()
    .optional()
    .transform((s) => (s ? s.replace(",", ".") : undefined))
    .pipe(z.string().regex(/^\d+(\.\d+)?$/, "Majoration invalide.").optional()),
  sortOrder: z.coerce.number().int().min(0).max(999).default(50),
});

function itemData(input: z.infer<typeof itemSchema>) {
  const nonSoumis = input.kind === "NON_SOUMIS";
  const kind = input.kind === "DEDUCTION" ? ("DEDUCTION" as const) : ("GAIN" as const);
  const isGain = kind === "GAIN";
  if (kind === "DEDUCTION" && input.calc !== "AMOUNT") {
    throw new UserError("Une retenue ne peut être calculée que par montant.");
  }
  if (input.calc === "OVERTIME" && !input.overtimeCoefficientPercent) {
    throw new UserError("Indiquez la majoration (en %) des heures supplémentaires.");
  }
  return {
    label: input.label,
    description: input.description ?? null,
    kind,
    calc: input.calc,
    taxable: nonSoumis ? false : isGain && input.taxable === "on",
    cnpsSubject: nonSoumis ? false : isGain && input.cnpsSubject === "on",
    inKind: nonSoumis ? false : isGain && input.inKind === "on",
    exemptCeiling: isGain && !nonSoumis ? (input.exemptCeiling ?? null) : null,
    defaultRate: input.defaultRate ?? null,
    defaultFormula: input.defaultFormula?.trim() ? input.defaultFormula.trim() : null,
    overtimeCoefficient:
      input.calc === "OVERTIME" && input.overtimeCoefficientPercent
        ? String(Number(input.overtimeCoefficientPercent) / 100)
        : null,
    sortOrder: input.sortOrder,
  };
}

export async function createItem(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const input = itemSchema.parse(formObject(formData));
    const data = itemData(input);
    const { assertHourlyBaseSalaryNotRestored } = await import("@/lib/payroll/hourly-base");
    assertHourlyBaseSalaryNotRestored({ code: input.code, label: input.label });
    try {
      await db.$transaction(async (tx) => {
        const created = await tx.payrollItem.create({
          data: { organizationId: session.organizationId, code: input.code, ...data },
        });
        await audit(
          session,
          {
            action: "item.create",
            entity: "PayrollItem",
            entityId: created.id,
            summary: `Nouvelle rubrique ${input.code}.`,
            after: input,
          },
          tx,
        );
      });
    } catch (error) {
      uniqueGuard(error, `Le code ${input.code} existe déjà.`);
    }
    const { syncFormulasAcrossUserCompanies } = await import("@/lib/payroll/formula-catalog");
    await syncFormulasAcrossUserCompanies(session.userId, [
      {
        code: input.code,
        formula: data.defaultFormula,
        label: input.label,
        section: data.kind === "GAIN" ? "EARNING" : "DEDUCTION",
      },
    ]);
    return { message: "Rubrique créée." };
  });
  if (result?.ok) revalidateSettings("payroll-items");
  return result;
}

/** Quick rename of a rubrique code from the plan-de-paie table. */
export async function updateItemCode(
  itemId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const code = z
      .string({ message: "Code requis." })
      .trim()
      .regex(/^\d{1,10}$/, "Code ASCII numérique requis (ex. 1000, 1020).")
      .parse(formObject(formData).code);

    const before = await db.payrollItem.findFirst({
      where: { id: itemId, organizationId: session.organizationId },
    });
    if (!before) throw new UserError("Rubrique introuvable.");
    const { assertHourlyBaseSalaryNotRestored } = await import("@/lib/payroll/hourly-base");
    assertHourlyBaseSalaryNotRestored({ code, label: before.label });
    if (before.code.toUpperCase() === code) return { message: "Code inchangé." };

    const clash = await db.payrollItem.findFirst({
      where: {
        organizationId: session.organizationId,
        code: { equals: code, mode: "insensitive" },
        NOT: { id: itemId },
      },
      select: { id: true },
    });
    if (clash) throw new UserError(`Le code ${code} est déjà utilisé.`);

    await db.$transaction(async (tx) => {
      await tx.payrollItem.update({ where: { id: itemId }, data: { code } });
      await audit(
        session,
        {
          action: "item.rename",
          entity: "PayrollItem",
          entityId: itemId,
          summary: `Code rubrique ${before.code} → ${code}.`,
          before: { code: before.code },
          after: { code },
        },
        tx,
      );
    });

    const { syncPayrollItemToOpenPayslips } = await import("@/lib/payroll/sync-item-to-payslips");
    const synced = await syncPayrollItemToOpenPayslips({
      organizationId: session.organizationId,
      fromCode: before.code,
      toCode: code,
      label: before.label,
    });

    if (before.defaultFormula?.trim()) {
      const { syncFormulasAcrossUserCompanies } = await import("@/lib/payroll/formula-catalog");
      await syncFormulasAcrossUserCompanies(session.userId, [
        {
          code,
          formula: before.defaultFormula,
          label: before.label,
          section: before.kind === "GAIN" ? "EARNING" : "DEDUCTION",
        },
      ]);
    }

    return {
      message:
        synced.lineCount > 0
          ? `Code mis à jour : ${before.code} → ${code} (${synced.lineCount} ligne(s) de bulletin).`
          : `Code mis à jour : ${before.code} → ${code}.`,
    };
  });
  if (result?.ok) {
    revalidateSettings("payroll-items");
    revalidatePayrollViews();
  }
  return result;
}

/** Quick update of a rubrique label from the plan-de-paie table. */
export async function updateItemLabel(
  itemId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const label = requiredText("Libellé", 120).parse(formObject(formData).label);

    const before = await db.payrollItem.findFirst({
      where: { id: itemId, organizationId: session.organizationId },
    });
    if (!before) throw new UserError("Rubrique introuvable.");
    const { assertHourlyBaseSalaryNotRestored } = await import("@/lib/payroll/hourly-base");
    assertHourlyBaseSalaryNotRestored({ code: before.code, label });
    if (before.label === label) return { message: "Libellé inchangé." };

    await db.$transaction(async (tx) => {
      await tx.payrollItem.update({ where: { id: itemId }, data: { label } });
      await audit(
        session,
        {
          action: "item.relabel",
          entity: "PayrollItem",
          entityId: itemId,
          summary: `Libellé ${before.code} : « ${before.label} » → « ${label} ».`,
          before: { label: before.label },
          after: { label },
        },
        tx,
      );
    });

    const { syncPayrollItemToOpenPayslips } = await import("@/lib/payroll/sync-item-to-payslips");
    const synced = await syncPayrollItemToOpenPayslips({
      organizationId: session.organizationId,
      fromCode: before.code,
      label,
    });

    return {
      message:
        synced.lineCount > 0
          ? `Libellé mis à jour : « ${label} » (${synced.lineCount} ligne(s) de bulletin).`
          : `Libellé mis à jour : « ${label} ».`,
    };
  });
  if (result?.ok) {
    revalidateSettings("payroll-items");
    revalidatePayrollViews();
  }
  return result;
}

export async function updateItem(itemId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const raw = formObject(formData);
    const input = itemSchema.parse(raw);
    const before = await db.payrollItem.findFirst({
      where: { id: itemId, organizationId: session.organizationId },
    });
    if (!before) throw new UserError("Rubrique introuvable.");
    const { assertHourlyBaseSalaryNotRestored } = await import("@/lib/payroll/hourly-base");
    assertHourlyBaseSalaryNotRestored({ code: input.code, label: input.label });

    const codeChanged = before.code.toUpperCase() !== input.code;
    if (codeChanged) {
      const clash = await db.payrollItem.findFirst({
        where: {
          organizationId: session.organizationId,
          code: { equals: input.code, mode: "insensitive" },
          NOT: { id: itemId },
        },
        select: { id: true },
      });
      if (clash) throw new UserError(`Le code ${input.code} est déjà utilisé par une autre rubrique.`);
    }

    const data = itemData(input);
    await db.$transaction(async (tx) => {
      await tx.payrollItem.update({
        where: { id: itemId },
        data: { ...data, code: input.code },
      });
      await audit(
        session,
        {
          action: "item.update",
          entity: "PayrollItem",
          entityId: itemId,
          summary: codeChanged
            ? `Modification de la rubrique ${before.code} → ${input.code}.`
            : `Modification de la rubrique ${before.code}.`,
          before,
          after: input,
        },
        tx,
      );
    });

    const { syncPayrollItemToOpenPayslips } = await import("@/lib/payroll/sync-item-to-payslips");
    const synced = await syncPayrollItemToOpenPayslips({
      organizationId: session.organizationId,
      fromCode: before.code,
      toCode: input.code,
      label: input.label,
      formula: data.defaultFormula,
      updateFormula: true,
    });

    const { syncFormulasAcrossUserCompanies } = await import("@/lib/payroll/formula-catalog");
    await syncFormulasAcrossUserCompanies(session.userId, [
      {
        code: input.code,
        formula: data.defaultFormula,
        label: input.label,
        section: data.kind === "GAIN" ? "EARNING" : "DEDUCTION",
      },
    ]);
    return {
      message: codeChanged
        ? `Rubrique enregistrée (${before.code} → ${input.code})${synced.lineCount ? ` — ${synced.lineCount} ligne(s) bulletin` : ""}. Formule synchronisée sur vos sociétés.`
        : `Rubrique enregistrée${synced.lineCount ? ` — ${synced.lineCount} ligne(s) bulletin` : ""} (formule synchronisée sur vos sociétés).`,
    };
  });
  if (result?.ok) {
    revalidateSettings("payroll-items");
    revalidatePayrollViews();
  }
  return result;
}

/** Quick update of calc mode from the plan-de-paie table. */
export async function updateItemCalc(
  itemId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const calc = itemCalcEnum.parse(formObject(formData).calc);
    const before = await db.payrollItem.findFirst({
      where: { id: itemId, organizationId: session.organizationId },
    });
    if (!before) throw new UserError("Rubrique introuvable.");
    if (before.kind === "DEDUCTION" && calc !== "AMOUNT") {
      throw new UserError("Une retenue ne peut être calculée que par montant.");
    }
    if (before.calc === calc) return { message: "Calcul inchangé." };

    await db.$transaction(async (tx) => {
      await tx.payrollItem.update({
        where: { id: itemId },
        data: {
          calc,
          overtimeCoefficient: calc === "OVERTIME" ? before.overtimeCoefficient : null,
        },
      });
      await audit(
        session,
        {
          action: "item.calc",
          entity: "PayrollItem",
          entityId: itemId,
          summary: `Calcul ${before.code} : ${before.calc} → ${calc}.`,
          before: { calc: before.calc },
          after: { calc },
        },
        tx,
      );
    });
    return { message: `Mode de calcul mis à jour.` };
  });
  if (result?.ok) revalidateSettings("payroll-items");
  return result;
}

/** Quick update of default formula from the plan-de-paie table. */
export async function updateItemFormula(
  itemId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const formula = optionalText(200).parse(formObject(formData).defaultFormula) ?? null;
    const trimmed = formula?.trim() ? formula.trim() : null;

    const before = await db.payrollItem.findFirst({
      where: { id: itemId, organizationId: session.organizationId },
    });
    if (!before) throw new UserError("Rubrique introuvable.");
    if ((before.defaultFormula ?? null) === trimmed) return { message: "Formule inchangée." };

    await db.$transaction(async (tx) => {
      await tx.payrollItem.update({ where: { id: itemId }, data: { defaultFormula: trimmed } });
      await audit(
        session,
        {
          action: "item.formula",
          entity: "PayrollItem",
          entityId: itemId,
          summary: `Formule ${before.code} mise à jour.`,
          before: { defaultFormula: before.defaultFormula },
          after: { defaultFormula: trimmed },
        },
        tx,
      );
    });

    const { syncPayrollItemToOpenPayslips } = await import("@/lib/payroll/sync-item-to-payslips");
    const synced = await syncPayrollItemToOpenPayslips({
      organizationId: session.organizationId,
      fromCode: before.code,
      formula: trimmed,
      updateFormula: true,
    });

    const { syncFormulasAcrossUserCompanies } = await import("@/lib/payroll/formula-catalog");
    await syncFormulasAcrossUserCompanies(session.userId, [
      {
        code: before.code,
        formula: trimmed,
        label: before.label,
        section: before.kind === "GAIN" ? "EARNING" : "DEDUCTION",
      },
    ]);

    return {
      message: trimmed
        ? `Formule enregistrée et synchronisée sur vos sociétés${synced.lineCount ? ` (${synced.lineCount} ligne(s) bulletin)` : ""}.`
        : `Formule effacée${synced.lineCount ? ` (${synced.lineCount} ligne(s) bulletin)` : ""}.`,
    };
  });
  if (result?.ok) {
    revalidateSettings("payroll-items");
    revalidatePayrollViews();
  }
  return result;
}

export async function toggleItem(itemId: string): Promise<void> {
  const session = await requirePermission("settings:write");
  const item = await db.payrollItem.findFirst({ where: { id: itemId, organizationId: session.organizationId } });
  if (!item) return;
  await db.$transaction(async (tx) => {
    await tx.payrollItem.update({ where: { id: itemId }, data: { active: !item.active } });
    await audit(session, { action: "item.toggle", entity: "PayrollItem", entityId: itemId, summary: `Rubrique ${item.code} ${item.active ? "désactivée" : "activée"}.` }, tx);
  });
  revalidateSettings("payroll-items");
}

// ---------------------------------------------------------------------------
// Legal parameters (versioned by effective date)
// ---------------------------------------------------------------------------

const ruleSchema = z.object({
  code: z.string().min(1),
  value: z
    .string({ message: "Valeur requise." })
    .transform((s) => s.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."))
    .pipe(z.string().regex(/^-?\d+(\.\d+)?$/, "Valeur invalide.")),
  effectiveFrom: isoDate,
  source: optionalText(300),
});

export async function addRuleVersion(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const input = ruleSchema.parse(formObject(formData));
    const current = await db.legalRule.findFirst({
      where: { organizationId: session.organizationId, code: input.code },
      orderBy: { effectiveFrom: "desc" },
    });
    if (!current) throw new UserError("Paramètre inconnu.");
    // RATE values are typed in % by the user and stored as fractions.
    const stored = current.unit === "RATE" ? String(Number(input.value) / 100) : input.value;
    if (current.unit === "RATE" && (Number(stored) < 0 || Number(stored) > 1)) throw new UserError("Un taux doit être compris entre 0 et 100 %.");
    const effectiveFrom = fromIsoDate(input.effectiveFrom);
    if (current.code.startsWith("CMU_")) {
      const { isCmuRuleCode, saveCmuRuleForAllOrganizations, alignCmuAcrossOrganizations } = await import(
        "@/lib/payroll/cmu"
      );
      if (!isCmuRuleCode(current.code)) throw new UserError("Paramètre inconnu.");
      await saveCmuRuleForAllOrganizations({
        code: current.code,
        value: stored,
        effectiveFrom,
        source: input.source ?? null,
        createdBy: session.userId,
      });
      await alignCmuAcrossOrganizations();
      await audit(session, {
        action: "rule.version",
        entity: "LegalRule",
        entityId: current.code,
        summary: `${current.label} : ${stored} à compter du ${input.effectiveFrom}, appliqué à toutes les sociétés.`,
        before: { value: current.value, effectiveFrom: current.effectiveFrom },
        after: { value: stored, effectiveFrom: input.effectiveFrom, source: input.source },
      });
      return { message: "Paramètre CMU enregistré et appliqué aux bulletins de toutes les sociétés." };
    }
    if (current.code === "ITS_ABATEMENT_RATE") {
      const { saveItsAbatementForAllOrganizations, alignItsAbatementAcrossOrganizations } = await import(
        "@/lib/payroll/its-abatement"
      );
      await saveItsAbatementForAllOrganizations({
        value: stored,
        effectiveFrom,
        source: input.source ?? null,
        createdBy: session.userId,
      });
      await alignItsAbatementAcrossOrganizations();
      await audit(session, {
        action: "rule.version",
        entity: "LegalRule",
        entityId: current.code,
        summary: `${current.label} : ${stored} à compter du ${input.effectiveFrom}, appliqué à toutes les sociétés.`,
        before: { value: current.value, effectiveFrom: current.effectiveFrom },
        after: { value: stored, effectiveFrom: input.effectiveFrom, source: input.source },
      });
      return { message: "Abattement ITS enregistré et appliqué aux bulletins de toutes les sociétés." };
    }
    try {
      await db.$transaction(async (tx) => {
        await tx.legalRule.create({
          data: {
            organizationId: session.organizationId,
            code: current.code,
            label: current.label,
            unit: current.unit,
            group: current.group,
            value: stored,
            effectiveFrom,
            source: input.source ?? null,
            createdBy: session.userId,
          },
        });
        await audit(session, {
          action: "rule.version",
          entity: "LegalRule",
          entityId: current.code,
          summary: `${current.label} : ${stored} à compter du ${input.effectiveFrom}.`,
          before: { value: current.value, effectiveFrom: current.effectiveFrom },
          after: { value: stored, effectiveFrom: input.effectiveFrom, source: input.source },
        }, tx);
      });
    } catch (error) {
      uniqueGuard(error, "Une version existe déjà à cette date d'effet pour ce paramètre.");
    }
    return { message: "Nouvelle version enregistrée." };
  });
  if (result?.ok) {
    revalidateSettings("legal");
    revalidatePayrollViews();
  }
  return result;
}

const bracketsSchema = z.object({
  effectiveFrom: isoDate,
  lines: z.string({ message: "Barème requis." }).min(1, "Barème requis."),
});

/** One slice per line: `borne_basse;borne_haute;taux %` (empty upper bound = no limit). */
export async function addBracketSet(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const input = bracketsSchema.parse(formObject(formData));
    const parsed = input.lines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const parts = line.split(/[;\t]/).map((p) => p.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
        if (parts.length !== 3 || !/^\d+(\.\d+)?$/.test(parts[0]!) || !/^\d*(\.\d+)?$/.test(parts[1]!) || !/^\d+(\.\d+)?$/.test(parts[2]!)) {
          throw new UserError(`Ligne ${i + 1} invalide : attendu « borne basse ; borne haute ; taux % ».`);
        }
        return { lower: Number(parts[0]), upper: parts[1] === "" ? null : Number(parts[1]), rate: Number(parts[2]) / 100 };
      });
    if (parsed.length === 0) throw new UserError("Barème vide.");
    parsed.forEach((b, i) => {
      if (b.rate < 0 || b.rate > 1) throw new UserError(`Ligne ${i + 1} : taux hors limites.`);
      if (b.upper !== null && b.upper <= b.lower) throw new UserError(`Ligne ${i + 1} : borne haute ≤ borne basse.`);
      if (i > 0 && parsed[i - 1]!.upper !== b.lower) throw new UserError(`Ligne ${i + 1} : doit commencer là où la précédente se termine.`);
      if (i < parsed.length - 1 && b.upper === null) throw new UserError(`Ligne ${i + 1} : seule la dernière tranche peut ne pas avoir de borne haute.`);
    });
    if (parsed[0]!.lower !== 0) throw new UserError("La première tranche doit commencer à 0.");

    const effectiveFrom = fromIsoDate(input.effectiveFrom);
    const exists = await db.incomeTaxBracket.count({ where: { organizationId: session.organizationId, effectiveFrom } });
    if (exists > 0) throw new UserError("Un barème existe déjà à cette date d'effet.");
    await db.$transaction(async (tx) => {
      await tx.incomeTaxBracket.createMany({
        data: parsed.map((b) => ({ organizationId: session.organizationId, effectiveFrom, lowerBound: b.lower, upperBound: b.upper, rate: b.rate })),
      });
      await audit(session, { action: "its.brackets", entity: "IncomeTaxBracket", summary: `Nouveau barème ITS à compter du ${input.effectiveFrom} (${parsed.length} tranches).`, after: parsed }, tx);
    });
    return { message: "Barème enregistré." };
  });
  if (result?.ok) revalidateSettings("legal");
  return result;
}

const reductionsSchema = z.object({
  effectiveFrom: isoDate,
  lines: z.string({ message: "Table requise." }).min(1, "Table requise."),
});

/** One line per number of parts: `parts;réduction mensuelle`. */
export async function addReductionSet(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("settings:write");
    const input = reductionsSchema.parse(formObject(formData));
    const parsed = input.lines
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line, i) => {
        const parts = line.split(/[;\t]/).map((p) => p.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
        if (parts.length !== 2 || !/^\d(\.[05])?$/.test(parts[0]!) || !/^\d+(\.\d+)?$/.test(parts[1]!)) {
          throw new UserError(`Ligne ${i + 1} invalide : attendu « parts ; montant ».`);
        }
        return { parts: parts[0]!, amount: parts[1]! };
      });
    if (parsed.length === 0) throw new UserError("Table vide.");
    if (new Set(parsed.map((p) => p.parts)).size !== parsed.length) throw new UserError("Nombre de parts en double.");
    const effectiveFrom = fromIsoDate(input.effectiveFrom);
    const exists = await db.familyTaxReduction.count({ where: { organizationId: session.organizationId, effectiveFrom } });
    if (exists > 0) throw new UserError("Une table existe déjà à cette date d'effet.");
    await db.$transaction(async (tx) => {
      await tx.familyTaxReduction.createMany({ data: parsed.map((p) => ({ organizationId: session.organizationId, effectiveFrom, parts: p.parts, amount: p.amount })) });
      await audit(session, { action: "its.reductions", entity: "FamilyTaxReduction", summary: `Nouvelle table de réductions familiales à compter du ${input.effectiveFrom}.`, after: parsed }, tx);
    });
    return { message: "Table enregistrée." };
  });
  if (result?.ok) revalidateSettings("legal");
  return result;
}

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

const memberSchema = z.object({
  role: z.enum(ROLES),
  employeeId: z.string().optional(),
});

export async function updateMember(membershipId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("members:manage");
    const input = memberSchema.parse(formObject(formData));
    const member = await db.membership.findFirst({
      where: { id: membershipId, organizationId: session.organizationId, status: "ACTIVE" },
    });
    if (!member) throw new UserError("Membre introuvable.");

    if (member.role === "ADMIN" && input.role !== "ADMIN") {
      const admins = await db.membership.count({
        where: { organizationId: session.organizationId, role: "ADMIN", status: "ACTIVE" },
      });
      if (admins <= 1) throw new UserError("Il doit rester au moins un administrateur.");
    }
    if (input.employeeId) {
      const emp = await db.employee.findFirst({ where: { id: input.employeeId, organizationId: session.organizationId } });
      if (!emp) throw new UserError("Salarié introuvable.");
    }
    try {
      await db.$transaction(async (tx) => {
        await tx.membership.update({ where: { id: membershipId }, data: { role: input.role, employeeId: input.employeeId ?? null } });
        await audit(session, {
          action: "member.update",
          entity: "Membership",
          entityId: membershipId,
          summary: `Rôle de ${member.displayName ?? member.email ?? member.clerkUserId} : ${member.role} → ${input.role}.`,
          before: { role: member.role, employeeId: member.employeeId },
          after: input,
        }, tx);
      });
    } catch (error) {
      uniqueGuard(error, "Cette fiche salarié est déjà liée à un autre compte.");
    }
    return { message: "Membre mis à jour." };
  });
  if (result?.ok) revalidateSettings("members");
  return result;
}

// ---------------------------------------------------------------------------
// Access requests (onboarding validation)
// ---------------------------------------------------------------------------

/** Validates a pending (or previously refused) request: sets the final role and optionally links the employee file. */
export async function approveMembership(membershipId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("members:manage");
    const input = memberSchema.parse(formObject(formData));
    const request = await db.membership.findFirst({
      where: { id: membershipId, organizationId: session.organizationId, status: { in: ["PENDING", "REJECTED"] } },
    });
    if (!request) throw new UserError("Demande introuvable ou déjà traitée.");
    if (input.employeeId) {
      const emp = await db.employee.findFirst({ where: { id: input.employeeId, organizationId: session.organizationId } });
      if (!emp) throw new UserError("Salarié introuvable.");
    }
    const who = request.displayName ?? request.email ?? request.clerkUserId;
    try {
      await db.$transaction(async (tx) => {
        await tx.membership.update({
          where: { id: membershipId },
          data: {
            status: "ACTIVE",
            role: input.role,
            employeeId: input.employeeId ?? null,
            reviewedBy: session.userId,
            reviewedAt: new Date(),
          },
        });
        await audit(session, {
          action: "membership.approve",
          entity: "Membership",
          entityId: membershipId,
          summary: `Accès de ${who} validé avec le rôle ${input.role} (souhaité : ${request.requestedRole ?? "—"}).`,
          before: { status: request.status, role: request.role },
          after: { status: "ACTIVE", role: input.role, employeeId: input.employeeId ?? null },
        }, tx);
      });
    } catch (error) {
      uniqueGuard(error, "Cette fiche salarié est déjà liée à un autre compte.");
    }
    return { message: `Accès de ${who} validé.` };
  });
  if (result?.ok) {
    revalidateSettings("members");
    revalidatePath("/dashboard");
    revalidatePath("/onboarding");
    revalidatePath("/home");
    revalidatePath("/admin");
    revalidatePath("/gestionnaire");
    revalidatePath("/responsablerh");
    revalidatePath("/manager");
    revalidatePath("/employee");
  }
  return result;
}

export async function rejectMembership(membershipId: string): Promise<void> {
  const session = await requirePermission("members:manage");
  const request = await db.membership.findFirst({
    where: { id: membershipId, organizationId: session.organizationId, status: "PENDING" },
  });
  if (!request) return;
  await db.$transaction(async (tx) => {
    await tx.membership.update({
      where: { id: membershipId },
      data: { status: "REJECTED", reviewedBy: session.userId, reviewedAt: new Date() },
    });
    await audit(session, {
      action: "membership.reject",
      entity: "Membership",
      entityId: membershipId,
      summary: `Demande d'accès de ${request.displayName ?? request.email ?? request.clerkUserId} refusée.`,
      before: { status: "PENDING" },
      after: { status: "REJECTED" },
    }, tx);
  });
  revalidateSettings("members");
  revalidatePath("/onboarding");
  revalidatePath("/admin");
}

// ---------------------------------------------------------------------------
// Invitations (optional alternative to self-serve requests)
// ---------------------------------------------------------------------------

const inviteSchema = z.object({
  email: z.email("E-mail invalide."),
  role: z.enum(ROLES),
  employeeId: z.string().optional(),
});

/** Creates or renews an invitation; the admin shares the link with the invitee. */
export async function createMemberInvitation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("members:manage");
    const input = inviteSchema.parse(formObject(formData));
    const { createInvitation } = await import("@/lib/invitations/service");
    const invitation = await createInvitation({
      organizationId: session.organizationId,
      organizationName: session.organizationName,
      actorUserId: session.userId,
      actorDisplayName: session.displayName,
      email: input.email,
      role: input.role,
      employeeId: input.employeeId,
    });
    return {
      message: `Invitation créée pour ${invitation.email}. Copiez le lien dans la liste ci-dessous.`,
    };
  });
  if (result?.ok) {
    revalidateSettings("members");
    revalidatePath("/admin");
    revalidatePath("/onboarding");
  }
  return result;
}

export async function revokeMemberInvitation(invitationId: string): Promise<void> {
  const session = await requirePermission("members:manage");
  const { revokeInvitation } = await import("@/lib/invitations/service");
  await revokeInvitation(session.organizationId, invitationId, {
    userId: session.userId,
    displayName: session.displayName,
  });
  revalidateSettings("members");
  revalidatePath("/admin");
  revalidatePath("/onboarding");
}
