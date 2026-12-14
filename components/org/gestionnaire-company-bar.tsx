import { CompanySwitcher } from "@/components/org/company-switcher";
import { listUserOrganizations, type AppSession } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

/** Company picker + create for the gestionnaire workspace pages. */
export async function GestionnaireCompanyBar({
  session,
  tone = "light",
  className,
}: {
  session: AppSession;
  tone?: "light" | "dark";
  className?: string;
}) {
  if (session.role !== "PAYROLL_MANAGER" && session.role !== "ADMIN") return null;
  const organizations = await listUserOrganizations();
  if (organizations.length === 0) return null;

  return (
    <div className={cn("flex flex-col gap-1 sm:items-end", className)}>
      <p
        className={cn(
          "text-[11px] font-semibold tracking-[0.12em] uppercase",
          tone === "dark" ? "text-white/55" : "text-[#5b6b64]",
        )}
      >
        Société active
      </p>
      <CompanySwitcher organizations={organizations} currentOrganizationId={session.organizationId} />
    </div>
  );
}
