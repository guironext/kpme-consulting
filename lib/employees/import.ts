import "server-only";
import { Readable } from "node:stream";
import ExcelJS from "exceljs";
import { z } from "zod";
import { isoDate, moneyString } from "@/lib/validation/common";

/** Columns accepted in the import file (French headers, accents/case/spaces ignored). */
export const IMPORT_COLUMNS = [
  { key: "matricule", label: "matricule", required: true, example: "E001" },
  { key: "nom", label: "nom", required: true, example: "KOUASSI" },
  { key: "prenoms", label: "prenoms", required: true, example: "Aya" },
  { key: "sexe", label: "sexe", required: false, example: "F" },
  { key: "date_naissance", label: "date_naissance", required: false, example: "1990-05-14" },
  { key: "lieu_naissance", label: "lieu_naissance", required: false, example: "Abidjan" },
  { key: "situation_familiale", label: "situation_familiale", required: false, example: "MARIE" },
  { key: "nombre_enfants", label: "nombre_enfants", required: false, example: "2" },
  { key: "parts", label: "parts", required: false, example: "2.5" },
  { key: "email", label: "email", required: false, example: "aya@exemple.ci" },
  { key: "telephone", label: "telephone", required: false, example: "0102030405" },
  { key: "cnps", label: "cnps", required: false, example: "1234567" },
  { key: "date_embauche", label: "date_embauche", required: true, example: "2022-03-01" },
  { key: "poste", label: "poste", required: false, example: "Comptable" },
  { key: "service", label: "service", required: false, example: "Finance" },
  { key: "type_contrat", label: "type_contrat", required: false, example: "CDI" },
  { key: "date_debut_contrat", label: "date_debut_contrat", required: false, example: "2022-03-01" },
  { key: "date_fin_contrat", label: "date_fin_contrat", required: false, example: "" },
  { key: "salaire_base", label: "salaire_base", required: false, example: "350000" },
  { key: "banque", label: "banque", required: false, example: "SGBCI" },
] as const;

type ColumnKey = (typeof IMPORT_COLUMNS)[number]["key"];

const HEADER_ALIASES: Record<string, ColumnKey> = {
  matricule: "matricule",
  nom: "nom",
  prenom: "prenoms",
  prenoms: "prenoms",
  sexe: "sexe",
  datenaissance: "date_naissance",
  naissance: "date_naissance",
  lieunaissance: "lieu_naissance",
  nombreenfants: "nombre_enfants",
  enfants: "nombre_enfants",
  situationfamiliale: "situation_familiale",
  situation: "situation_familiale",
  parts: "parts",
  nombredeparts: "parts",
  email: "email",
  mail: "email",
  telephone: "telephone",
  tel: "telephone",
  cnps: "cnps",
  numerocnps: "cnps",
  dateembauche: "date_embauche",
  embauche: "date_embauche",
  poste: "poste",
  service: "service",
  departement: "service",
  typecontrat: "type_contrat",
  contrat: "type_contrat",
  datedebutcontrat: "date_debut_contrat",
  datefincontrat: "date_fin_contrat",
  salairebase: "salaire_base",
  salaire: "salaire_base",
  banque: "banque",
};

function normalizeHeader(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function cellToString(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("result" in value && value.result !== undefined) return cellToString(value.result as ExcelJS.CellValue);
    if ("text" in value && typeof value.text === "string") return value.text.trim();
    if ("richText" in value) return value.richText.map((r) => r.text).join("").trim();
    return "";
  }
  return String(value).trim();
}

export interface RawRow {
  /** 1-based line number in the file (header = 1). */
  line: number;
  values: Partial<Record<ColumnKey, string>>;
}

export async function readImportFile(buffer: Buffer, filename: string): Promise<{ rows: RawRow[]; unknownHeaders: string[] }> {
  const workbook = new ExcelJS.Workbook();
  const lower = filename.toLowerCase();
  if (lower.endsWith(".xlsx")) {
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  } else if (lower.endsWith(".csv")) {
    const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
    const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
    const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
    await workbook.csv.read(Readable.from([text]), { parserOptions: { delimiter } });
  } else if (lower.endsWith(".pdf")) {
    const { readEmployeePdf } = await import("@/lib/employees/pdf-import");
    return readEmployeePdf(buffer);
  } else {
    throw new Error("Format non supporté : utilisez un fichier .csv, .xlsx ou .pdf.");
  }

  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error("Le fichier est vide.");

  const headerRow = sheet.getRow(1);
  const columnIndex = new Map<number, ColumnKey>();
  const unknownHeaders: string[] = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, col) => {
    const raw = cellToString(cell.value);
    const key = HEADER_ALIASES[normalizeHeader(raw)];
    if (key) columnIndex.set(col, key);
    else if (raw) unknownHeaders.push(raw);
  });

  const rows: RawRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, line) => {
    if (line === 1) return;
    const values: RawRow["values"] = {};
    for (const [col, key] of columnIndex) values[key] = cellToString(row.getCell(col).value);
    if (Object.values(values).every((v) => !v)) return;
    rows.push({ line, values });
  });
  return { rows, unknownHeaders };
}

