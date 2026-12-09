import { z } from "zod";

/** FormData → plain object; empty strings become `undefined`. */
export function formObject(formData: FormData): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    out[key] = trimmed === "" ? undefined : trimmed;
  }
  return out;
}

export const isoDate = z
  .string({ message: "Date requise." })
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide.")
  .refine((s) => !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime()), "Date invalide.");

export const optionalIsoDate = isoDate.optional();

/** "300 000", "300000,50" → "300000.50" */
export const moneyString = z
  .string({ message: "Montant requis." })
  .transform((s) => s.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."))
  .pipe(z.string().regex(/^-?\d+(\.\d+)?$/, "Montant invalide."));

export const positiveMoney = moneyString.refine((s) => Number(s) >= 0, "Le montant doit être positif.");

export const optionalText = (max = 200) => z.string().trim().max(max, `${max} caractères maximum.`).optional();

export const requiredText = (label: string, max = 120) =>
  z
    .string({ message: `${label} requis.` })
    .trim()
    .min(1, `${label} requis.`)
    .max(max, `${max} caractères maximum.`);
