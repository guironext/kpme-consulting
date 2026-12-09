import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Container({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-5xl px-6", className)} {...props} />;
}

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border border-primary/20 bg-primary-soft px-3 py-1 text-xs font-medium tracking-wide text-primary uppercase", className)}>
      {children}
    </span>
  );
}

/** Page hero with a soft brand gradient and optional call-to-action buttons. */
export function PageHero({
  eyebrow,
  title,
  accent,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  accent: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="relative overflow-hidden border-b border-border">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-b from-primary-soft/70 via-background to-background" />
      <div aria-hidden className="pointer-events-none absolute -top-24 right-[-6rem] size-72 rounded-full bg-primary/10 blur-3xl" />
      <Container className="relative py-16 sm:py-24">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h1 className="mt-5 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
          {title} <span className="text-primary">{accent}</span>
        </h1>
        <p className="mt-5 max-w-2xl text-lg text-muted-foreground">{description}</p>
        {children ? <div className="mt-8 flex flex-wrap gap-3">{children}</div> : null}
      </Container>
    </section>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  className,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  className?: string;
}) {
  return (
    <div className={cn("max-w-2xl", className)}>
      {eyebrow ? <p className="text-sm font-medium text-primary">{eyebrow}</p> : null}
      <h2 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
      {description ? <p className="mt-3 text-muted-foreground">{description}</p> : null}
    </div>
  );
}

export function CtaBand({ title, description }: { title: string; description: string }) {
  return (
    <section className="py-16 sm:py-20">
      <Container>
        <div className="relative overflow-hidden rounded-2xl bg-primary px-8 py-12 text-primary-foreground sm:px-12">
          <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-56 rounded-full bg-white/10 blur-2xl" />
          <div aria-hidden className="pointer-events-none absolute -bottom-16 left-1/3 size-56 rounded-full bg-white/5 blur-2xl" />
          <h2 className="relative max-w-xl text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h2>
          <p className="relative mt-3 max-w-xl opacity-90">{description}</p>
          <div className="relative mt-7 flex flex-wrap gap-3">
            <Link href="/sign-up" className={buttonVariants({ size: "lg", className: "bg-white text-[#0b6b4f] hover:bg-white/90" })}>
              Créer un compte <ArrowRight className="size-4" aria-hidden />
            </Link>
            <Link href="/sign-in" className={buttonVariants({ size: "lg", variant: "ghost", className: "text-primary-foreground hover:bg-white/10" })}>
              Se connecter
            </Link>
          </div>
        </div>
      </Container>
    </section>
  );
}

/** Window-like frame used around illustrative mock-ups. */
export function MockFrame({
  title,
  note = "Exemple illustratif — données fictives",
  children,
  className,
}: {
  title: string;
  note?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <figure className={cn("overflow-hidden rounded-xl border border-border bg-card shadow-lg shadow-primary/5", className)}>
      <div className="flex items-center gap-2 border-b border-border bg-muted/60 px-4 py-2.5">
        <span aria-hidden className="size-2.5 rounded-full bg-destructive/60" />
        <span aria-hidden className="size-2.5 rounded-full bg-warning/70" />
        <span aria-hidden className="size-2.5 rounded-full bg-success/70" />
        <figcaption className="ml-2 text-xs font-medium text-muted-foreground">{title}</figcaption>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
      <p className="border-t border-border px-4 py-2 text-[11px] text-muted-foreground">{note}</p>
    </figure>
  );
}
