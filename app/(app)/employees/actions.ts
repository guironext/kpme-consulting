"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { runAction, type ActionState } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { employeeCachePaths, pathsFor, payrollCachePaths } from "@/lib/auth/app-paths";
import { requirePermission } from "@/lib/auth/session";
import { encryptField } from "@/lib/crypto";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { fromIsoDate } from "@/lib/format";
import {
  ensureEmployeeNormalPayslipRecurringLines,
  removeRecurringLinesFromEmployeePayslips,
} from "@/lib/payroll/recurring-lines";
import {
  formObject,
  isoDate,
  optionalIsoDate,
  optionalText,
  moneyString,
  positiveMoney,
  requiredText,
} from "@/lib/validation/common";

const taxParts = z
  .string()
  .transform((s) => s.replace(",", "."))
  .pipe(z.string().regex(/^\d(\.[05])?$/, "Nombre de parts invalide (ex. 1, 1.5, 2)."))
  .refine((s) => Number(s) >= 1 && Number(s) <= 5, "Entre 1 et 5 parts.");

const employeeSchema = z.object({
  matricule: requiredText("Matricule", 30),
  firstName: requiredText("Prénom"),
  lastName: requiredText("Nom"),
  gender: z.enum(["M", "F"]).optional(),
  birthDate: optionalIsoDate,
  birthPlace: optionalText(),
  nationality: optionalText(60),
  maritalStatus: z.enum(["SINGLE", "MARRIED", "DIVORCED", "WIDOWED"]).default("SINGLE"),
  childrenCount: z
    .string()
    .optional()
    .transform((s) => (s === undefined || s === "" ? "0" : s))
    .pipe(z.string().regex(/^\d+$/, "Nombre d'enfants invalide."))
    .transform((s) => Number(s))
    .pipe(z.number().int().min(0).max(20)),
  taxParts: taxParts.default("1"),
  email: z.email("E-mail invalide.").optional(),
  phone: optionalText(40),
  address: optionalText(300),
  emergencyContactName: optionalText(120),
  emergencyContactPhone: optionalText(40),
  cnpsNumber: optionalText(40),
  hireDate: isoDate,
  seniorityDate: optionalIsoDate,
  exitDate: optionalIsoDate,
  leaveStartDate: optionalIsoDate,
  leaveReturnDate: optionalIsoDate,
  status: z.enum(["ACTIVE", "SUSPENDED", "LEFT"]).default("ACTIVE"),
  establishmentId: z.string().optional(),
  departmentId: z.string().optional(),
  positionId: z.string().optional(),
  managerId: z.string().optional(),
  bankName: optionalText(80),
  iban: optionalText(40),
});

const contractSchema = z.object({
  type: z.enum(["CDI", "CDD", "STAGE", "JOURNALIER"]),
  startDate: isoDate,
  endDate: optionalIsoDate,
  trialEndDate: optionalIsoDate,
  positionId: z.string().optional(),
  categoryId: z.string().optional(),
  baseSalary: positiveMoney,
  weeklyHours: z.coerce.number().min(1).max(80).default(40),
});

function handleUnique(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new UserError("Ce matricule est déjà utilisé dans votre organisation.");
  }
  throw error;
}

/** Ensures every referenced id belongs to the caller's organization. */
async function assertOwned(
  organizationId: string,
  refs: { establishmentId?: string; departmentId?: string; positionId?: string; managerId?: string; categoryId?: string },
) {
  const checks: Array<Promise<number>> = [];
  if (refs.establishmentId) checks.push(db.establishment.count({ where: { id: refs.establishmentId, organizationId } }));
  if (refs.departmentId) checks.push(db.department.count({ where: { id: refs.departmentId, organizationId } }));
  if (refs.positionId) checks.push(db.position.count({ where: { id: refs.positionId, organizationId } }));
  if (refs.managerId) checks.push(db.employee.count({ where: { id: refs.managerId, organizationId } }));
  if (refs.categoryId) checks.push(db.salaryCategory.count({ where: { id: refs.categoryId, organizationId } }));
  const counts = await Promise.all(checks);
  if (counts.some((c) => c === 0)) throw new UserError("Référence invalide.");
}

