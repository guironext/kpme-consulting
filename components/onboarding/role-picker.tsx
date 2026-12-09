"use client";

import {
  ONBOARDING_ROLES,
  PAYROLL_MANAGER_ABILITIES,
  ROLE_LABELS,
  type OnboardingRole,
} from "@/lib/auth/permissions";
import { cn } from "@/lib/utils";

export function RolePicker({ defaultValue = "PAYROLL_MANAGER" }: { defaultValue?: OnboardingRole }) {
  const role = ONBOARDING_ROLES.includes(defaultValue) ? defaultValue : ONBOARDING_ROLES[0];

  return (
    <fieldset>
      <legend className="sr-only">Rôle souhaité</legend>
      <input type="hidden" name="role" value={role} />
      <div
        className={cn(
          "rounded-xl border border-brand-orange bg-brand-orange-soft/60 px-4 py-3 ring-1 ring-brand-orange/30",
        )}
        aria-current="true"
      >
        <p className="text-sm font-semibold text-foreground">{ROLE_LABELS[role]}</p>
        <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
          {PAYROLL_MANAGER_ABILITIES.map((ability) => (
            <li key={ability} className="flex gap-2">
              <span aria-hidden className="mt-1.5 size-1 shrink-0 rounded-full bg-brand-orange" />
              <span>{ability}</span>
            </li>
          ))}
        </ul>
      </div>
    </fieldset>
  );
}
