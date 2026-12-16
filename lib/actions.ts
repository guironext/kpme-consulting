import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { ForbiddenError, UnauthenticatedError, UserError } from "@/lib/errors";

export type ActionState<T = undefined> =
  | { ok: true; message?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string[]> }
  | null;

/** Wraps a Server Action body: validation / permission / unexpected errors become a state. */
export async function runAction<T = undefined>(
  fn: () => Promise<{ message?: string; data?: T } | void>,
): Promise<ActionState<T>> {
  try {
    const result = await fn();
    return { ok: true, ...(result ?? {}) };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ZodError) {
      const fieldErrors: Record<string, string[]> = {};
      for (const issue of error.issues) {
        const key = issue.path.join(".") || "_";
        (fieldErrors[key] ??= []).push(issue.message);
      }
      return { ok: false, error: "Veuillez corriger les champs signalés.", fieldErrors };
    }
    if (error instanceof ForbiddenError || error instanceof UnauthenticatedError) {
      return { ok: false, error: error.message };
    }
    if (error instanceof UserError) return { ok: false, error: error.message };
    console.error("[action]", error);
    // In local/dev, surface the real message so we can fix without guessing.
    if (process.env.NODE_ENV !== "production" && error instanceof Error && error.message) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Une erreur inattendue est survenue. Réessayez." };
  }
}