function assertLeaveDates(start: string | undefined, end: string | undefined) {
  if (start && end && end < start) {
    throw new UserError("La date de retour de congé doit être postérieure ou égale à la date de début de congé.");
  }
}

function employeeData(input: z.infer<typeof employeeSchema>) {
  return {
    matricule: input.matricule,
    firstName: input.firstName,
    lastName: input.lastName,
    gender: input.gender ?? null,
    birthDate: input.birthDate ? fromIsoDate(input.birthDate) : null,
    birthPlace: input.birthPlace ?? null,
    nationality: input.nationality ?? null,
    maritalStatus: input.maritalStatus,
    childrenCount: input.childrenCount,
    taxParts: input.taxParts,
    email: input.email ?? null,
    phone: input.phone ?? null,
    address: input.address ?? null,
    emergencyContactName: input.emergencyContactName ?? null,
    emergencyContactPhone: input.emergencyContactPhone ?? null,
    cnpsNumber: input.cnpsNumber ?? null,
    hireDate: fromIsoDate(input.hireDate),
    seniorityDate: input.seniorityDate ? fromIsoDate(input.seniorityDate) : null,
    exitDate: input.exitDate ? fromIsoDate(input.exitDate) : null,
    leaveStartDate: input.leaveStartDate ? fromIsoDate(input.leaveStartDate) : null,
    leaveReturnDate: input.leaveReturnDate ? fromIsoDate(input.leaveReturnDate) : null,
    status: input.status,
    establishmentId: input.establishmentId ?? null,
    departmentId: input.departmentId ?? null,
    positionId: input.positionId ?? null,
    managerId: input.managerId ?? null,
    bankName: input.bankName ?? null,
  };
}

function ibanFields(iban: string | undefined) {
  if (!iban) return {};
  const compact = iban.replace(/\s+/g, "");
  try {
    return { ibanEncrypted: encryptField(compact), ibanLast4: compact.slice(-4) };
  } catch (error) {
    if (error instanceof Error && error.message.includes("DATA_ENCRYPTION_KEY")) {
      throw new UserError(
        "Impossible d'enregistrer le compte bancaire : ajoutez DATA_ENCRYPTION_KEY dans .env (`openssl rand -base64 32`), puis redémarrez le serveur.",
      );
    }
    throw error;
  }
}

const optionalDays = z
  .string()
  .optional()
  .transform((s) => (s === undefined || s === "" ? undefined : s.replace(",", ".")))
  .pipe(z.string().regex(/^\d+(\.\d{1,2})?$/, "Nombre de jours invalide.").optional())
  .transform((s) => (s === undefined ? undefined : Number(s)))
  .pipe(z.number().min(0).max(366).optional());

