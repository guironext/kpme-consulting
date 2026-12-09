import { redirect } from "next/navigation";
import { homePathFor } from "@/lib/auth/routes";
import { requireSession } from "@/lib/auth/session";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Accueil" };

/**
 * Entry point after sign-in: sends each validated user to the page of their role
 * (and, through `requireSession`, anyone without validated access to /onboarding).
 */
export default async function HomeRedirectPage() {
  const session = await requireSession();
  redirect(homePathFor(session.role));
}
