import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Soft canvas used across gestionnaire list pages. */
export function WorkspaceCanvas({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "theme-light -mx-4 -my-6 min-h-[calc(100vh-3.5rem)] bg-[#f4f7f5] md:-mx-8 md:-my-8",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Compact branded header for list / index pages. */
export function WorkspaceHeader({
  eyebrow,
  title,
  description,
  icon: Icon,
  actions,
  children,
}: {
  eyebrow?: string;
  title: string;
  description?: ReactNode;
  icon?: LucideIcon;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="relative overflow-hidden border-b border-[#dce5e0] bg-[#043024] text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_15%_0%,_rgba(242,140,40,0.22)_0%,_transparent_42%),radial-gradient(ellipse_at_95%_10%,_rgba(94,211,166,0.18)_0%,_transparent_38%),linear-gradient(155deg,#0b6b4f_0%,#043024_58%,#021a14_100%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.06] [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:22px_22px]"
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-linear-to-r from-[#f28c28] via-white to-[#5ed3a6]" />

      <div className="relative mx-auto max-w-6xl px-4 pt-8 pb-8 md:px-8 md:pt-10 md:pb-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 max-w-2xl">
            <div className="animate-fade-up flex items-center gap-3">
              {Icon ? (
                <span className="grid size-11 place-items-center rounded-2xl bg-white/12 ring-1 ring-white/20">
                  <Icon className="size-5 text-[#ffb86b]" aria-hidden />
                </span>
              ) : null}
              {eyebrow ? (
                <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-[#ffb86b] uppercase ring-1 ring-white/15">
                  {eyebrow}
                </span>
              ) : null}
            </div>
            <h1 className="animate-fade-up mt-4 text-3xl font-bold tracking-tight text-balance sm:text-4xl [animation-delay:40ms]">
              {title}
            </h1>
            {description ? (
              <div className="animate-fade-up mt-2 max-w-xl text-sm text-white/70 sm:text-base [animation-delay:70ms]">
                {description}
              </div>
            ) : null}
          </div>
          {actions ? (
            <div className="animate-fade-up flex w-full flex-col items-stretch gap-3 sm:w-auto sm:items-end [animation-delay:90ms]">
              {actions}
            </div>
          ) : null}
        </div>
        {children ? <div className="animate-fade-up relative mt-7 [animation-delay:110ms]">{children}</div> : null}
      </div>
    </header>
  );
}

/** White content panel for filters + tables. */
export function WorkspacePanel({
  children,
  className,
  flush,
}: {
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-[#dce5e0] bg-white shadow-[0_20px_50px_-36px_rgba(4,48,36,0.4)]",
        !flush && "p-0",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Metric strip under the header. */
export function WorkspaceMetrics({
  items,
}: {
  items: Array<{ label: string; value: ReactNode; hint?: string }>;
}) {
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-white/15 bg-white/10 backdrop-blur-sm sm:grid-cols-4">
      {items.map((m, i) => (
        <div
          key={m.label}
          className={cn(
            "px-4 py-3.5 sm:px-5",
            i % 2 === 1 && "border-l border-white/10",
            i >= 2 && "border-t border-white/10 sm:border-t-0",
            (i === 2 || i === 3) && "sm:border-l",
          )}
        >
          <p className="text-[10px] font-semibold tracking-[0.12em] text-white/55 uppercase">{m.label}</p>
          <p className="num mt-1 text-xl font-semibold tracking-tight text-white !text-left">{m.value}</p>
          {m.hint ? <p className="mt-0.5 text-[11px] text-white/50">{m.hint}</p> : null}
        </div>
      ))}
    </div>
  );
}
