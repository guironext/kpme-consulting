"use client";

import * as React from "react";
import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import type { ActionState } from "@/lib/actions";
import { Button, type ButtonSize, type ButtonVariant } from "./button";
import { Notice } from "./page";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

/** A single-button form bound to a Server Action; shows the outcome beneath the button. */
export function ActionButton({
  action,
  children,
  variant,
  size,
  confirm,
  className,
}: {
  action: Action;
  children: React.ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Native confirmation prompt shown before submitting. */
  confirm?: string;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      <Button type="submit" variant={variant} size={size} disabled={pending} aria-busy={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
        {children}
      </Button>
      {state && !state.ok ? (
        <Notice tone="danger" className="mt-2">
          {state.error}
        </Notice>
      ) : null}
      {state?.ok && state.message ? (
        <Notice tone="success" className="mt-2">
          {state.message}
        </Notice>
      ) : null}
    </form>
  );
}
