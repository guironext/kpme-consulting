"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Building2 } from "lucide-react";
import { switchOrganization } from "@/app/(app)/organizations/actions";
import { CreateCompanyButton } from "@/components/org/create-company-button";
import type { UserOrganization } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export function CompanySwitcher({
  organizations,
  currentOrganizationId,
  className,
}: {
  organizations: UserOrganization[];
  currentOrganizationId: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <label className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-[#dde3e0] bg-white px-2.5 py-1.5 text-sm shadow-sm">
        <Building2 className="size-4 shrink-0 text-[#0b6b4f]" aria-hidden />
        <span className="sr-only">Société active</span>
        <select
          className="max-w-[14rem] truncate bg-transparent text-sm font-medium text-[#14201b] outline-none disabled:opacity-60 sm:max-w-[18rem]"
          value={currentOrganizationId}
          disabled={pending || organizations.length === 0}
          aria-label="Choisir la société"
          onChange={(e) => {
            const next = e.target.value;
            if (!next || next === currentOrganizationId) return;
            startTransition(async () => {
              await switchOrganization(next);
              router.refresh();
            });
          }}
        >
          {organizations.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>

      <CreateCompanyButton />
    </div>
  );
}
