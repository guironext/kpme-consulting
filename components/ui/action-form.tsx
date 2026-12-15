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
  resetOnSuccess = false,
  onSuccess,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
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
  const fieldErrorList = Object.entries(fieldErrors).flatMap(([field, messages]) =>
    messages.map((message) => ({ field, message })),
  );
  return (
    <FieldErrorsContext.Provider value={fieldErrors}>
      <form ref={formRef} action={formAction} className={className}>
        {state && !state.ok ? (
          <Notice tone="danger" className="mb-4">
            <p>{state.error}</p>
            {fieldErrorList.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-4 text-sm">
                {fieldErrorList.map(({ field, message }) => (
                  <li key={`${field}:${message}`}>
                    <span className="font-medium">{field}</span> — {message}
                  </li>
                ))}
              </ul>
            ) : null}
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
