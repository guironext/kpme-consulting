"use client";

import { SignOutButton } from "@clerk/nextjs";
import { LogOut } from "lucide-react";
import { cn } from "@/lib/utils";

/** Explicit sign-out control for authenticated sessions (sidebar / mobile). */
export function LogoutButton({
  tone = "sidebar",
  className,
}: {
  tone?: "sidebar" | "light";
  className?: string;
}) {
  return (
    <SignOutButton redirectUrl="/">
      <button
        type="button"
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
          tone === "sidebar" &&
            "w-full px-3 py-2 text-sidebar-foreground hover:bg-sidebar-active focus-visible:outline-white",
          tone === "light" &&
            "h-8 px-3 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-ring",
          className,
        )}
      >
        <LogOut className="size-4 shrink-0" aria-hidden />
        Se déconnecter
      </button>
    </SignOutButton>
  );
}
