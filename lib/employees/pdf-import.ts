import "server-only";
import { extractText } from "unpdf";
import type { RawRow } from "@/lib/employees/import";

const CONTRACTS = new Set(["CDI", "CDD", "STAGE", "JOURNALIER"]);
const STATUSES = new Set(["ACTIVE", "SUSPENDED", "LEFT", "ACTIF", "SUSPENDU", "SORTI"]);
const MARITAL = new Set(["celibataire", "marie", "mariee", "divorce", "divorcee", "veuf", "veuve"]);

function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function linesOf(page: string): string[] {
  return page
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function sectionOf(line: string): "identity" | "hire" | "contact" | "pay" | null {
  const key = fold(line);
  if (key.includes("matricule") && key.includes("nom")) return "identity";
  if (key.includes("datedembauche") && key.includes("poste")) return "hire";
  if (key.includes("cnps") && key.includes("mail")) return "contact";
  if (key.includes("salaire") && key.includes("naissance")) return "pay";
  return null;
}

function parseIdentity(line: string): RawRow["values"] {
  const tokens = line.split(" ");
  if (tokens.length < 3) throw new Error(`Ligne identité illisible : ${line}`);
  if (STATUSES.has(tokens[tokens.length - 1]!.toUpperCase())) tokens.pop();
  const matricule = tokens.shift()!;
  const nom = tokens.shift()!;
  const prenoms = tokens.join(" ");
  if (!prenoms) throw new Error(`Prénoms manquants pour ${matricule}.`);
  return { matricule, nom, prenoms };
}

function parseHire(line: string): RawRow["values"] {
  const tokens = line.split(" ");
  if (tokens.length < 4) throw new Error(`Ligne emploi illisible : ${line}`);
  const date_embauche = tokens.shift()!;
  const parts = tokens.pop()!;
  const service = tokens.pop()!;
  const poste = tokens.join(" ");
  if (!poste) throw new Error(`Poste manquant sur la ligne : ${line}`);
  return { date_embauche, poste, service, parts, date_debut_contrat: date_embauche };
}

function parseContact(line: string): RawRow["values"] {
  const tokens = line.split(" ");
  if (tokens.length < 4) throw new Error(`Ligne contact illisible : ${line}`);
  const type_contrat = tokens.pop()!.toUpperCase();
  if (!CONTRACTS.has(type_contrat)) throw new Error(`Contrat inconnu sur la ligne : ${line}`);
  const telephone = tokens.pop()!;
  const cnps = tokens.shift()!;
  const email = tokens.join(" ");
  return { cnps, email, telephone, type_contrat };
}

function parsePay(line: string): RawRow["values"] {
  const tokens = line.split(" ");
  if (tokens.length < 4) throw new Error(`Ligne salaire illisible : ${line}`);
  const salaire_base = tokens.shift()!;
  const date_naissance = tokens.shift()!;
  const nombre_enfants = tokens.pop()!;
  const situation = tokens.pop()!;
  if (!MARITAL.has(fold(situation))) throw new Error(`Situation familiale illisible : ${line}`);
  const lieu_naissance = tokens.join(" ");
  return {
    salaire_base,
    date_naissance,
    situation_familiale: situation,
    nombre_enfants,
    ...(lieu_naissance ? { lieu_naissance } : {}),
  };
}

/** Reads a text PDF whose columns are split across pages, one employee per line. */
export async function readEmployeePdf(buffer: Buffer): Promise<{ rows: RawRow[]; unknownHeaders: string[] }> {
  const extracted = await extractText(new Uint8Array(buffer), { mergePages: false });
  const pages = Array.isArray(extracted.text) ? extracted.text : [extracted.text];
  const sections: Record<"identity" | "hire" | "contact" | "pay", string[]> = {
    identity: [],
    hire: [],
    contact: [],
    pay: [],
  };

  for (const page of pages) {
    let current: keyof typeof sections | null = null;
    for (const line of linesOf(page)) {
      const header = sectionOf(line);
      if (header) {
        current = header;
        continue;
      }
      if (fold(line).startsWith("numerocnps")) continue;
      if (!current) continue;
      sections[current].push(line);
    }
  }

  const count = sections.identity.length;
  if (count === 0) {
    throw new Error("Ce PDF ne contient pas de liste de salariés (matricule, nom, prénoms).");
  }
  for (const [name, rows] of Object.entries(sections)) {
    if (rows.length !== count) {
      throw new Error(
        `Le PDF est incomplet : ${count} salarié(s) dans la première liste, ${rows.length} dans la partie « ${name} ».`,
      );
    }
  }

  const rows: RawRow[] = sections.identity.map((line, index) => ({
    line: index + 2,
    values: {
      ...parseIdentity(line),
      ...parseHire(sections.hire[index]!),
      ...parseContact(sections.contact[index]!),
      ...parsePay(sections.pay[index]!),
    },
  }));
  return { rows, unknownHeaders: [] };
}
