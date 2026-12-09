import "server-only";
import { redirect } from "next/navigation";
import type { RoleName } from "@/lib/auth/permissions";
import { homePathFor } from "@/lib/auth/routes";
import { requireSession, type AppSession } from "@/lib/auth/session";

/** Ensures the signed-in user has exactly `role`, otherwise sends them to their own home. */
export async function requireRoleHome(role: RoleName): Promise<AppSession> {
  const session = await requireSession();
  if (session.role !== role) redirect(homePathFor(session.role));
  return session;
}
