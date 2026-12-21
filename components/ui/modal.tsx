"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Accessible modal dialog. Focus moves to the panel on open; Escape and backdrop close it.
 * Pass a flex column as `children` when you need a sticky footer inside a form.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  className,
  bodyClassName,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  /** Defaults to a scrollable body. Use `flex min-h-0 flex-1 flex-col p-0` for custom internal scroll. */
  bodyClassName?: string;
}) {
  const panelRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div className="theme-light fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Fermer"
        className="absolute inset-0 bg-[#0c1512]/50 backdrop-blur-[3px] transition-opacity"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        aria-describedby={description ? "modal-desc" : undefined}
        tabIndex={-1}
        className={cn(
          "relative z-10 flex max-h-[min(92vh,880px)] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#e8ecea] bg-white shadow-[0_24px_80px_-24px_rgba(12,21,18,0.55)] outline-none sm:rounded-2xl",
          className,
        )}
      >
        <div aria-hidden className="h-1 shrink-0 bg-linear-to-r from-[#c2410c] via-[#0b6b4f] to-[#c2410c]" />

        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[#eef1ef] bg-white px-5 py-4 sm:px-6">
          <div className="min-w-0 pt-0.5">
            <h2 id="modal-title" className="text-lg font-bold tracking-tight text-[#14201b] sm:text-xl">
              {title}
            </h2>
            {description ? (
              <p id="modal-desc" className="mt-1 max-w-xl text-sm leading-relaxed text-[#5b6b64]">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-xl text-[#5b6b64] transition-colors hover:bg-[#f3f5f4] hover:text-[#14201b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b6b4f]"
          >
            <X className="size-4" aria-hidden />
            <span className="sr-only">Fermer</span>
          </button>
        </header>

        <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#fafbfa] px-5 py-5 sm:px-6 sm:py-6", bodyClassName)}>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}
