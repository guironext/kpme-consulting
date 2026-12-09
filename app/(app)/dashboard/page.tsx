import { redirect } from "next/navigation";
import { homePathFor } from "@/lib/auth/routes";
import { requireSession } from "@/lib/auth/session";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Tableau de bord" };

/** Legacy URL: send each role to its dedicated home. */
export default async function DashboardRedirectPage() {
  const session = await requireSession();
  redirect(homePathFor(session.role));
}
