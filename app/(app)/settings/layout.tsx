import { Tabs } from "@/components/layout/tabs";
import { GestionnaireCompanyBar } from "@/components/org/gestionnaire-company-bar";
import { pathsFor } from "@/lib/auth/app-paths";
import { listUserOrganizations, requireSession } from "@/lib/auth/session";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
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
      {children}
    </>
  );
}
