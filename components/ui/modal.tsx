"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Accessible modal dialog, portaled to `document.body` so parent overflow/transforms
 * (e.g. page animations) cannot clip or misposition it.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  className,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  React.useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const frame = window.requestAnimationFrame(() => panelRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div className="theme-light fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-6">
      <button
        type="button"
        aria-label="Fermer"
        className="absolute inset-0 bg-[#0f1f1a]/55 backdrop-blur-[2px]"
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
          "relative z-10 flex max-h-[min(92vh,880px)] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-[#e5ebe8] bg-white shadow-[0_28px_80px_-24px_rgba(15,31,26,0.55)] outline-none sm:rounded-2xl",
          className,
        )}
      >
        <div aria-hidden className="h-1 shrink-0 bg-linear-to-r from-[#c2410c] via-[#0b6b4f] to-[#c2410c]" />
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-[#eef1ef] px-5 pt-5 pb-4 sm:px-7 sm:pt-6">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-[0.16em] text-[#c2410c] uppercase">Nova-Paie</p>
            <h2 id="modal-title" className="mt-1 text-xl font-bold tracking-tight text-[#14201b]">
              {title}
            </h2>
            {description ? (
              <p id="modal-desc" className="mt-1.5 max-w-md text-sm leading-relaxed text-[#5b6b64]">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-[#e8ecea] text-[#5b6b64] transition-colors hover:border-[#0b6b4f]/30 hover:bg-[#f7faf8] hover:text-[#0b6b4f] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0b6b4f]"
          >
            <X className="size-4" aria-hidden />
            <span className="sr-only">Fermer</span>
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-7">{children}</div>
        {footer ? (
          <footer className="shrink-0 border-t border-[#e8ecea] bg-[#fafbfa] px-5 py-4 sm:px-7">{footer}</footer>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
