import { pathsFor } from "@/lib/auth/app-paths";
import { requireSession } from "@/lib/auth/session";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { homePathFor } from "@/lib/auth/routes";
import { LogoutButton } from "./logout-button";
import { Nav, type NavItem } from "./nav";
import { UserMenu } from "./user-menu";

/** Static product mark — plain img avoids next/image preload issues inside streamed Suspense chrome. */
function BrandMark({ className }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- local static asset in Suspense-streamed shell
    <img src="/nova-paie-logo.png" alt="Nova Paie" width={2207} height={1008} className={className} />
  );
}

function navItemsFor(session: Awaited<ReturnType<typeof requireSession>>): NavItem[] {
  const has = (p: Parameters<typeof session.permissions.has>[0]) => session.permissions.has(p);
  const home = homePathFor(session.role);
  const paths = pathsFor(session.role);
  const items: NavItem[] = [];

  if (session.role === "ADMIN") items.push({ href: "/admin", label: "Administration", icon: "admin", exact: true });
  if (session.role === "PAYROLL_MANAGER") {
    items.push({ href: "/gestionnaire", label: "Espace gestionnaire", icon: "gestionnaire", exact: true });
  }
  if (session.role === "HR_MANAGER") items.push({ href: "/responsablerh", label: "Espace RH", icon: "hr", exact: true });
  if (session.role === "MANAGER") items.push({ href: "/manager", label: "Espace manager", icon: "manager", exact: true });
  if (session.role === "EMPLOYEE") items.push({ href: "/employee", label: "Mes bulletins", icon: "me", exact: true });

  // Avoid duplicating the role home as "Tableau de bord".
  if (home !== "/admin" && home !== "/gestionnaire" && home !== "/responsablerh" && home !== "/manager" && home !== "/employee") {
    items.push({ href: home, label: "Accueil", icon: "dashboard" });
  }

  if (has("employee:read") || has("employee:read:team")) {
    items.push({
      href: paths.employees,
      label: session.role === "MANAGER" ? "Mon équipe" : "Salariés",
      icon: "employees",
    });
  }
  if (has("payroll:read")) items.push({ href: paths.payroll, label: "Cycle de paie", icon: "payroll" });
  if (session.role === "PAYROLL_MANAGER") {
    items.push({ href: paths.payslips, label: "Bulletin de salaire", icon: "payslips" });
  }
  if (has("settings:read")) items.push({ href: paths.settings, label: "Paramètres", icon: "settings" });
  if (has("audit:read")) items.push({ href: paths.audit, label: "Journal d'audit", icon: "audit" });
  if (session.employeeId && session.role !== "EMPLOYEE") {
    items.push({ href: paths.me, label: "Mes bulletins", icon: "me" });
  }
  return items;
}

/** Desktop sidebar: session-bound, streams independently of the page. */
export async function AppSidebar() {
  const session = await requireSession();
  const items = navItemsFor(session);

  return (
    <aside className="no-print sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-6 bg-sidebar p-4 md:flex">
      <div className="px-1 pt-1">
        <BrandMark className="h-9 w-auto rounded-md bg-white px-2 py-1" />
      </div>
      <Nav items={items} />
      <div className="mt-auto flex flex-col gap-3 text-sidebar-foreground">
        <p className="truncate px-1 text-xs text-sidebar-muted" title={session.organizationName}>
          {session.organizationName}
        </p>
        <div className="flex items-center gap-3 px-1">
          <UserMenu />
          <div className="min-w-0 text-xs">
            <p className="truncate font-medium text-white">{session.displayName}</p>
            <p className="text-sidebar-muted">{ROLE_LABELS[session.role]}</p>
          </div>
        </div>
        <LogoutButton tone="sidebar" />
      </div>
    </aside>
  );
}

/** Mobile header + nav: session-bound, streams independently of the page. */
export async function AppMobileChrome() {
  const session = await requireSession();
  const items = navItemsFor(session);

  return (
    <>
      <header className="no-print flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 md:hidden">
        <BrandMark className="h-8 w-auto" />
        <div className="flex items-center gap-1.5">
          <span className="max-w-[30vw] truncate text-xs text-muted-foreground">{session.organizationName}</span>
          <UserMenu />
          <LogoutButton tone="light" />
        </div>
      </header>
      <nav aria-label="Navigation mobile" className="no-print flex gap-1 overflow-x-auto border-b border-border bg-card px-2 py-1.5 md:hidden">
        {items.map((i) => (
          <a key={i.href} href={i.href} className="rounded-md px-3 py-1.5 text-sm whitespace-nowrap hover:bg-accent">
            {i.label}
          </a>
        ))}
      </nav>
    </>
  );
}

export function SidebarSkeleton() {
  return <div aria-hidden className="hidden w-60 shrink-0 bg-sidebar md:block" />;
}

export function MobileChromeSkeleton() {
  return (
    <div aria-hidden className="border-b border-border bg-card px-4 py-3 md:hidden">
      <div className="h-5 w-28 animate-pulse rounded bg-muted" />
    </div>
  );
}

/**
 * Compatibility wrapper for older imports of `AppShell`.
 * Prefer `AppSidebar` + `AppMobileChrome` as siblings of `{children}` (see `app/(app)/layout.tsx`).
 */
export async function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <AppSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppMobileChrome />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
