import { redirect } from "next/navigation";
import { homePathFor } from "@/lib/auth/routes";
import { requireSession } from "@/lib/auth/session";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

/** Legacy URL: salariés go to `/employee`; other roles to their own home. */
export default async function MeRedirectPage() {
  const session = await requireSession();
  redirect(session.role === "EMPLOYEE" ? "/employee" : homePathFor(session.role));
}
