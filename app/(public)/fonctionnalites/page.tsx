import Link from "next/link";
import {
  ArrowRight,
  Banknote,
  BookOpenCheck,
  CalendarDays,
  Calculator,
  CheckCircle2,
  ClipboardList,
  Landmark,
  Lock,
  PencilLine,
  ScanSearch,
  ShieldCheck,
  ScrollText,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Container, CtaBand, PageHero, SectionHeading } from "@/components/marketing/blocks";
import { DocsMock, EmployeesMock, GridMock, PayslipMock, RulesMock } from "@/components/marketing/mocks";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata = {
  title: "Fonctionnalités",
  description: "Moteur de paie ivoirien, dossier du personnel, saisie rapide, bulletins PDF, livre de paie et clôture mensuelle.",
};

const CYCLE: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: PencilLine, title: "Saisir", text: "Heures supplémentaires, primes, avances : au clavier ou collées depuis Excel." },
  { icon: Calculator, title: "Calculer", text: "Un clic calcule toute la paie du mois, de façon répétable." },
  { icon: ScanSearch, title: "Contrôler", text: "Net négatif, forte variation, contrat manquant : les anomalies sont signalées." },
  { icon: CheckCircle2, title: "Valider", text: "La validation est bloquée tant qu'une erreur reste ouverte." },
  { icon: Lock, title: "Clôturer", text: "La période est verrouillée, jusque dans la base de données." },
];

type Row = {
  id: string;
  icon: LucideIcon;
  eyebrow: string;
  title: string;
  text: string;
  points: string[];
  visual: React.ReactNode;
};

const ROWS: Row[] = [
  {
    id: "moteur",
    icon: Calculator,
    eyebrow: "Moteur de paie",
    title: "Un calcul ivoirien, au franc près, que l'on peut expliquer",
    text: "Chaque bulletin conserve ses données d'entrée : on peut rejouer le calcul et justifier chaque ligne devant un salarié ou un contrôleur.",
    points: [
      "CNPS : retraite, prestations familiales, maternité, accidents du travail",
      "ITS par tranches, quotient familial et réduction pour charges de famille",
      "CMU, prime d'ancienneté, heures supplémentaires avec majorations",
      "Taxe d'apprentissage et formation professionnelle côté employeur",
      "Chaque ligne affiche sa base, son taux et son montant",
    ],
    visual: <PayslipMock />,
  },
  {
    id: "saisie",
    icon: PencilLine,
    eyebrow: "Saisie mensuelle",
    title: "La saisie des variables, aussi rapide qu'un tableur",
    text: "Une grille dense pensée pour le clavier : on saisit pour des dizaines de salariés sans toucher la souris, et rien n'est perdu si la connexion tombe.",
    points: [
      "Navigation aux flèches et à la touche Tab",
      "Collage direct de colonnes copiées depuis Excel",
      "Brouillon conservé localement en cas de coupure de connexion",
      "Éléments récurrents (primes, retenues) appliqués automatiquement",
    ],
    visual: <GridMock />,
  },
  {
    id: "personnel",
    icon: ClipboardList,
    eyebrow: "Dossier du personnel",
    title: "Tout le dossier de chaque salarié, au même endroit",
    text: "Fiche, contrats, avenants, personnes à charge et parts fiscales alimentent directement le calcul de la paie.",
    points: [
      "Contrats CDI, CDD, stage, journalier et historique des avenants de salaire",
      "Personnes à charge, parts fiscales et bénéficiaires de la CMU",
      "Import CSV / Excel avec rapport d'erreurs ligne par ligne",
      "Coordonnées bancaires chiffrées",
    ],
    visual: <EmployeesMock />,
  },
  {
    id: "etats",
    icon: ScrollText,
    eyebrow: "Bulletins et états",
    title: "Des bulletins et des états prêts à diffuser",
    text: "Une fois la période validée, les documents sont générés à la demande, individuellement ou par lot.",
    points: [
      "Bulletins PDF individuels ou par lot",
      "Livre de paie et journal de paie",
      "Exports Excel (états de paie, liste du personnel)",
      "Espace salarié : chacun consulte ses bulletins validés",
    ],
    visual: <DocsMock />,
  },
];

const ROADMAP: Array<{ icon: LucideIcon; title: string }> = [
  { icon: CalendarDays, title: "Congés et absences" },
  { icon: Landmark, title: "Exports CNPS et DGI" },
  { icon: Banknote, title: "Fichier de virement bancaire" },
  { icon: BookOpenCheck, title: "Écritures comptables SYSCOHADA" },
];

