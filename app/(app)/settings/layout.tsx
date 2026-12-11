import { Tabs } from "@/components/layout/tabs";
import { pathsFor } from "@/lib/auth/app-paths";
import { requireSession } from "@/lib/auth/session";

export default async function SettingsLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  const base = pathsFor(session.role).settings;
  const tabs = [
    { href: base, label: "Société" },
    { href: `${base}/structure`, label: "Structure" },
    { href: `${base}/payroll-items`, label: "Plan de paie" },
    { href: `${base}/legal`, label: "Paramètres légaux" },
    { href: `${base}/members`, label: "Utilisateurs et rôles" },
  ];

  return (
    <>
      <Tabs items={tabs} />
      {children}
    </>
  );
}
