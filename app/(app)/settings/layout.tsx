import { Suspense } from "react";
import { io } from "next/cache";
import { Tabs } from "@/components/layout/tabs";
import { GestionnaireCompanyBar } from "@/components/org/gestionnaire-company-bar";
import { pathsFor } from "@/lib/auth/app-paths";
import { listUserOrganizations, requireSession } from "@/lib/auth/session";

export const instant = false;

/**
 * Auth + Clerk can call Web Crypto during prerender. `await io()` keeps this
 * layout on the request; the parent app layout already wraps children in Suspense,
 * and this inner boundary covers the settings chrome.
 */
async function SettingsChrome() {
  await io();
  const session = await requireSession();
  const base = pathsFor(session.role).settings;
  const canManageMembers = session.permissions.has("members:manage");
  const organizations =
    session.role === "PAYROLL_MANAGER" || session.role === "ADMIN"
      ? await listUserOrganizations()
      : [];
  const tabs = [
    { href: base, label: "Société" },
    { href: `${base}/structure`, label: "Structure" },
    { href: `${base}/payroll-items`, label: "Plan de paie" },
    { href: `${base}/legal`, label: "Paramètres légaux" },
    ...(canManageMembers ? [{ href: `${base}/members`, label: "Utilisateurs et rôles" }] : []),
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Paramètres de <span className="font-medium text-foreground">{session.organizationName}</span>
          {organizations.length > 1 ? " — chaque société a ses propres réglages." : null}
        </p>
        {organizations.length > 0 ? <GestionnaireCompanyBar session={session} /> : null}
      </div>
      <Tabs items={tabs} />
    </>
  );
}

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Suspense
        fallback={
          <div className="mb-6 h-16 animate-pulse rounded-lg bg-muted/40" aria-busy="true" />
        }
      >
        <SettingsChrome />
      </Suspense>
      {children}
    </>
  );
}