export async function createEmployee(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let createdId: string | null = null;
  let role: Awaited<ReturnType<typeof requirePermission>>["role"] | null = null;
  const returnToList = formData.get("returnToList") === "1";
  const result = await runAction(async () => {
    const session = await requirePermission("employee:write");
    role = session.role;
    const raw = formObject(formData);
    const input = employeeSchema.parse(raw);
    assertLeaveDates(input.leaveStartDate, input.leaveReturnDate);
    await assertOwned(session.organizationId, input);
    const leaveAccrued = optionalDays.parse(raw.leaveAccrued);
    const leaveTaken = optionalDays.parse(raw.leaveTaken) ?? 0;

    // Optional first contract, entered together with the employee.
    let contract: z.infer<typeof contractSchema> | null = null;
    if (raw.baseSalary) {
      await requirePermission("employee:salary");
      contract = contractSchema.parse({
        type: raw.contractType,
        startDate: raw.contractStart ?? raw.hireDate,
        endDate: raw.contractEnd,
        baseSalary: raw.baseSalary,
        weeklyHours: raw.weeklyHours,
        positionId: input.positionId,
        categoryId: raw.categoryId,
      });
      await assertOwned(session.organizationId, { categoryId: contract.categoryId });
    }

    try {
      const employee = await db.$transaction(async (tx) => {
        const created = await tx.employee.create({
          data: {
            organizationId: session.organizationId,
            ...employeeData(input),
            ...ibanFields(input.iban),
            ...(contract
              ? {
                  contracts: {
                    create: {
                      organizationId: session.organizationId,
                      type: contract.type,
                      startDate: fromIsoDate(contract.startDate),
                      endDate: contract.endDate ? fromIsoDate(contract.endDate) : null,
                      positionId: contract.positionId ?? null,
                      categoryId: contract.categoryId ?? null,
                      baseSalary: contract.baseSalary,
                      weeklyHours: contract.weeklyHours,
                    },
                  },
                }
              : {}),
          },
        });

        if (leaveAccrued != null && leaveAccrued > 0) {
          const year = new Date().getUTCFullYear();
          const leaveType =
            (await tx.leaveType.findFirst({
              where: { organizationId: session.organizationId, code: "CP" },
            })) ??
            (await tx.leaveType.create({
              data: {
                organizationId: session.organizationId,
                code: "CP",
                label: "Congés payés",
                paid: true,
                accrualPerMonth: 2.2,
              },
            }));
          await tx.leaveBalance.create({
            data: {
              organizationId: session.organizationId,
              employeeId: created.id,
              leaveTypeId: leaveType.id,
              year,
              accrued: leaveAccrued,
              taken: leaveTaken,
            },
          });
        }

        await audit(
          session,
          {
            action: "employee.create",
            entity: "Employee",
            entityId: created.id,
            summary: `Création du salarié ${created.lastName} ${created.firstName} (${created.matricule}).`,
            after: {
              ...employeeData(input),
              contract: contract ? { type: contract.type, baseSalary: contract.baseSalary } : null,
              leave: leaveAccrued != null ? { accrued: leaveAccrued, taken: leaveTaken } : null,
            },
          },
          tx,
        );
        return created;
      });
      createdId = employee.id;
    } catch (error) {
      handleUnique(error);
    }
  });
  if (result?.ok && createdId && role) {
    for (const p of employeeCachePaths(createdId)) revalidatePath(p);
    if (!returnToList) redirect(`${pathsFor(role).employees}/${createdId}`);
  }
  return result;
}

export async function updateEmployee(
  employeeId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  let role: Awaited<ReturnType<typeof requirePermission>>["role"] | null = null;
  const result = await runAction(async () => {
    const session = await requirePermission("employee:write");
    role = session.role;
    const input = employeeSchema.parse(formObject(formData));
    assertLeaveDates(input.leaveStartDate, input.leaveReturnDate);
    await assertOwned(session.organizationId, input);
    if (input.managerId === employeeId) throw new UserError("Un salarié ne peut pas être son propre manager.");

    const before = await db.employee.findFirst({
      where: { id: employeeId, organizationId: session.organizationId },
    });
    if (!before) throw new UserError("Salarié introuvable.");

    try {
      await db.$transaction(async (tx) => {
        await tx.employee.update({
          where: { id: employeeId },
          data: { ...employeeData(input), ...ibanFields(input.iban) },
        });
        await audit(
          session,
          {
            action: "employee.update",
            entity: "Employee",
            entityId: employeeId,
            summary: `Modification du salarié ${input.lastName} ${input.firstName} (${input.matricule}).`,
            before: { ...before, ibanEncrypted: undefined },
            after: { ...employeeData(input), ibanChanged: Boolean(input.iban) },
          },
          tx,
        );
      });
    } catch (error) {
      handleUnique(error);
    }
    return { message: "Fiche salarié enregistrée." };
  });
  if (result?.ok && role) {
    for (const p of employeeCachePaths(employeeId)) revalidatePath(p);
    redirect(`${pathsFor(role).employees}/${employeeId}`);
  }
  return result;
}

const leaveDatesSchema = z.object({
  leaveStartDate: optionalIsoDate,
  leaveReturnDate: optionalIsoDate,
});

