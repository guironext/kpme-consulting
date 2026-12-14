import "server-only";
import { cookies } from "next/headers";

/** Cookie remembering which company the signed-in user is working on. */
export const ACTIVE_ORG_COOKIE = "np_active_org";

export async function readActiveOrgCookie(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(ACTIVE_ORG_COOKIE)?.value ?? null;
}

export async function writeActiveOrgCookie(organizationId: string): Promise<void> {
  const jar = await cookies();
  jar.set(ACTIVE_ORG_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 400,
  });
}
