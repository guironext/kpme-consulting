import "server-only";
import { UserError } from "@/lib/errors";

export const LOGO_MAX_BYTES = 1 * 1024 * 1024;
export const LOGO_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

/** Reads an optional company-logo file from a multipart form. */
export async function readLogoUpload(formData: FormData): Promise<{ mimeType: string; bytes: Buffer } | null> {
  const entry = formData.get("logo");
  if (!(entry instanceof File) || entry.size === 0) return null;
  if (!LOGO_MIME_TYPES.has(entry.type)) {
    throw new UserError("Logo invalide : utilisez un fichier PNG, JPEG ou WebP.");
  }
  if (entry.size > LOGO_MAX_BYTES) {
    throw new UserError("Logo trop volumineux (max. 1 Mo).");
  }
  const bytes = Buffer.from(await entry.arrayBuffer());
  return { mimeType: entry.type, bytes };
}