/** Saves the leave dates shown in the Emploi section of every employee file. */
export async function updateEmployeeLeaveDates(
  employeeId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("employee:write");
    const input = leaveDatesSchema.parse(formObject(formData));
    assertLeaveDates(input.leaveStartDate, input.leaveReturnDate);
    const employee = await db.employee.findFirst({
      where: { id: employeeId, organizationId: session.organizationId },
      select: { id: true, firstName: true, lastName: true, matricule: true, leaveStartDate: true, leaveReturnDate: true },
    });
    if (!employee) throw new UserError("Salarié introuvable.");
    const leaveStartDate = input.leaveStartDate ? fromIsoDate(input.leaveStartDate) : null;
    const leaveReturnDate = input.leaveReturnDate ? fromIsoDate(input.leaveReturnDate) : null;
    await db.$transaction(async (tx) => {
      await tx.employee.update({
        where: { id: employee.id },
        data: { leaveStartDate, leaveReturnDate },
      });
      await audit(
        session,
        {
          action: "employee.leave-dates",
          entity: "Employee",
          entityId: employee.id,
          summary: `Dates de congé mises à jour pour ${employee.lastName} ${employee.firstName} (${employee.matricule}).`,
          before: { leaveStartDate: employee.leaveStartDate, leaveReturnDate: employee.leaveReturnDate },
          after: { leaveStartDate, leaveReturnDate },
        },
        tx,
      );
    });
    return { message: "Dates de congé enregistrées." };
  });
  if (result?.ok) {
    for (const path of employeeCachePaths(employeeId)) revalidatePath(path);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Dependants
// ---------------------------------------------------------------------------

const dependentSchema = z.object({
  firstName: requiredText("Prénom"),
  lastName: requiredText("Nom"),
  birthDate: optionalIsoDate,
  relation: z.enum(["SPOUSE", "CHILD", "OTHER"]),
  cmuCovered: z.string().optional(),
});

export async function addDependent(
  employeeId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("employee:write");
    const input = dependentSchema.parse(formObject(formData));
    const employee = await db.employee.findFirst({
      where: { id: employeeId, organizationId: session.organizationId },
      select: { id: true },
    });
    if (!employee) throw new UserError("Salarié introuvable.");
    await db.$transaction(async (tx) => {
      const created = await tx.dependent.create({
        data: {
          organizationId: session.organizationId,
          employeeId,
          firstName: input.firstName,
          lastName: input.lastName,
          birthDate: input.birthDate ? fromIsoDate(input.birthDate) : null,
          relation: input.relation,
          cmuCovered: input.cmuCovered === "on",
        },
      });
      await audit(
        session,
        {
          action: "dependent.create",
          entity: "Dependent",
          entityId: created.id,
          summary: `Ajout de la personne à charge ${input.firstName} ${input.lastName}.`,
          after: input,
        },
        tx,
      );
    });
    return { message: "Personne à charge ajoutée." };
  });
  if (result?.ok) {
    for (const p of employeeCachePaths(employeeId)) revalidatePath(p);
  }
  return result;
}

export async function removeDependent(employeeId: string, dependentId: string): Promise<void> {
  const session = await requirePermission("employee:write");
  const dep = await db.dependent.findFirst({
    where: { id: dependentId, employeeId, organizationId: session.organizationId },
  });
  if (!dep) return;
  await db.$transaction(async (tx) => {
    await tx.dependent.delete({ where: { id: dependentId } });
    await audit(
      session,
      {
        action: "dependent.delete",
        entity: "Dependent",
        entityId: dependentId,
        summary: `Suppression de la personne à charge ${dep.firstName} ${dep.lastName}.`,
        before: dep,
      },
      tx,
    );
  });
  for (const p of employeeCachePaths(employeeId)) revalidatePath(p);
}

// ---------------------------------------------------------------------------
// Contracts & amendments
// ---------------------------------------------------------------------------

export async function addContract(
  employeeId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("employee:write");
    await requirePermission("employee:salary");
    const input = contractSchema.parse(formObject(formData));
    await assertOwned(session.organizationId, input);
    const employee = await db.employee.findFirst({
      where: { id: employeeId, organizationId: session.organizationId },
      select: { id: true },
    });
    if (!employee) throw new UserError("Salarié introuvable.");
    if (input.endDate && input.endDate < input.startDate) {
      throw new UserError("La date de fin précède la date de début.");
    }
    if (input.type === "CDD" && !input.endDate) {
      throw new UserError("Un CDD doit avoir une date de fin.");
    }
    await db.$transaction(async (tx) => {
      const created = await tx.contract.create({
        data: {
          organizationId: session.organizationId,
          employeeId,
          type: input.type,
          startDate: fromIsoDate(input.startDate),
          endDate: input.endDate ? fromIsoDate(input.endDate) : null,
          trialEndDate: input.trialEndDate ? fromIsoDate(input.trialEndDate) : null,
          positionId: input.positionId ?? null,
          categoryId: input.categoryId ?? null,
          baseSalary: input.baseSalary,
          weeklyHours: input.weeklyHours,
        },
      });
      await audit(
        session,
        {
          action: "contract.create",
          entity: "Contract",
          entityId: created.id,
          summary: `Nouveau contrat ${input.type} à compter du ${input.startDate}.`,
          after: input,
        },
        tx,
      );
    });
    return { message: "Contrat enregistré." };
  });
  if (result?.ok) {
    for (const p of employeeCachePaths(employeeId)) revalidatePath(p);
  }
  return result;
}

