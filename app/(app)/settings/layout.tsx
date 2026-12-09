import { Tabs } from "@/components/layout/tabs";

const TABS = [
  { href: "/settings", label: "Société" },
  { href: "/settings/structure", label: "Structure" },
  { href: "/settings/payroll-items", label: "Plan de paie" },
  { href: "/settings/legal", label: "Paramètres légaux" },
  { href: "/settings/members", label: "Utilisateurs et rôles" },
];

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Tabs items={TABS} />
      {children}
    </>
  );
}
