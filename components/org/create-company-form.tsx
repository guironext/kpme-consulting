"use client";

import { ArrowRight, Building2 } from "lucide-react";
import Link from "next/link";
import { createOrganization } from "@/app/(app)/organizations/actions";
import { ActionForm } from "@/components/ui/action-form";
import { buttonVariants } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

const fieldControl =
  "h-12 rounded-xl border-[#dde3e0] bg-white pl-11 shadow-none transition-[border-color,box-shadow] placeholder:text-[#9aaba3] hover:border-[#c5d0cb] focus-visible:border-[#0b6b4f] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#0b6b4f]/25";

/** Server-action form used by the create-company page. */
export function CreateCompanyForm({
  placeholderName,
  cancelHref = "/gestionnaire",
}: {
  placeholderName?: string;
  cancelHref?: string;
}) {
  return (
    <ActionForm action={createOrganization} className="flex flex-col gap-5">
      <Field
        label="Nom de la société *"
        name="name"
        hint="Raison sociale unique. Le plan de paie et les paramètres légaux de votre société actuelle seront repris automatiquement."
      >
        <div className="relative">
          <Building2
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#8fa89f]"
            aria-hidden
          />
          <Input
            id="name"
            name="name"
            required
            autoFocus
            autoComplete="organization"
            placeholder={placeholderName ? `ex. ${placeholderName}` : "ex. KPME Consulting"}
            className={fieldControl}
          />
        </div>
      </Field>

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href={cancelHref}
          className={buttonVariants({ variant: "ghost", className: "justify-center text-[#5b6b64]" })}
        >
          Annuler
        </Link>
        <SubmitButton
          pendingLabel="Création…"
          className="h-11 justify-center px-5 shadow-sm shadow-[#0b6b4f]/25"
        >
          Créer et basculer
          <ArrowRight className="size-4" aria-hidden />
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
