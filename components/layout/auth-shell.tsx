import Image from "next/image";
import Link from "next/link";

/** Centered layout of the sign-in / sign-up pages: logo above the Clerk widget. */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 p-6">
      <Link href="/" aria-label="KPME-PAIE – retour à l'accueil" className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
        <Image
          src="/nova-paie-logo.png"
          alt="KPME-PAIE, solution RH Côte d'Ivoire"
          width={2207}
          height={1008}
          priority
          sizes="240px"
          // The logo uses dark text: keep it readable on the dark theme with a light plate.
          className="h-16 w-auto dark:rounded-lg dark:bg-white dark:px-3 dark:py-1"
        />
      </Link>
      {children}
    </main>
  );
}