/** Accepts `YYYY-MM-DD`, `DD/MM/YYYY`, or `M/D/YYYY` when the day is above 12. */
function normalizeDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const parts = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!parts) return value.slice(0, 10);
  const first = Number(parts[1]);
  const second = Number(parts[2]);
  const monthFirst = first <= 12 && second > 12;
  const day = monthFirst ? second : first;
  const month = monthFirst ? first : second;
  return `${parts[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeEmail(value: string | undefined): string | undefined {
  if (!value) return undefined;
  return value.replace(/@([a-z0-9-]+),([a-z]{2,})$/i, "@$1.$2");
}

const MARITAL: Record<string, "SINGLE" | "MARRIED" | "DIVORCED" | "WIDOWED"> = {
  celibataire: "SINGLE",
  single: "SINGLE",
  marie: "MARRIED",
  mariee: "MARRIED",
  married: "MARRIED",
  divorce: "DIVORCED",
  divorcee: "DIVORCED",
  veuf: "WIDOWED",
  veuve: "WIDOWED",
};

const rowSchema = z.object({
  matricule: z.string().trim().min(1, "Matricule requis.").max(30),
  nom: z.string().trim().min(1, "Nom requis.").max(120),
  prenoms: z.string().trim().min(1, "Prénoms requis.").max(120),
  sexe: z
    .string()
    .optional()
    .transform((s) => (s ? s.trim().toUpperCase().charAt(0) : undefined))
    .pipe(z.enum(["M", "F"]).optional()),
  date_naissance: isoDate.optional(),
  lieu_naissance: z.string().max(120).optional(),
  nombre_enfants: z
    .string()
    .optional()
    .transform((s) => (s ? Number(s) : 0))
    .pipe(z.number().int().min(0).max(20)),
  situation_familiale: z
    .string()
    .optional()
    .transform((s, ctx) => {
      if (!s) return "SINGLE" as const;
      const key = normalizeHeader(s);
      const value = MARITAL[key];
      if (!value) {
        ctx.addIssue({ code: "custom", message: "Situation familiale inconnue (CELIBATAIRE, MARIE, DIVORCE, VEUF)." });
        return z.NEVER;
      }
      return value;
    }),
  parts: z
    .string()
    .optional()
    .transform((s) => (s ? s.replace(",", ".") : "1"))
    .pipe(z.string().regex(/^\d(\.[05])?$/, "Parts invalides.")),
  email: z.email("E-mail invalide.").optional(),
  telephone: z.string().max(40).optional(),
  cnps: z.string().max(40).optional(),
  date_embauche: isoDate,
  poste: z.string().max(120).optional(),
  service: z.string().max(120).optional(),
  type_contrat: z
    .string()
    .optional()
    .transform((s) => (s ? s.trim().toUpperCase() : undefined))
    .pipe(z.enum(["CDI", "CDD", "STAGE", "JOURNALIER"]).optional()),
  date_debut_contrat: isoDate.optional(),
  date_fin_contrat: isoDate.optional(),
  salaire_base: moneyString.optional(),
  banque: z.string().max(80).optional(),
});

export type ValidEmployeeRow = z.output<typeof rowSchema>;

export interface RowError {
  line: number;
  message: string;
}

export function validateRows(rows: RawRow[], existingMatricules: Set<string>) {
  const valid: Array<{ line: number; data: ValidEmployeeRow }> = [];
  const errors: RowError[] = [];
  const warnings: RowError[] = [];
  const seen = new Map<string, number>();

  for (const { line, values } of rows) {
    const cleaned = Object.fromEntries(
      Object.entries(values).map(([k, v]) => [k, v === "" ? undefined : v]),
    ) as Record<string, string | undefined>;
    cleaned.date_naissance = normalizeDate(cleaned.date_naissance);
    cleaned.date_embauche = normalizeDate(cleaned.date_embauche);
    cleaned.date_debut_contrat = normalizeDate(cleaned.date_debut_contrat);
    cleaned.date_fin_contrat = normalizeDate(cleaned.date_fin_contrat);
    const email = normalizeEmail(cleaned.email);
    if (cleaned.email && email && email !== cleaned.email) {
      warnings.push({ line, message: `e-mail corrigé : ${cleaned.email} → ${email}.` });
    }
    cleaned.email = email;

    const parsed = rowSchema.safeParse(cleaned);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push({ line, message: `${issue.path.join(".") || "ligne"} : ${issue.message}` });
      }
      continue;
    }
    const data = parsed.data;
    if (existingMatricules.has(data.matricule)) {
      errors.push({ line, message: `matricule ${data.matricule} : existe déjà dans l'organisation.` });
      continue;
    }
    const firstLine = seen.get(data.matricule);
    if (firstLine) {
      errors.push({ line, message: `matricule ${data.matricule} : doublon avec la ligne ${firstLine}.` });
      continue;
    }
    if (data.salaire_base && !data.type_contrat) {
      errors.push({ line, message: "type_contrat requis lorsque salaire_base est renseigné." });
      continue;
    }
    if (data.type_contrat === "CDD" && !data.date_fin_contrat) {
      warnings.push({ line, message: `CDD de ${data.matricule} sans date de fin.` });
    }
    if (data.salaire_base && Number(data.salaire_base) < 75_000) {
      errors.push({
        line,
        message: `salaire de base ${data.salaire_base} inférieur au SMIG (75 000). Corrigez le montant avant d'importer.`,
      });
      continue;
    }
    seen.set(data.matricule, line);
    valid.push({ line, data });
  }
  return { valid, errors, warnings };
}
