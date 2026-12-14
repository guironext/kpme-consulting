import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { Show } from "@clerk/nextjs";
import { PublicNav } from "@/components/layout/public-nav";
import { buttonVariants } from "@/components/ui/button";

/** Public header: logo, page navigation and sign-in / open-app actions. */
export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-6">
        <Link href="/" aria-label="KPME-PAIE – accueil" className="flex shrink-0 items-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
          <Image
            src="/nova-paie-logo.png"
            alt="KPME-PAIE, solution RH Côte d'Ivoire"
            width={2207}
            height={1008}
            priority
            sizes="160px"
            // The logo uses dark text: keep it readable on the dark theme with a light plate.
            className="h-11 w-auto"
          />
        </Link>

        <PublicNav />

        <Suspense fallback={<div className="h-9 w-40" aria-hidden />}>
          <Show
            when="signed-in"
            fallback={
              <div className="flex items-center gap-2">
                <Link href="/sign-in" className={buttonVariants({ variant: "ghost" })}>Se connecter</Link>
                <Link href="/sign-up" className={buttonVariants()}>Créer un compte</Link>
              </div>
            }
          >
            <Link href="/home" className={buttonVariants()}>Ouvrir l&apos;application</Link>
          </Show>
        </Suspense>
      </div>
    </header>
  );
}
