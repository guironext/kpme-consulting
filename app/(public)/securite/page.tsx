import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Check,
  Database,
  Fingerprint,
  History,
  KeyRound,
  Lock,
  Minus,
  MonitorSmartphone,
  ServerCog,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Container, CtaBand, PageHero, SectionHeading } from "@/components/marketing/blocks";
import { AuditMock } from "@/components/marketing/mocks";
import { buttonVariants } from "@/components/ui/button";
import { can, ROLE_LABELS, ROLES, type Permission, type RoleName } from "@/lib/auth/permissions";

export const metadata = {
  title: "Sécurité et traçabilité",
  description: "Isolation par société, droits par rôle vérifiés côté serveur, journal d'audit non modifiable, périodes verrouillées et données sensibles chiffrées.",
};

const PILLARS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: Fingerprint,
    title: "Authentification déléguée",
    text: "La connexion est gérée par Clerk (mots de passe, vérification, sessions) : l'application ne stocke aucun mot de passe. Chaque nouvel accès est ensuite validé par un administrateur de la société.",
  },
  {
    icon: Building2,
    title: "Une société, un périmètre",
    text: "Chaque donnée est rattachée à une société et chaque requête est filtrée sur celle-ci : un utilisateur ne voit jamais les données d'une autre société.",
  },
  {
    icon: UserCheck,
    title: "Des droits par rôle, vérifiés côté serveur",
    text: "Cinq rôles, des permissions fines. Masquer un bouton ne suffit pas : chaque page, action et export revérifie le droit sur le serveur.",
  },
  {
    icon: History,
    title: "Un journal d'audit inaltérable",
    text: "Qui a fait quoi, quand, avec les valeurs avant et après. Le journal est en ajout seul : la base de données refuse toute modification ou suppression.",
  },
  {
    icon: Lock,
    title: "Des périodes clôturées réellement verrouillées",
    text: "Une fois clôturée, une paie ne peut plus être recalculée, modifiée ni rouverte, même par une requête SQL directe.",
  },
  {
    icon: KeyRound,
    title: "Données sensibles chiffrées",
    text: "Les coordonnées bancaires sont chiffrées avant enregistrement (AES-256-GCM) et ne s'affichent que masquées à l'écran.",
  },
];

const LAYERS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: MonitorSmartphone, title: "Navigateur", text: "Interface qui masque ce que vous ne pouvez pas faire." },
  { icon: Fingerprint, title: "Identité", text: "Clerk authentifie l'utilisateur ; un administrateur valide son accès et son rôle." },
  { icon: ServerCog, title: "Serveur", text: "Droits revérifiés, données validées à chaque action." },
  { icon: Database, title: "Base de données", text: "Verrous et journal protégés par des déclencheurs." },
];

const CAPABILITIES: Array<{ label: string; permission: Permission; team?: Permission }> = [
  { label: "Consulter les fiches salariés", permission: "employee:read", team: "employee:read:team" },
  { label: "Voir les salaires", permission: "employee:salary" },
  { label: "Modifier fiches et contrats, importer", permission: "employee:write" },
  { label: "Saisir les variables de paie", permission: "variables:write" },
  { label: "Calculer la paie", permission: "payroll:calculate" },
  { label: "Valider la paie", permission: "payroll:validate" },
  { label: "Clôturer une période", permission: "payroll:close" },
  { label: "Modifier plan de paie et paramètres légaux", permission: "settings:write" },
  { label: "Gérer les utilisateurs et leurs rôles", permission: "members:manage" },
  { label: "Consulter le journal d'audit", permission: "audit:read" },
  { label: "Exporter bulletins et états", permission: "export:read" },
  { label: "Consulter ses propres bulletins", permission: "payslip:read:own" },
];

function access(role: RoleName, row: (typeof CAPABILITIES)[number]): "yes" | "team" | "no" {
  if (can(role, row.permission)) return "yes";
  if (row.team && can(role, row.team)) return "team";
  return "no";
}

function Cell({ value }: { value: "yes" | "team" | "no" }) {
  if (value === "yes") {
    return (
      <span className="inline-grid size-6 place-items-center rounded-full bg-success-soft text-success">
        <Check className="size-3.5" aria-hidden /><span className="sr-only">Oui</span>
      </span>
    );
  }
  if (value === "team") {
    return <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning">Équipe</span>;
  }
  return (
    <span className="inline-grid size-6 place-items-center text-muted-foreground/60">
      <Minus className="size-3.5" aria-hidden /><span className="sr-only">Non</span>
    </span>
  );
}

const TRANSPARENCY = [
  "L'isolation entre sociétés est assurée par l'application (filtre systématique) ; elle n'utilise pas le cloisonnement par ligne de PostgreSQL.",
  "Nova-Paie ne revendique aucune certification de sécurité. L'hébergement, les sauvegardes et la gestion des clés relèvent de votre déploiement.",
  "Les taux et barèmes d'initialisation sont indicatifs et doivent être validés par un expert paie ivoirien.",
];

