"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  CalendarClock,
  FileText,
  LayoutDashboard,
  ScrollText,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  UserRound,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS = {
  admin: ShieldCheck,
  gestionnaire: Wallet,
  hr: Users,
  manager: UserCog,
  dashboard: LayoutDashboard,
  employees: Users,
  payroll: CalendarClock,
  payslips: FileText,
  settings: Settings,
  audit: ScrollText,
  me: UserRound,
  help: BookOpen,
} as const;

export type NavIcon = keyof typeof ICONS;
export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  /** When true, only an exact pathname match counts as active (role homes under nested routes). */
  exact?: boolean;
}

export function Nav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigation principale" className="flex flex-col gap-0.5">
      {items.map(({ href, label, icon, exact }) => {
        const Icon = ICONS[icon];
        const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-active",
              active && "bg-sidebar-active font-medium text-white",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
