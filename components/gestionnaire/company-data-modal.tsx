"use client";

import { useId, useState } from "react";
import { Building2, MapPin, Scale } from "lucide-react";
import { updateCompany } from "@/app/(app)/settings/actions";
import { ActionForm } from "@/components/ui/action-form";
import { buttonVariants, Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/utils";

export type CompanyFormValues = {
  name: string;
  legalName: string;
  cnpsNumber: string;
  taxId: string;
  taxRegime: string;
  workAccidentRate: string;
  address: string;
  city: string;
  phone: string;
  email: string;
};

function SectionTitle({
  icon: Icon,
  title,
  text,
}: {
  icon: typeof Building2;
  title: string;
  text: string;
}) {
  return (
    <div className="mb-3.5 flex items-start gap-3">
      <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl bg-[#fff1e6] text-[#c2410c]">
        <Icon className="size-4" aria-hidden />
      </span>
      <div>
        <p className="text-sm font-semibold text-[#14201b]">{title}</p>
        <p className="text-xs leading-relaxed text-[#5b6b64]">{text}</p>
      </div>
    </div>
  );
}

const fieldInput =
  "h-11 rounded-xl border-[#e3e8e5] bg-[#fafbfa] px-3.5 shadow-none transition-colors placeholder:text-[#9aa8a2] focus-visible:border-[#0b6b4f]/45 focus-visible:bg-white focus-visible:outline-[#0b6b4f]";

export function CompanyDataButton({
  company,
  incomplete,
  triggerClassName,
}: {
  company: CompanyFormValues;
  incomplete?: boolean;
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const uid = useId();

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className={cn(
          "relative border-[#e3e8e5] bg-white text-[#14201b] hover:border-[#0b6b4f]/35 hover:bg-[#f7faf8]",
          incomplete && "border-[#c2410c]/40 ring-2 ring-[#fff1e6]",
          triggerClassName,
        )}
        onClick={() => setOpen(true)}
      >
        <Building2 className="size-4 text-[#c2410c]" aria-hidden />
        Données société
        {incomplete ? (
          <span className="absolute -top-1.5 -right-1.5 size-2.5 rounded-full bg-[#c2410c] ring-2 ring-white" aria-hidden />
        ) : null}
      </Button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Données de la société"
        description="Ces informations apparaissent sur les bulletins, le livre de paie et les états officiels."
      >
        <ActionForm
          action={updateCompany}
          className="space-y-8"
          onSuccess={() => {
            window.setTimeout(() => setOpen(false), 700);
          }}
        >
          <section>
            <SectionTitle icon={Building2} title="Identité" text="Nom affiché et raison sociale." />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Nom commercial *" name="name" id={`${uid}-name`}>
                <Input id={`${uid}-name`} name="name" defaultValue={company.name} required className={fieldInput} />
              </Field>
              <Field label="Raison sociale" name="legalName" id={`${uid}-legalName`}>
                <Input
                  id={`${uid}-legalName`}
                  name="legalName"
                  defaultValue={company.legalName}
                  className={fieldInput}
                />
              </Field>
            </div>
          </section>

          <section>
            <SectionTitle icon={Scale} title="Identifiants légaux" text="CNPS, fiscalité et taux AT." />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="N° CNPS employeur" name="cnpsNumber" id={`${uid}-cnpsNumber`}>
                <Input
                  id={`${uid}-cnpsNumber`}
                  name="cnpsNumber"
                  defaultValue={company.cnpsNumber}
                  className={fieldInput}
                />
              </Field>
              <Field label="N° compte contribuable" name="taxId" id={`${uid}-taxId`}>
                <Input id={`${uid}-taxId`} name="taxId" defaultValue={company.taxId} className={fieldInput} />
              </Field>
              <Field label="Régime d'imposition" name="taxRegime" id={`${uid}-taxRegime`}>
                <Input
                  id={`${uid}-taxRegime`}
                  name="taxRegime"
                  defaultValue={company.taxRegime}
                  placeholder="Réel normal, RSI…"
                  className={fieldInput}
                />
              </Field>
              <Field
                label="Taux accident du travail (%)"
                name="workAccidentRate"
                id={`${uid}-workAccidentRate`}
                hint="Habituellement 2 à 5 %. Vide = taux légal."
              >
                <Input
                  id={`${uid}-workAccidentRate`}
                  name="workAccidentRate"
                  inputMode="decimal"
                  defaultValue={company.workAccidentRate}
                  className={fieldInput}
                />
              </Field>
            </div>
          </section>

          <section>
            <SectionTitle icon={MapPin} title="Coordonnées" text="Contact repris sur les documents." />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Adresse" name="address" id={`${uid}-address`} className="sm:col-span-2">
                <Input id={`${uid}-address`} name="address" defaultValue={company.address} className={fieldInput} />
              </Field>
              <Field label="Ville" name="city" id={`${uid}-city`}>
                <Input id={`${uid}-city`} name="city" defaultValue={company.city} className={fieldInput} />
              </Field>
              <Field label="Téléphone" name="phone" id={`${uid}-phone`}>
                <Input id={`${uid}-phone`} name="phone" defaultValue={company.phone} className={fieldInput} />
              </Field>
              <Field label="E-mail" name="email" id={`${uid}-email`} className="sm:col-span-2">
                <Input
                  id={`${uid}-email`}
                  name="email"
                  type="email"
                  defaultValue={company.email}
                  className={fieldInput}
                />
              </Field>
            </div>
          </section>

          <div className="flex flex-col-reverse gap-2 border-t border-[#e8ecea] pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-center text-xs text-[#5b6b64] sm:text-left">Les champs marqués * sont obligatoires.</p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" className={buttonVariants({ variant: "outline" })} onClick={() => setOpen(false)}>
                Annuler
              </button>
              <SubmitButton pendingLabel="Enregistrement…">Enregistrer la société</SubmitButton>
            </div>
          </div>
        </ActionForm>
      </Modal>
    </>
  );
}
