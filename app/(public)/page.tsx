import Link from "next/link";
import {
  ArrowRight,
  Calculator,
  Check,
  Crown,
  FileText,
  Lock,
  ShieldCheck,
  User,
  UserCog,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Container, CtaBand, Eyebrow, SectionHeading } from "@/components/marketing/blocks";
import { AuditMock, DocsMock, EmployeesMock, PayslipMock, RulesMock } from "@/components/marketing/mocks";
import { buttonVariants } from "@/components/ui/button";
import { ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS, type RoleName } from "@/lib/auth/permissions";

const features: Array<{
  icon: LucideIcon;
  title: string;
  href: string;
  text: string;
  mock: React.ReactNode;
}> = [
  {
    icon: Calculator,
    title: "Moteur de paie ivoirien",
    href: "/fonctionnalites#moteur",
    text: "CNPS, ITS avec quotient familial, CMU, heures supplémentaires, ancienneté — calculés au franc près, avec chaque ligne explicable.",
    mock: <RulesMock />,
  },
  {
    icon: Users,
    title: "Dossier du personnel",
    href: "/fonctionnalites#personnel",
    text: "Salariés, contrats, avenants, personnes à charge, import CSV / Excel pour la reprise de données.",
    mock: <EmployeesMock />,
  },
  {
    icon: FileText,
    title: "Bulletins et états",
    href: "/fonctionnalites#etats",
    text: "Bulletins PDF individuels ou par lot, livre de paie, exports Excel, clôture mensuelle verrouillée.",
    mock: <DocsMock />,
  },
  {
    icon: ShieldCheck,
    title: "Sécurité et traçabilité",
    href: "/securite",
    text: "Isolation stricte par organisation, droits vérifiés côté serveur, journal d'audit non modifiable.",
    mock: <AuditMock />,
  },
];

const figures = [
  { value: "1 s", label: "pour calculer 502 bulletins" },
  { value: "25", label: "tests de référence du moteur" },
  { value: "5", label: "rôles, du salarié à l'administrateur" },
  { value: "0", label: "tableur à maintenir" },
];

const steps = [
  { title: "Créez votre compagnie", text: "Inscrivez-vous, renseignez votre compagnie et votre rôle. Le premier arrivé en devient l'administrateur." },
  { title: "Validez les accès", text: "Chaque collaborateur demande son accès ; vous validez le rôle, puis il rejoint l'espace adapté." },
  { title: "Calculez et clôturez", text: "Saisissez les variables, calculez, validez les bulletins puis clôturez le mois : la période est verrouillée." },
];

const roleIcons: Record<RoleName, LucideIcon> = {
  ADMIN: Crown,
  PAYROLL_MANAGER: Wallet,
  HR_MANAGER: UserCog,
  MANAGER: Users,
  EMPLOYEE: UserRound,
};

const highlights = ["CNPS · ITS · CMU", "Bulletins PDF", "Journal d'audit"];

/** Ivorian flag colours as a small accent bar. */
function FlagBar({ className }: { className?: string }) {
  return (
    <span aria-hidden className={`flex h-1.5 w-14 overflow-hidden rounded-full ${className ?? ""}`}>
      <span className="flex-1 bg-brand-orange" />
      <span className="flex-1 bg-border" />
      <span className="flex-1 bg-primary" />
    </span>
  );
}

