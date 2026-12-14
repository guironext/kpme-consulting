import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  FileSpreadsheet,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import { CreateCompanyForm } from "@/components/org/create-company-form";
import { buttonVariants } from "@/components/ui/button";
import { requireRoleHome } from "@/lib/auth/role-home";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";

export const instant = false;

export const metadata = { title: "Nouvelle société" };

const PERKS = [
  {
    icon: LockKeyhole,
    title: "Données isolées",
    text: "Salariés, périodes et bulletins séparés par société.",
  },
  {
    icon: FileSpreadsheet,
    title: "Paie prête",
    text: "CNPS, ITS et CMU paramétrés dès la création.",
  },
  {
    icon: ShieldCheck,
    title: "Vous êtes gestionnaire",
    text: "Accès immédiat pour piloter la nouvelle fiche.",
  },
] as const;

/** Dedicated create-company flow for payroll managers (`/gestionnaire/societe/nouvelle`). */
export default async function NouvelleSocietePage() {
  const session = await requireRoleHome("PAYROLL_MANAGER");
  const org = await db.organization.findUnique({
    where: { id: session.organizationId },
    select: { name: true, legalName: true, sigle: true },
  });
  const placeholder = org?.legalName || org?.sigle || org?.name;

  return (
    <div className="theme-light -mx-4 -my-6 min-h-[calc(100vh-3.5rem)] bg-[#f4f7f5] md:-mx-8 md:-my-8">
      <div className="mx-auto grid min-h-[calc(100vh-3.5rem)] max-w-6xl lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <aside className="relative hidden overflow-hidden bg-linear-to-br from-[#0b6b4f] via-[#0a5c44] to-[#043024] px-8 py-10 text-white lg:flex lg:flex-col xl:px-12 xl:py-12">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 -right-16 size-72 rounded-full bg-[#f28c28]/25 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-28 -left-16 size-80 rounded-full bg-white/10 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:22px_22px]"
          />

          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-[#ffb86b] uppercase ring-1 ring-white/15">
              <Building2 className="size-3.5" aria-hidden />
              Multi-sociétés
            </span>
            <h1 className="mt-6 text-3xl font-bold tracking-tight text-balance xl:text-4xl xl:leading-[1.1]">
              Une nouvelle société, <span className="text-[#ffb86b]">prête pour la paie</span>.
            </h1>
            <p className="mt-4 max-w-md text-sm leading-relaxed text-white/75 sm:text-base">
              Créez une fiche isolée avec les paramètres par défaut. Vous y serez basculé automatiquement.
            </p>
          </div>

          <ul className="relative mt-10 space-y-3">
            {PERKS.map((perk) => (
              <li
                key={perk.title}
                className="flex items-start gap-3 rounded-2xl bg-white/10 px-4 py-3.5 ring-1 ring-white/10"
              >
                <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-white/10">
                  <perk.icon className="size-4 text-[#5ed3a6]" aria-hidden />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-white">{perk.title}</span>
                  <span className="mt-0.5 block text-xs leading-relaxed text-white/65 sm:text-sm">
                    {perk.text}
                  </span>
                </span>
              </li>
            ))}
          </ul>

          <p className="relative mt-auto pt-12 text-xs text-white/50">
            Société active actuelle : {placeholder || "—"}
          </p>
        </aside>

        <div className="relative flex min-w-0 flex-col justify-center px-4 py-8 sm:px-8 md:px-10 lg:py-12">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-48 bg-linear-to-b from-[#fff1e6]/70 to-transparent lg:hidden"
          />

          <div className="relative mx-auto w-full max-w-md">
            <Link
              href="/gestionnaire"
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "-ml-2 mb-6 w-fit text-[#5b6b64] hover:text-[#14201b]",
              )}
            >
              <ArrowLeft className="size-4" aria-hidden />
              Retour à l&apos;espace gestionnaire
            </Link>

            <div className="overflow-hidden rounded-2xl border border-[#dce5e0] bg-white shadow-[0_24px_60px_-36px_rgba(4,48,36,0.45)]">
              <div className="border-b border-[#eef1ef] px-5 py-5 sm:px-6">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-[#c2410c] uppercase lg:hidden">
                  Nouvelle société
                </p>
                <h2 className="text-xl font-bold tracking-tight text-[#14201b] sm:text-2xl">
                  Créer une société
                </h2>
                <p className="mt-1.5 text-sm text-[#5b6b64]">
                  Indiquez le nom — le reste se configure ensuite dans la fiche société.
                </p>
              </div>

              <div className="space-y-4 px-5 py-5 sm:px-6 sm:py-6 lg:hidden">
                <ul className="grid gap-2">
                  {PERKS.map((perk) => (
                    <li
                      key={perk.title}
                      className="flex items-start gap-2.5 rounded-xl bg-[#f7faf8] px-3 py-2.5 ring-1 ring-[#e3ebe7]"
                    >
                      <perk.icon className="mt-0.5 size-3.5 shrink-0 text-[#0b6b4f]" aria-hidden />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-[#14201b]">{perk.title}</span>
                        <span className="text-xs text-[#5b6b64]">{perk.text}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-[#eef1ef] px-5 py-5 sm:px-6 sm:py-6 lg:border-t-0">
                <CreateCompanyForm placeholderName={placeholder ?? undefined} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