/**
 * Update an existing contract in place (gestionnaire / roles with employee:write + employee:salary).
 * Allowed after payroll period validation — past payslips are not recalculated automatically.
 */
export async function updateContract(
  employeeId: string,
  contractId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("employee:write");
    await requirePermission("employee:salary");
    const input = contractSchema.parse(formObject(formData));
    await assertOwned(session.organizationId, input);

    const contract = await db.contract.findFirst({
      where: { id: contractId, employeeId, organizationId: session.organizationId },
    });
    if (!contract) throw new UserError("Contrat introuvable.");

    if (input.endDate && input.endDate < input.startDate) {
      throw new UserError("La date de fin précède la date de début.");
    }
    if (input.type === "CDD" && !input.endDate) {
      throw new UserError("Un CDD doit avoir une date de fin.");
    }

    const before = {
      type: contract.type,
      startDate: contract.startDate,
      endDate: contract.endDate,
      trialEndDate: contract.trialEndDate,
      positionId: contract.positionId,
      categoryId: contract.categoryId,
      baseSalary: contract.baseSalary,
      weeklyHours: contract.weeklyHours,
    };

    const nextPositionId = input.positionId ? input.positionId : contract.positionId;
    const nextCategoryId = input.categoryId ? input.categoryId : null;

    await db.$transaction(async (tx) => {
      await tx.contract.update({
        where: { id: contract.id },
        data: {
          type: input.type,
          startDate: fromIsoDate(input.startDate),
          endDate: input.endDate ? fromIsoDate(input.endDate) : null,
          trialEndDate: input.trialEndDate ? fromIsoDate(input.trialEndDate) : null,
          positionId: nextPositionId,
          categoryId: nextCategoryId,
          baseSalary: input.baseSalary,
          weeklyHours: input.weeklyHours,
        },
      });
      await audit(
        session,
        {
          action: "contract.update",
          entity: "Contract",
          entityId: contract.id,
          summary: `Modification du contrat ${input.type} (début ${input.startDate}).`,
          before,
          after: { ...input, positionId: nextPositionId, categoryId: nextCategoryId },
        },
        tx,
      );
    });
    return { message: "Contrat mis à jour." };
  });
  if (result?.ok) {
    for (const p of employeeCachePaths(employeeId)) revalidatePath(p);
  }
  return result;
}

const amendmentSchema = z.object({
  contractId: z.string().min(1),
  effectiveDate: isoDate,
  baseSalary: positiveMoney,
  categoryId: z.string().optional(),
  reason: optionalText(300),
});

export async function addAmendment(
  employeeId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("employee:write");
    await requirePermission("employee:salary");
    const input = amendmentSchema.parse(formObject(formData));
    await assertOwned(session.organizationId, input);
    const contract = await db.contract.findFirst({
      where: { id: input.contractId, employeeId, organizationId: session.organizationId },
    });
    if (!contract) throw new UserError("Contrat introuvable.");
    await db.$transaction(async (tx) => {
      const created = await tx.contractAmendment.create({
        data: {
          organizationId: session.organizationId,
          contractId: contract.id,
          effectiveDate: fromIsoDate(input.effectiveDate),
          baseSalary: input.baseSalary,
          categoryId: input.categoryId ?? null,
          reason: input.reason ?? null,
          createdBy: session.userId,
        },
      });
      await audit(
        session,
        {
          action: "contract.amend",
          entity: "ContractAmendment",
          entityId: created.id,
          summary: `Avenant : salaire de base ${input.baseSalary} FCFA à compter du ${input.effectiveDate}.`,
          before: { baseSalary: contract.baseSalary },
          after: input,
        },
        tx,
      );
    });
    return { message: "Avenant enregistré." };
  });
  if (result?.ok) {
    for (const p of employeeCachePaths(employeeId)) revalidatePath(p);
  }
  return result;
}