export default function Home() {
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden border-b border-border">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-linear-to-b from-brand-orange-soft/40 via-white to-white" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 [background-image:radial-gradient(var(--border)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]"
        />
        <div aria-hidden className="pointer-events-none absolute -top-28 -left-24 size-80 rounded-full bg-brand-orange/15 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute top-10 -right-24 size-80 rounded-full bg-primary/10 blur-3xl" />

        <Container className="relative grid items-center gap-14 py-16 sm:py-24 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <FlagBar className="mb-5" />
            <Eyebrow className="border-brand-orange/25 bg-brand-orange-soft text-brand-orange">Paie et RH · Côte d&apos;Ivoire</Eyebrow>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-balance text-brand-orange sm:text-5xl lg:text-[3.4rem] lg:leading-[1.08]">
              La paie et les RH,{" "}
              <span className="underline decoration-primary/40 decoration-4 underline-offset-8">adaptées à la Côte d&apos;Ivoire</span>.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground">
              Produisez des bulletins conformes, centralisez le dossier du personnel et clôturez chaque mois
              en toute traçabilité — sans tableur.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/sign-up" className={buttonVariants({ size: "lg" })}>
                Créer un compte <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link href="/fonctionnalites" className={buttonVariants({ size: "lg", variant: "outline" })}>
                Découvrir les fonctionnalités
              </Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              {highlights.map((h) => (
                <li key={h} className="inline-flex items-center gap-1.5">
                  <Check className="size-4 text-primary" aria-hidden /> {h}
                </li>
              ))}
            </ul>
          </div>

          <div className="relative">
            <div aria-hidden className="absolute -inset-3 rounded-3xl bg-linear-to-br from-brand-orange/20 via-transparent to-primary/15 blur-xl" />
            <PayslipMock className="relative lg:rotate-1" />
            <div className="absolute -top-4 -right-2 hidden items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium shadow-lg shadow-brand-orange/10 sm:flex lg:-right-6">
              <span className="grid size-6 place-items-center rounded-full bg-brand-orange-soft text-brand-orange">
                <Calculator className="size-3.5" aria-hidden />
              </span>
              ITS calculé au franc près
            </div>
            <div className="absolute -bottom-5 -left-2 hidden items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium shadow-lg shadow-primary/10 sm:flex lg:-left-8">
              <span className="grid size-6 place-items-center rounded-full bg-primary-soft text-primary">
                <Lock className="size-3.5" aria-hidden />
              </span>
              Période clôturée et verrouillée
            </div>
          </div>
        </Container>
      </section>

      {/* Key figures */}
      <Container className="relative z-10 -mt-8">
        <dl className="grid grid-cols-2 divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-lg shadow-brand-orange/5 sm:grid-cols-4 sm:divide-x">
          {figures.map((f) => (
            <div key={f.label} className="px-6 py-5">
              <dt className="sr-only">{f.label}</dt>
              <dd>
                <span className="num block !text-left text-3xl font-bold tracking-tight text-brand-orange">{f.value}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{f.label}</span>
              </dd>
            </div>
          ))}
        </dl>
      </Container>

      {/* Features */}
      <Container className="py-16 sm:py-24">
        <SectionHeading
          eyebrow="Tout en un"
          title="De la fiche salarié au bulletin signé"
          description="Un seul outil pour les équipes RH, la paie et la direction, avec les règles ivoiriennes déjà en place."
        />
        <section aria-label="Aperçu" className="mt-10 grid gap-5 md:grid-cols-2">
          {features.map(({ icon: Icon, title, text, href, mock }) => (
            <Link
              key={title}
              href={href}
              className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition hover:-translate-y-0.5 hover:border-brand-orange/40 hover:shadow-lg hover:shadow-brand-orange/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <div className="p-6 pb-4">
                <span className="grid size-11 place-items-center rounded-xl bg-brand-orange-soft text-brand-orange">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h2 className="mt-4 text-lg font-semibold tracking-tight text-brand-orange">{title}</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">{text}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-primary">
                  En savoir plus <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </div>
              <div aria-hidden className="relative mt-auto h-60 overflow-hidden border-t border-border bg-muted/50 px-5 pt-5">
                <div className="pointer-events-none select-none">{mock}</div>
                <div className="absolute inset-x-0 bottom-0 h-20 bg-linear-to-t from-muted/90 to-transparent" />
              </div>
            </Link>
          ))}
        </section>
      </Container>

      {/* Roles */}
      <section className="border-y border-border bg-muted/40">
        <Container className="py-16 sm:py-24">
          <SectionHeading
            eyebrow="Des accès sur mesure"
            title="Chacun voit ce dont il a besoin"
            description="Cinq rôles, des droits vérifiés côté serveur, et une validation de l'administrateur avant tout accès."
          />
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {ROLES.map((role) => {
              const Icon = roleIcons[role];
              return (
                <li key={role} className="rounded-xl border border-border bg-card p-5 shadow-sm">
                  <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <h3 className="mt-3 font-semibold">{ROLE_LABELS[role]}</h3>
                  <p className="mt-1.5 text-sm text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</p>
                </li>
              );
            })}
          </ul>
        </Container>
      </section>

      {/* How it works */}
      <Container className="py-16 sm:py-24">
        <SectionHeading eyebrow="Comment ça marche" title="Opérationnel en trois étapes" />
        <ol className="relative mt-10 grid gap-8 sm:grid-cols-3">
          <span aria-hidden className="absolute top-6 right-[16%] left-[16%] hidden h-px bg-linear-to-r from-brand-orange/50 via-border to-primary/50 sm:block" />
          {steps.map((s, i) => (
            <li key={s.title} className="relative text-center sm:px-2">
              <span className="num relative mx-auto grid size-12 place-items-center rounded-full border-2 border-brand-orange bg-white !text-center text-lg font-bold text-brand-orange shadow-sm">
                {i + 1}
              </span>
              <h3 className="mt-4 font-semibold">{s.title}</h3>
              <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
        <p className="mt-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <User className="size-4" aria-hidden /> Aucune installation : tout se passe dans le navigateur.
        </p>
      </Container>

      <CtaBand
        title="Prêt à simplifier votre paie ?"
        description="Créez votre compagnie en quelques minutes et produisez votre premier bulletin aujourd'hui."
      />
    </>
  );
}
