import { redirect } from "next/navigation";
import { pathsFor } from "@/lib/auth/app-paths";
import { requirePagePermission } from "@/lib/auth/session";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Nouveau salarié" };

export default async function NewEmployeePage() {
  const session = await requirePagePermission("employee:write");
  redirect(`${pathsFor(session.role).employees}?nouveau=1`);
}