export default function SecurityPage() {
  return (
    <>
      <PageHero
        eyebrow="Sécurité et traçabilité"
        title="Des données de paie protégées,"
        accent="des actions toujours traçables."
        description="Les salaires sont parmi les données les plus sensibles d'une entreprise. Nova-Paie les protège à chaque niveau : identité, serveur et base de données."
      >
        <Link href="/sign-up" className={buttonVariants({ size: "lg" })}>
          Créer un compte <ArrowRight className="size-4" aria-hidden />
        </Link>
        <Link href="/fonctionnalites" className={buttonVariants({ size: "lg", variant: "outline" })}>
          Voir les fonctionnalités
        </Link>
      </PageHero>

      {/* Pillars */}
      <section className="py-16 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow="Six garanties"
            title="Ce qui protège vos données"
            description="Des mécanismes concrets, appliqués dans le code et dans la base de données."
          />
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PILLARS.map((p) => (
              <li key={p.title} className="rounded-xl border border-border bg-card p-6 shadow-sm transition-shadow hover:shadow-md">
                <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
                  <p.icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 font-semibold text-balance">{p.title}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{p.text}</p>
              </li>
            ))}
          </ul>
        </Container>
      </section>

      {/* Defence in depth */}
      <section className="border-t border-border bg-muted/40 py-16 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow="Défense en profondeur"
            title="Quatre couches, aucune ne dépend d'une seule"
            description="Si une protection est contournée, la suivante reste en place. Les règles les plus critiques vivent dans la base de données elle-même."
          />
          <ol className="mt-10 grid gap-3 md:grid-cols-4">
            {LAYERS.map((l, i) => (
              <li key={l.title} className="relative rounded-xl border border-border bg-card p-5">
                <span className="text-xs font-medium text-muted-foreground">Couche {i + 1}</span>
                <div className="mt-2 flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-lg bg-primary text-primary-foreground">
                    <l.icon className="size-5" aria-hidden />
                  </span>
                  <h3 className="font-semibold">{l.title}</h3>
                </div>
                <p className="mt-3 text-sm text-muted-foreground">{l.text}</p>
                {i < LAYERS.length - 1 ? (
                  <ArrowRight aria-hidden className="absolute -right-3.5 top-1/2 hidden size-5 -translate-y-1/2 rounded-full bg-background text-primary md:block" />
                ) : null}
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* Roles matrix */}
      <section className="border-t border-border py-16 sm:py-20">
        <Container>
          <SectionHeading
            eyebrow="Rôles et permissions"
            title="Chacun accède uniquement à ce dont il a besoin"
            description="Matrice issue du modèle de droits de l'application. Un manager ne voit que son équipe ; un salarié ne voit que ses bulletins."
          />
          <div className="mt-8 overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
            <table className="w-full min-w-[40rem] text-sm">
              <caption className="sr-only">Droits de chaque rôle</caption>
              <thead>
                <tr className="border-b border-border bg-muted/60 text-left">
                  <th scope="col" className="px-4 py-3 font-medium">Action</th>
                  {ROLES.map((r) => (
                    <th key={r} scope="col" className="px-3 py-3 text-center text-xs font-medium">{ROLE_LABELS[r]}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CAPABILITIES.map((row) => (
                  <tr key={row.permission} className="border-b border-border last:border-0 hover:bg-muted/30">
                    <th scope="row" className="px-4 py-2.5 text-left font-normal">{row.label}</th>
                    {ROLES.map((r) => (
                      <td key={r} className="px-3 py-2.5 text-center"><Cell value={access(r, row)} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Container>
      </section>

      {/* Audit */}
      <section className="border-t border-border bg-muted/40 py-16 sm:py-20">
        <Container className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <p className="text-sm font-medium text-primary">Traçabilité</p>
            <h2 className="mt-1 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              Chaque modification sensible laisse une trace
            </h2>
            <p className="mt-3 text-muted-foreground">
              Création ou modification d&apos;un salarié, changement de salaire, calcul, validation, clôture, évolution d&apos;un taux légal :
              tout est consigné avec l&apos;auteur, l&apos;horodatage et les valeurs avant / après. Le journal se filtre par objet ou par texte.
            </p>
            <ul className="mt-6 space-y-3 text-sm">
              {[
                "Écriture dans la même transaction que l'action : pas de trace sans action, ni d'action sans trace",
                "Modification et suppression du journal refusées par la base de données",
                "Consultation réservée aux administrateurs",
              ].map((p) => (
                <li key={p} className="flex gap-3">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>
          <AuditMock />
        </Container>
      </section>

      {/* Transparency */}
      <section className="border-t border-border py-16 sm:py-20">
        <Container>
          <div className="rounded-2xl border border-border bg-card p-8 shadow-sm sm:p-10">
            <SectionHeading eyebrow="Transparence" title="Ce qu'il faut savoir" />
            <ul className="mt-6 space-y-3">
              {TRANSPARENCY.map((t) => (
                <li key={t} className="flex gap-3 text-sm text-muted-foreground">
                  <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      <CtaBand
        title="Gardez la maîtrise de vos données de paie"
        description="Créez votre compte et définissez qui peut voir, saisir, valider et clôturer."
      />
    </>
  );
}