export async function deleteEmployee(employeeId: string, _prev: ActionState, _formData: FormData): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("employee:write");
    const employee = await db.employee.findFirst({
      where: { id: employeeId, organizationId: session.organizationId },
      select: { id: true, firstName: true, lastName: true, matricule: true },
    });
    if (!employee) throw new UserError("Salarié introuvable.");

    const payslips = await db.payslip.count({
      where: { employeeId, organizationId: session.organizationId },
    });
    if (payslips > 0) {
      throw new UserError("Ce salarié a déjà des bulletins de paie et ne peut pas être supprimé.");
    }

    try {
      await db.$transaction(async (tx) => {
        await tx.employee.delete({ where: { id: employee.id } });
        await audit(
          session,
          {
            action: "employee.delete",
            entity: "Employee",
            entityId: employee.id,
            summary: `Suppression de ${employee.lastName} ${employee.firstName} (${employee.matricule}).`,
            before: { matricule: employee.matricule, lastName: employee.lastName, firstName: employee.firstName },
          },
          tx,
        );
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new UserError("Ce salarié est encore lié à des données de paie et ne peut pas être supprimé.");
      }
      throw error;
    }
    return { message: "Salarié supprimé." };
  });
  if (result?.ok) {
    for (const p of employeeCachePaths()) revalidatePath(p);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Recurring elements
// ---------------------------------------------------------------------------

const recurringSchema = z
  .object({
    mode: z.enum(["existing", "new"]).default("existing"),
    itemId: z.string().optional(),
    newCode: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^\d{1,10}$/, "Code ASCII numérique requis (ex. 1020).")
      .optional(),
    newLabel: optionalText(120),
    newKind: z.enum(["GAIN", "DEDUCTION"]).optional(),
    amount: positiveMoney.optional(),
    quantity: moneyString.optional(),
    rate: moneyString.optional(),
    startDate: isoDate,
    endDate: optionalIsoDate,
  })
  .superRefine((value, ctx) => {
    if (value.mode === "existing" && !value.itemId) {
      ctx.addIssue({ code: "custom", path: ["itemId"], message: "Rubrique requise." });
    }
    if (value.mode === "new") {
      if (!value.newCode) {
        ctx.addIssue({ code: "custom", path: ["newCode"], message: "Code requis." });
      }
      if (!value.newLabel) {
        ctx.addIssue({ code: "custom", path: ["newLabel"], message: "Libellé requis." });
      }
      if (!value.amount) {
        ctx.addIssue({ code: "custom", path: ["amount"], message: "Montant requis." });
      }
    }
  });

