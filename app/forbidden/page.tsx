import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function ForbiddenPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-xl font-semibold">Accès refusé</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        Votre rôle ne vous permet pas d&apos;accéder à cette page. Contactez un administrateur de votre organisation si vous pensez qu&apos;il s&apos;agit d&apos;une erreur.
      </p>
      <Link href="/dashboard" className={buttonVariants()}>Retour au tableau de bord</Link>
    </main>
  );
}
