"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { employeeCachePaths } from "@/lib/auth/app-paths";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { readImportFile, validateRows, type RowError } from "@/lib/employees/import";
import { UserError } from "@/lib/errors";
import { fromIsoDate } from "@/lib/format";

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_ROWS = 2000;

export interface ImportReport {
  mode: "preview" | "import";
  total: number;
  valid: number;
  created: number;
  errors: RowError[];
  unknownHeaders: string[];
  warnings: RowError[];
}

export async function importEmployees(
  _prev: ActionState<ImportReport>,
  formData: FormData,
): Promise<ActionState<ImportReport>> {
  return runAction<ImportReport>(async () => {
    const session = await requirePermission("employee:import");
    const mode = formData.get("mode") === "import" ? "import" : "preview";
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choisissez un fichier .csv, .xlsx ou .pdf.");
    if (file.size > MAX_BYTES) throw new UserError("Fichier trop volumineux (2 Mo maximum).");

    let parsed;
    try {
      parsed = await readImportFile(Buffer.from(await file.arrayBuffer()), file.name);
    } catch (error) {
      throw new UserError(error instanceof Error ? error.message : "Fichier illisible.");
    }
    if (parsed.rows.length === 0) throw new UserError("Aucune ligne de données trouvée.");
    if (parsed.rows.length > MAX_ROWS) throw new UserError(`Trop de lignes (${MAX_ROWS} maximum par import).`);

    const orgId = session.organizationId;
    const existing = new Set(
      (await db.employee.findMany({ where: { organizationId: orgId }, select: { matricule: true } })).map(
        (e) => e.matricule,
      ),
    );
    const { valid, errors, warnings } = validateRows(parsed.rows, existing);

    const needsSalary = valid.some((v) => v.data.salaire_base);
    if (needsSalary && mode === "import") await requirePermission("employee:salary");

    const report: ImportReport = {
      mode,
      total: parsed.rows.length,
      valid: valid.length,
      created: 0,
      errors,
      unknownHeaders: parsed.unknownHeaders,
      warnings,
    };

    if (mode === "preview" || errors.length > 0) {
      return {
        data: report,
        message:
          errors.length > 0
            ? "Des erreurs empêchent l'import : corrigez le fichier puis relancez."
            : "Fichier valide. Vous pouvez lancer l'import.",
      };
    }

    // All-or-nothing import.
    await db.$transaction(
      async (tx) => {
        const positionNames = [...new Set(valid.map((v) => v.data.poste).filter(Boolean))] as string[];
        const departmentNames = [...new Set(valid.map((v) => v.data.service).filter(Boolean))] as string[];
        if (positionNames.length) {
          await tx.position.createMany({
            skipDuplicates: true,
            data: positionNames.map((title) => ({ organizationId: orgId, title })),
          });
        }
        if (departmentNames.length) {
          await tx.department.createMany({
            skipDuplicates: true,
            data: departmentNames.map((name) => ({ organizationId: orgId, name })),
          });
        }
        const [positions, departments] = await Promise.all([
          tx.position.findMany({ where: { organizationId: orgId } }),
          tx.department.findMany({ where: { organizationId: orgId } }),
        ]);
        const positionId = new Map(positions.map((p) => [p.title, p.id]));
        const departmentId = new Map(departments.map((d) => [d.name, d.id]));

        for (const { data } of valid) {
          await tx.employee.create({
            data: {
              organizationId: orgId,
              matricule: data.matricule,
              lastName: data.nom,
              firstName: data.prenoms,
              gender: data.sexe ?? null,
              birthDate: data.date_naissance ? fromIsoDate(data.date_naissance) : null,
              birthPlace: data.lieu_naissance ?? null,
              childrenCount: data.nombre_enfants,
              maritalStatus: data.situation_familiale,
              taxParts: data.parts,
              email: data.email ?? null,
              phone: data.telephone ?? null,
              cnpsNumber: data.cnps ?? null,
              hireDate: fromIsoDate(data.date_embauche),
              positionId: data.poste ? (positionId.get(data.poste) ?? null) : null,
              departmentId: data.service ? (departmentId.get(data.service) ?? null) : null,
              bankName: data.banque ?? null,
              ...(data.salaire_base && data.type_contrat
                ? {
                    contracts: {
                      create: {
                        organizationId: orgId,
                        type: data.type_contrat,
                        startDate: fromIsoDate(data.date_debut_contrat ?? data.date_embauche),
                        endDate: data.date_fin_contrat ? fromIsoDate(data.date_fin_contrat) : null,
                        baseSalary: data.salaire_base,
                        positionId: data.poste ? (positionId.get(data.poste) ?? null) : null,
                      },
                    },
                  }
                : {}),
            },
          });
        }
        await audit(
          session,
          {
            action: "employee.import",
            entity: "Employee",
            summary: `Import de ${valid.length} salarié(s) depuis « ${file.name} ».`,
            after: { file: file.name, count: valid.length },
          },
          tx,
        );
      },
      { timeout: 120_000 },
    );

    for (const p of employeeCachePaths()) revalidatePath(p);
    report.created = valid.length;
    return { data: report, message: `${valid.length} salarié(s) importé(s).` };
  });
}
