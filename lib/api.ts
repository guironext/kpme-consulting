import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ForbiddenError, UnauthenticatedError, UserError } from "@/lib/errors";

/** Maps domain errors to HTTP responses for Route Handlers (401 = not signed in, 403 = no permission). */
export async function handleRoute(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof UnauthenticatedError) return new Response("Non authentifié.", { status: 401 });
    if (error instanceof ForbiddenError) return new Response("Accès refusé.", { status: 403 });
    if (error instanceof UserError) return new Response(error.message, { status: 400 });
    unstable_rethrow(error); // let Next.js handle its own control-flow / prerender signals
    console.error("[route]", error);
    return new Response("Erreur interne.", { status: 500 });
  }
}

export function fileResponse(body: Uint8Array | ArrayBuffer, contentType: string, filename: string, inline = false) {
  return new Response(body as BodyInit, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

export function safeFilename(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "_");
}
