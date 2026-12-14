import "server-only";
import { put, del } from "@vercel/blob";
import { UserError } from "@/lib/errors";

const IMAGE_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_BYTES = 2 * 1024 * 1024;

function requireBlobToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    throw new UserError(
      "Envoi d'images indisponible : configurez BLOB_READ_WRITE_TOKEN (store Blob Vercel).",
    );
  }
  return token;
}

/** Uploads an image file to Vercel Blob (public URL). */
export async function uploadPublicImage(
  file: File,
  pathnamePrefix = "uploads",
): Promise<{ url: string; pathname: string }> {
  if (!IMAGE_MIME.has(file.type)) {
    throw new UserError("Image invalide : utilisez PNG, JPEG ou WebP.");
  }
  if (file.size > MAX_BYTES) {
    throw new UserError("Image trop volumineuse (max. 2 Mo).");
  }

  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(0, 80) || "image";
  const pathname = `${pathnamePrefix}/${Date.now()}-${safeName}`;
  const blob = await put(pathname, file, {
    access: "public",
    token: requireBlobToken(),
    contentType: file.type,
  });

  return { url: blob.url, pathname: blob.pathname };
}

/** Deletes a previously uploaded Blob by pathname or URL path. */
export async function deleteBlobImage(pathname: string): Promise<void> {
  await del(pathname, { token: requireBlobToken() });
}