export async function addRecurring(
  employeeId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const result = await runAction(async () => {
    const session = await requirePermission("employee:write");
    await requirePermission("employee:salary");
    const input = recurringSchema.parse(formObject(formData));
    const orgId = session.organizationId;

    const employee = await db.employee.findFirst({
      where: { id: employeeId, organizationId: orgId },
      select: { id: true },
    });
    if (!employee) throw new UserError("Salarié introuvable.");
    if (input.endDate && input.endDate < input.startDate) {
      throw new UserError("La date de fin doit être postérieure au début.");
    }

    let item = input.itemId
      ? await db.payrollItem.findFirst({ where: { id: input.itemId, organizationId: orgId } })
      : null;

    if (input.mode === "new") {
      const code = input.newCode!;
      const { assertHourlyBaseSalaryNotRestored } = await import("@/lib/payroll/hourly-base");
      assertHourlyBaseSalaryNotRestored({ code, label: input.newLabel ?? "" });
      const existing = await db.payrollItem.findFirst({
        where: { organizationId: orgId, code: { equals: code, mode: "insensitive" } },
      });
      if (existing) {
        if (existing.calc !== "AMOUNT") {
          throw new UserError(
            `La rubrique ${existing.code} existe déjà. Choisissez-la dans la liste des rubriques.`,
          );
        }
        item = existing;
      } else {
        item = await db.payrollItem.create({
          data: {
            organizationId: orgId,
            code,
            label: input.newLabel!,
            kind: input.newKind ?? "GAIN",
            calc: "AMOUNT",
            taxable: (input.newKind ?? "GAIN") === "GAIN",
            cnpsSubject: (input.newKind ?? "GAIN") === "GAIN",
            sortOrder: 50,
            active: true,
          },
        });
      }
    }

    if (!item) throw new UserError("Rubrique invalide.");

    const resolved = item;
    const amount = resolved.calc === "AMOUNT" ? input.amount : null;
    const quantity =
      resolved.calc === "OVERTIME" || resolved.calc === "ABSENCE_DAYS" ? input.quantity : null;
    const rate = resolved.calc === "RATE_OF_BASE" ? input.rate : null;
    if (resolved.calc === "AMOUNT" && !amount) throw new UserError("Montant requis.");
    if ((resolved.calc === "OVERTIME" || resolved.calc === "ABSENCE_DAYS") && !quantity) {
      throw new UserError(resolved.calc === "OVERTIME" ? "Nombre d'heures requis." : "Nombre de jours requis.");
    }
    if (resolved.calc === "RATE_OF_BASE" && !rate) throw new UserError("Taux requis.");
    if (quantity && Number(quantity) < 0) throw new UserError("La valeur doit être positive.");
    if (rate && Number(rate) < 0) throw new UserError("Le taux doit être positif.");
    const storedValue = amount ?? quantity ?? rate ?? "";

    const duplicate = await db.recurringElement.findFirst({
      where: {
        organizationId: orgId,
        employeeId,
        itemId: resolved.id,
        OR: [{ endDate: null }, { endDate: { gte: fromIsoDate(input.startDate) } }],
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new UserError(
        `Un élément récurrent « ${resolved.label} » est déjà actif pour ce salarié. Supprimez-le ou mettez une date de fin avant d'en ajouter un autre.`,
      );
    }

    await db.$transaction(async (tx) => {
      const created = await tx.recurringElement.create({
        data: {
          organizationId: orgId,
          employeeId,
          itemId: resolved.id,
          amount,
          quantity,
          rate,
          startDate: fromIsoDate(input.startDate),
          endDate: input.endDate ? fromIsoDate(input.endDate) : null,
        },
      });
      await audit(
        session,
        {
          action: "recurring.create",
          entity: "RecurringElement",
          entityId: created.id,
          summary: `Élément récurrent ${resolved.code} : ${storedValue}.`,
          after: {
            code: resolved.code,
            label: resolved.label,
            amount,
            quantity,
            rate,
            startDate: input.startDate,
            endDate: input.endDate ?? null,
            createdItem: input.mode === "new",
          },
        },
        tx,
      );
    });
    return {
      message:
        input.mode === "new"
          ? `Rubrique ${resolved.code} créée et élément récurrent ajouté.`
          : "Élément récurrent ajouté.",
    };
  });
  if (result?.ok) {
    const session = await requirePermission("employee:write");
    await ensureEmployeeNormalPayslipRecurringLines(session.organizationId, employeeId);
    for (const p of employeeCachePaths(employeeId)) revalidatePath(p);
    for (const p of payrollCachePaths()) revalidatePath(p);
    revalidatePath("/settings/payroll-items");
    revalidatePath("/gestionnaire/parametres/payroll-items");
  }
  return result;
}

export async function removeRecurring(employeeId: string, recurringId: string): Promise<void> {
  const session = await requirePermission("employee:write");
  await requirePermission("employee:salary");
  const row = await db.recurringElement.findFirst({
    where: { id: recurringId, employeeId, organizationId: session.organizationId },
    include: { item: true },
  });
  if (!row) return;
  await db.$transaction(async (tx) => {
    await tx.recurringElement.delete({ where: { id: recurringId } });
    await audit(
      session,
      {
        action: "recurring.delete",
        entity: "RecurringElement",
        entityId: recurringId,
        summary: `Suppression de l'élément récurrent ${row.item.code}.`,
        before: { itemCode: row.item.code, amount: row.amount },
      },
      tx,
    );
  });
  await removeRecurringLinesFromEmployeePayslips(
    session.organizationId,
    employeeId,
    { id: row.item.id, code: row.item.code, label: row.item.label },
    { amount: row.amount, quantity: row.quantity, rate: row.rate },
  );
  for (const p of employeeCachePaths(employeeId)) revalidatePath(p);
  for (const p of payrollCachePaths()) revalidatePath(p);
}
