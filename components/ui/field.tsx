"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Label } from "./form";

export const FieldErrorsContext = React.createContext<Record<string, string[]>>({});

/** Label + control + hint + error. The error comes from the surrounding `ActionForm`. */
export function Field({
  label,
  name,
  id,
  hint,
  className,
  children,
}: {
  label: string;
  /** Form field name (used to look up validation errors). */
  name: string;
  /** Control `id`; defaults to `name`. Set it when a page has several forms sharing field names. */
  id?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  const errors = React.useContext(FieldErrorsContext)[name];
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id ?? name}>{label}</Label>
      {children}
      {hint && !errors?.length ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {errors?.length ? (
        <p role="alert" className="text-xs text-destructive">
          {errors.join(" ")}
        </p>
      ) : null}
    </div>
  );
}
