import Image from "next/image";
import Link from "next/link";
import { SignOutButton } from "@clerk/nextjs";
import { Check, Clock, FileSpreadsheet, LockKeyhole, ShieldCheck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type OnboardingStep = 1 | 2;

const STEPS = [
  { title: "Vos informations", text: "Nom, compagnie, contact et rôle souhaité." },
  { title: "Validation", text: "Un administrateur valide votre accès." },
  { title: "Votre espace", text: "Vous arrivez sur la page de votre rôle." },
];

/** Vertical timeline for the brand panel (and the mobile fallback). */
export function ProgressSteps({ current, tone = "light" }: { current: 1 | 2 | 3; tone?: "light" | "dark" }) {
  const dark = tone === "dark";
  return (
    <ol aria-label="Étapes de l'intégration" className="flex flex-col">
      {STEPS.map((step, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={step.title} className="relative flex gap-4 pb-8 last:pb-0" aria-current={active ? "step" : undefined}>
            {n < STEPS.length ? (
              <span
                aria-hidden
                className={cn(
                  "absolute top-9 bottom-0 left-[17px] w-px",
                  done ? (dark ? "bg-white/70" : "bg-primary") : dark ? "bg-white/20" : "bg-border",
                )}
              />
            ) : null}
            <span
              aria-hidden
              className={cn(
                "relative z-10 grid size-9 shrink-0 place-items-center rounded-full border-2 text-sm font-semibold",
                done && (dark ? "border-white bg-white text-[#0b6b4f]" : "border-primary bg-primary text-primary-foreground"),
                active && (dark ? "border-white bg-white/15 text-white ring-4 ring-white/15" : "border-primary bg-primary-soft text-primary ring-4 ring-primary/10"),
                !done && !active && (dark ? "border-white/25 text-white/45" : "border-border text-muted-foreground"),
              )}
            >
              {done ? <Check className="size-4" /> : active && n === 2 ? <Clock className="size-4" /> : n}
            </span>
            <span className="pt-1.5">
              <span
                className={cn(
                  "block text-sm font-semibold",
                  dark && (done || active) && "text-white",
                  !done && !active && (dark ? "text-white/55" : "text-muted-foreground"),
                )}
              >
                {step.title}
              </span>
              <span className={cn("mt-0.5 block text-sm", dark ? (active || done ? "text-white/70" : "text-white/40") : "text-muted-foreground")}>
                {step.text}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Compact horizontal steps for small screens. */
export function ProgressBar({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Étapes de l'intégration" className="flex items-center gap-2">
      {STEPS.map((step, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={step.title} className="flex min-w-0 flex-1 items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              aria-hidden
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold",
                done && "bg-primary text-primary-foreground",
                active && "bg-brand-orange text-white",
                !done && !active && "bg-muted text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3.5" /> : n}
            </span>
            <span className={cn("truncate text-xs font-medium", active ? "text-foreground" : "text-muted-foreground")}>{step.title}</span>
            {n < STEPS.length ? <span aria-hidden className={cn("mx-1 h-px min-w-3 flex-1", done ? "bg-primary" : "bg-border")} /> : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Two-panel layout: brand + progress on the left (header on small screens), form on the right.
 * Always light so the form stays readable regardless of the OS theme.
 */
export function OnboardingShell({ step, children }: { step: OnboardingStep; children: React.ReactNode }) {
  return (
    <div className="theme-light grid min-h-screen bg-white lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className="relative hidden overflow-hidden bg-linear-to-br from-[#0b6b4f] via-[#08523d] to-[#043024] p-10 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:self-start xl:p-14">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-[#f28c28]/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 -left-16 size-80 rounded-full bg-white/10 blur-3xl" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:22px_22px]"
        />

        <Link href="/" aria-label="KPME-PAIE – accueil" className="relative inline-flex w-fit rounded-xl bg-white px-4 py-2.5 shadow-lg shadow-black/25">
          <Image src="/nova-paie-logo.png" alt="KPME-PAIE, solution RH Côte d'Ivoire" width={2207} height={1008} priority sizes="200px" className="h-11 w-auto" />
        </Link>

        <div className="relative mt-14 max-w-md">
          <span aria-hidden className="mb-5 flex h-1.5 w-14 overflow-hidden rounded-full">
            <span className="flex-1 bg-[#f28c28]" />
            <span className="flex-1 bg-white" />
            <span className="flex-1 bg-[#5ed3a6]" />
          </span>
          <h1 className="text-3xl font-bold tracking-tight text-balance xl:text-4xl xl:leading-[1.1]">
            Votre paie, <span className="text-[#ffb86b]">en toute sérénité</span>.
          </h1>
          <p className="mt-4 text-base text-white/75">Trois étapes pour rejoindre votre compagnie sur KPME-PAIE.</p>
          <div className="mt-10">
            <ProgressSteps current={step} tone="dark" />
          </div>
        </div>

        <ul className="relative mt-auto space-y-3.5 pt-12 text-sm text-white/80">
          <li className="flex items-start gap-3">
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-white/10">
              <ShieldCheck className="size-3.5 text-[#5ed3a6]" aria-hidden />
            </span>
            Chaque accès est validé par un administrateur
          </li>
          <li className="flex items-start gap-3">
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-white/10">
              <LockKeyhole className="size-3.5 text-[#5ed3a6]" aria-hidden />
            </span>
            Données isolées par compagnie, journal d&apos;audit
          </li>
          <li className="flex items-start gap-3">
            <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-white/10">
              <FileSpreadsheet className="size-3.5 text-[#5ed3a6]" aria-hidden />
            </span>
            CNPS, ITS et CMU déjà paramétrés
          </li>
        </ul>
      </aside>

      <div className="relative flex min-w-0 flex-col">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-linear-to-b from-brand-orange-soft/50 to-transparent" />
        <header className="relative flex items-center justify-between gap-4 px-5 py-4 sm:px-10">
          <Link href="/" aria-label="KPME-PAIE – accueil" className="lg:invisible">
            <Image src="/nova-paie-logo.png" alt="KPME-PAIE" width={2207} height={1008} sizes="140px" className="h-9 w-auto" />
          </Link>
          <SignOutButton redirectUrl="/">
            <button type="button" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Se déconnecter
            </button>
          </SignOutButton>
        </header>
        <div className="relative px-5 pb-2 sm:px-10 lg:hidden">
          <ProgressBar current={step} />
        </div>
        <main className="relative mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-5 pb-14 sm:px-10">{children}</main>
      </div>
    </div>
  );
}
