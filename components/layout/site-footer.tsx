import Image from "next/image";
import Link from "next/link";

const PRODUCT_LINKS = [
  { href: "/fonctionnalites", label: "Fonctionnalités" },
  { href: "/securite", label: "Sécurité et traçabilité" },
];

const ACCOUNT_LINKS = [
  { href: "/sign-in", label: "Se connecter" },
  { href: "/sign-up", label: "Créer un compte" },
];

// A fixed year avoids reading the clock during prerendering (Cache Components).
const COPYRIGHT_YEAR = 2026;

/** Public footer of the landing page. */
export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto grid max-w-5xl gap-10 px-6 py-10 sm:grid-cols-[1.5fr_1fr_1fr]">
        <div>
          <Link href="/" aria-label="KPME-PAIE – accueil" className="inline-flex rounded-md">
            <Image
              src="/nova-paie-logo.png"
              alt="KPME-PAIE, solution RH Côte d'Ivoire"
              width={2207}
              height={1008}
              sizes="140px"
              className="h-10 w-auto"
            />
          </Link>
          <p className="mt-4 max-w-xs text-sm text-muted-foreground">
            Paie et ressources humaines pour les entreprises de Côte d&apos;Ivoire : bulletins, CNPS, ITS, CMU, clôture mensuelle et traçabilité.
          </p>
        </div>

        <nav aria-label="Produit">
          <h2 className="text-sm font-semibold">Produit</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {PRODUCT_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-muted-foreground transition-colors hover:text-foreground">{l.label}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Compte">
          <h2 className="text-sm font-semibold">Compte</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {ACCOUNT_LINKS.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="text-muted-foreground transition-colors hover:text-foreground">{l.label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="border-t border-border">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-6 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>© {COPYRIGHT_YEAR} KPME-PAIE. Tous droits réservés.</p>
          <p className="max-w-xl sm:text-right">
            Les taux, plafonds et barèmes doivent être validés par un expert paie ivoirien avant tout usage en production.
          </p>
        </div>
      </div>
    </footer>
  );
}