export default function FeaturesPage() {
  return (
    <>
      <PageHero
        eyebrow="Fonctionnalités"
        title="Tout le cycle de paie,"
        accent="de la saisie au bulletin."
        description="KPME-PAIE couvre le mois de paie de bout en bout : dossier du personnel, calcul, contrôles, bulletins et clôture. Sans tableur, sans ressaisie."
      >
        <Link href="/sign-up" className={buttonVariants({ size: "lg" })}>
          Créer un compte <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Link href="/securite" className={buttonVariants({ size: "lg", variant: "outline" })}>
          <ShieldCheck className="size-4" aria-hidden /> Voir la sécurité
        </Link>
      </PageHero>

      {/* Monthly cycle */}
      <section className="py-16 sm:py-20" aria-labelledby="cycle">
        <Container>
          <SectionHeading
            eyebrow="Le cycle mensuel"
            title="Cinq étapes, un mois de paie maîtrisé"
            description="Le même parcours chaque mois, avec des garde-fous à chaque étape."
          />
          <ol id="cycle" className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {CYCLE.map((step, i) => (
              <li key={step.title} className="relative rounded-xl border border-border bg-card p-5 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="grid size-10 place-items-center rounded-lg bg-primary-soft text-primary">
                    <step.icon className="size-5" aria-hidden />
                  </span>
                  <span className="text-3xl font-semibold text-border" aria-hidden>{i + 1}</span>
                </div>
                <h3 className="mt-4 font-semibold">{step.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* Alternating feature rows */}
      {ROWS.map((row, i) => (
        <section
          key={row.id}
          id={row.id}
          className={cn("scroll-mt-20 border-t border-border py-16 sm:py-20", i % 2 === 0 ? "bg-muted/40" : "bg-background")}
        >
          <Container className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <div className={cn(i % 2 === 1 && "lg:order-2")}>
              <span className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground">
                <row.icon className="size-5" aria-hidden />
              </span>
              <p className="mt-5 text-sm font-medium text-primary">{row.eyebrow}</p>
              <h2 className="mt-1 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{row.title}</h2>
              <p className="mt-3 text-muted-foreground">{row.text}</p>
              <ul className="mt-6 space-y-3">
                {row.points.map((p) => (
                  <li key={p} className="flex gap-3 text-sm">
                    <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className={cn(i % 2 === 1 && "lg:order-1")}>{row.visual}</div>
          </Container>
        </section>
      ))}

      {/* Versioned legal parameters */}
      <section className="border-t border-border py-16 sm:py-20">
        <Container className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="lg:order-2">
            <p className="text-sm font-medium text-primary">Paramètres légaux</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              Quand la loi change, la paie suit — sans réécrire le passé
            </h2>
            <p className="mt-3 text-muted-foreground">
              Taux, plafonds et barèmes sont des données, pas du code. Chaque modification est une nouvelle version avec sa date d&apos;effet.
              Une paie utilise les valeurs en vigueur à la fin de sa période : les bulletins déjà clôturés ne bougent jamais.
            </p>
            <ul className="mt-6 space-y-3 text-sm">
              {["Versions datées, avec la source de chaque valeur", "Barème ITS et réductions familiales modifiables", "Aucun redéploiement pour changer un taux"].map((p) => (
                <li key={p} className="flex gap-3">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
            <p className="mt-6 rounded-lg border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">
              Les valeurs fournies à l&apos;initialisation sont indicatives : faites-les valider par un expert paie ivoirien avant tout usage réel.
            </p>
          </div>
          <div className="lg:order-1"><RulesMock /></div>
        </Container>
      </section>

      {/* Roadmap */}
      <section className="border-t border-border bg-muted/40 py-16 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow="À venir"
            title="Ce qui arrive ensuite"
            description="Le socle de paie est en place. Ces modules complètent la chaîne et ne sont pas encore disponibles."
          />
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ROADMAP.map((r) => (
              <li key={r.title} className="flex items-center gap-3 rounded-xl border border-dashed border-border bg-card p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
                  <r.icon className="size-5" aria-hidden />
                </span>
                <span className="min-w-0 text-sm font-medium">{r.title}</span>
                <Badge className="ml-auto">Bientôt</Badge>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <CtaBand
        title="Prêt à clôturer votre prochain mois de paie ?"
        description="Créez votre compte, importez vos salariés et lancez un premier calcul."
      />
    </>
  );
}
