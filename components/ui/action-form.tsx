"use client";

import * as React from "react";
import { useActionState } from "react";
import type { ActionState } from "@/lib/actions";
import { FieldErrorsContext } from "./field";
import { Notice } from "./page";

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

/** Form bound to a Server Action returning an `ActionState`; feeds `Field` with validation errors. */
export function ActionForm({
  action,
  children,
  className,
  id,
  resetOnSuccess = false,
  onSuccess,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  id?: string;
  resetOnSuccess?: boolean;
  onSuccess?: () => void;
}) {
  const formRef = React.useRef<HTMLFormElement>(null);
  const [state, formAction] = useActionState<ActionState, FormData>(async (prev, formData) => {
    const next = await action(prev, formData);
    if (next?.ok) {
      if (resetOnSuccess) formRef.current?.reset();
      onSuccess?.();
    }
    return next;
  }, null);
  const fieldErrors = state && !state.ok ? (state.fieldErrors ?? {}) : {};
  return (
    <FieldErrorsContext.Provider value={fieldErrors}>
      <form id={id} ref={formRef} action={formAction} className={className}>
        {state && !state.ok ? (
          <Notice tone="danger" className="mb-4">
            {state.error}
          </Notice>
        ) : null}
        {state?.ok && state.message ? (
          <Notice tone="success" className="mb-4">
            {state.message}
          </Notice>
        ) : null}
        {children}
      </form>
    </FieldErrorsContext.Provider>
  );
}
