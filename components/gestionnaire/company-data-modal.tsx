"use client";

import { useEffect, useState } from "react";
import { Building2, ImagePlus, Landmark, MapPinned, Phone, Scale } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { updateCompany } from "@/app/(app)/settings/actions";
import { ActionForm } from "@/components/ui/action-form";
import { buttonVariants, Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { SubmitButton } from "@/components/ui/submit-button";
import type { CompanyFormValues } from "@/lib/org/company-form";
import { cn } from "@/lib/utils";

export type { CompanyFormValues };

const fieldControl =
  "h-11 rounded-xl border-[#dde3e0] bg-white shadow-none transition-[border-color,box-shadow] placeholder:text-[#9aaba3] hover:border-[#c5d0cb] focus-visible:border-[#0b6b4f] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#0b6b4f]/25";

function LogoField({ hasLogo, logoVersion }: { hasLogo: boolean; logoVersion: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const shown = !remove && (preview || (hasLogo ? `/api/organization/logo?v=${encodeURIComponent(logoVersion)}` : null));

  return (
    <Field
      label="Logo de la société"
      name="logo"
      hint="PNG, JPEG ou WebP — 1 Mo max. Affiché sur la fiche et les documents."
      className="sm:col-span-2"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-[#dde3e0] bg-[#f7faf8]">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element -- dynamic blob / API logo URL
            <img src={shown} alt="Logo de la société" className="size-full object-contain p-1.5" />
          ) : (
            <ImagePlus className="size-6 text-[#8fa89f]" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <Input
            id="logo"
            name="logo"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className={cn(fieldControl, "cursor-pointer py-2 file:mr-3 file:rounded-lg file:border-0 file:bg-[#e3f2ec] file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-[#0b6b4f]")}
            onChange={(e) => {
              const file = e.target.files?.[0];
              setRemove(false);
              setPreview((prev) => {
                if (prev) URL.revokeObjectURL(prev);
                return file ? URL.createObjectURL(file) : null;
              });
            }}
          />
          {hasLogo || preview ? (
            <label className="inline-flex items-center gap-2 text-sm text-[#5b6b64]">
              <input
                type="checkbox"
                name="removeLogo"
                value="1"
                checked={remove}
                onChange={(e) => {
                  setRemove(e.target.checked);
                  if (e.target.checked) {
                    setPreview((prev) => {
                      if (prev) URL.revokeObjectURL(prev);
                      return null;
                    });
                    const input = document.getElementById("logo") as HTMLInputElement | null;
                    if (input) input.value = "";
                  }
                }}
                className="size-4 rounded border-[#c5d0cb] text-[#0b6b4f] focus:ring-[#0b6b4f]"
              />
              Supprimer le logo actuel
            </label>
          ) : null}
        </div>
      </div>
    </Field>
  );
}

const TABS = [
  { id: "identite", label: "Identité", icon: Building2 },
  { id: "immat", label: "Immatriculation", icon: Scale },
  { id: "banque", label: "Banque", icon: Landmark },
  { id: "adresse", label: "Adresse", icon: MapPinned },
  { id: "contact", label: "Contact", icon: Phone },
] as const;

type TabId = (typeof TABS)[number]["id"];

function Fields({ children, hidden }: { children: React.ReactNode; hidden?: boolean }) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2", hidden && "hidden")} aria-hidden={hidden || undefined}>
      {children}
    </div>
  );
}

export function CompanyDataButton({
  company,
  triggerClassName,
  triggerLabel = "Données société",
}: {
  company: CompanyFormValues;
  triggerClassName?: string;
  triggerLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<TabId>("identite");

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className={cn("bg-white", triggerClassName)}
        onClick={() => {
          setTab("identite");
          setOpen(true);
        }}
      >
        <Building2 className="size-4" aria-hidden />
        {triggerLabel}
      </Button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Fiche société"
        description="Renseignez les informations reprises sur les bulletins et les états de paie."
        className="max-w-3xl"
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden bg-white p-0"
      >
        <ActionForm
          action={updateCompany}
          className="flex min-h-0 flex-1 flex-col"
          onSuccess={() => {
            window.setTimeout(() => setOpen(false), 650);
          }}
        >
          <div className="shrink-0 border-b border-[#eef1ef] bg-[#fafbfa] px-4 pt-3 sm:px-6">
            <div role="tablist" aria-label="Sections de la fiche" className="flex gap-1 overflow-x-auto pb-3">
              {TABS.map((t) => {
                const Icon: LucideIcon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.id)}
                    className={cn(
                      "inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-white text-[#0b6b4f] shadow-sm ring-1 ring-[#e3e8e5]"
                        : "text-[#5b6b64] hover:bg-white/70 hover:text-[#14201b]",
                    )}
                  >
                    <Icon className={cn("size-3.5", active ? "text-[#c2410c]" : "text-[#8fa89f]")} aria-hidden />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6 sm:py-6">
            <Fields hidden={tab !== "identite"}>
              <LogoField hasLogo={company.hasLogo} logoVersion={company.logoVersion} />
              <Field label="Raison sociale *" name="legalName" className="sm:col-span-2">
                <Input
                  id="legalName"
                  name="legalName"
                  defaultValue={company.legalName}
                  required={tab === "identite"}
                  className={fieldControl}
                />
              </Field>
              <Field label="Sigle" name="sigle">
                <Input id="sigle" name="sigle" defaultValue={company.sigle} className={fieldControl} />
              </Field>
              <Field label="Forme juridique" name="formeJuridique">
                <Input
                  id="formeJuridique"
                  name="formeJuridique"
                  defaultValue={company.formeJuridique}
                  placeholder="SARL, SA, SAS…"
                  className={fieldControl}
                />
              </Field>
              <Field label="Activité" name="activite" className="sm:col-span-2">
                <Input id="activite" name="activite" defaultValue={company.activite} className={fieldControl} />
              </Field>
              <Field label="Effectif" name="effectif">
                <Input id="effectif" name="effectif" inputMode="numeric" defaultValue={company.effectif} className={fieldControl} />
              </Field>
              <Field label="Au capital de" name="capital">
                <Input
                  id="capital"
                  name="capital"
                  defaultValue={company.capital}
                  placeholder="10 000 000 FCFA"
                  className={fieldControl}
                />
              </Field>
            </Fields>

            <Fields hidden={tab !== "immat"}>
              <Field label="SIREN + NGI" name="sirenNgi">
                <Input id="sirenNgi" name="sirenNgi" defaultValue={company.sirenNgi} className={fieldControl} />
              </Field>
              <Field label="RCCM" name="rccm">
                <Input id="rccm" name="rccm" defaultValue={company.rccm} className={fieldControl} />
              </Field>
              <Field label="N° compte contribuable" name="taxId">
                <Input id="taxId" name="taxId" defaultValue={company.taxId} className={fieldControl} />
              </Field>
              <Field label="CNPS" name="cnpsNumber">
                <Input id="cnpsNumber" name="cnpsNumber" defaultValue={company.cnpsNumber} className={fieldControl} />
              </Field>
              <Field label="Code établissement" name="codeEtablissement">
                <Input
                  id="codeEtablissement"
                  name="codeEtablissement"
                  defaultValue={company.codeEtablissement}
                  className={fieldControl}
                />
              </Field>
              <Field label="Code activité" name="codeActivite">
                <Input id="codeActivite" name="codeActivite" defaultValue={company.codeActivite} className={fieldControl} />
              </Field>
              <Field label="APE / NAF" name="apeNaf">
                <Input id="apeNaf" name="apeNaf" defaultValue={company.apeNaf} className={fieldControl} />
              </Field>
              <Field label="Code NAF 2008" name="codeNaf2008">
                <Input id="codeNaf2008" name="codeNaf2008" defaultValue={company.codeNaf2008} className={fieldControl} />
              </Field>
              <Field label="Établissement principal" name="etablissementPrincipal">
                <Input
                  id="etablissementPrincipal"
                  name="etablissementPrincipal"
                  defaultValue={company.etablissementPrincipal}
                  className={fieldControl}
                />
              </Field>
            </Fields>

            <Fields hidden={tab !== "banque"}>
              <Field label="Banque" name="banque">
                <Input id="banque" name="banque" defaultValue={company.banque} className={fieldControl} />
              </Field>
              <Field label="Agence" name="agence">
                <Input id="agence" name="agence" defaultValue={company.agence} className={fieldControl} />
              </Field>
              <Field label="Compte" name="compte" className="sm:col-span-2">
                <Input id="compte" name="compte" defaultValue={company.compte} className={fieldControl} />
              </Field>
            </Fields>

            <Fields hidden={tab !== "adresse"}>
              <Field label="Adresse postale" name="adressePostale" className="sm:col-span-2">
                <Input id="adressePostale" name="adressePostale" defaultValue={company.adressePostale} className={fieldControl} />
              </Field>
              <Field label="Adresse complète" name="address" className="sm:col-span-2">
                <Textarea
                  id="address"
                  name="address"
                  defaultValue={company.address}
                  rows={3}
                  className="min-h-[5.5rem] rounded-xl border-[#dde3e0] bg-white shadow-none hover:border-[#c5d0cb] focus-visible:border-[#0b6b4f] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#0b6b4f]/25"
                />
              </Field>
              <Field label="Commune" name="city">
                <Input id="city" name="city" defaultValue={company.city} className={fieldControl} />
              </Field>
              <Field label="Code postal" name="codePostal">
                <Input id="codePostal" name="codePostal" defaultValue={company.codePostal} className={fieldControl} />
              </Field>
              <Field label="Code INSEE" name="codeInsee">
                <Input id="codeInsee" name="codeInsee" defaultValue={company.codeInsee} className={fieldControl} />
              </Field>
              <Field label="Pays" name="pays">
                <Input id="pays" name="pays" defaultValue={company.pays || "Côte d'Ivoire"} className={fieldControl} />
              </Field>
            </Fields>

            <Fields hidden={tab !== "contact"}>
              <Field label="E-mail" name="email" className="sm:col-span-2">
                <Input id="email" name="email" type="email" defaultValue={company.email} className={fieldControl} />
              </Field>
              <Field label="Tél. 1" name="phone">
                <Input id="phone" name="phone" defaultValue={company.phone} className={fieldControl} />
              </Field>
              <Field label="Tél. 2" name="tel2">
                <Input id="tel2" name="tel2" defaultValue={company.tel2} className={fieldControl} />
              </Field>
              <Field label="Confidentialité" name="confidentialite" className="sm:col-span-2">
                <Input
                  id="confidentialite"
                  name="confidentialite"
                  defaultValue={company.confidentialite}
                  placeholder="Mention ou niveau de confidentialité"
                  className={fieldControl}
                />
              </Field>
            </Fields>
          </div>

          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-[#e8ecea] bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-center text-xs text-[#8fa89f] sm:text-left">
              {TABS.find((t) => t.id === tab)?.label} · {TABS.findIndex((t) => t.id === tab) + 1}/{TABS.length}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" className={buttonVariants({ variant: "outline", size: "lg" })} onClick={() => setOpen(false)}>
                Annuler
              </button>
              <SubmitButton pendingLabel="Enregistrement…" size="lg" className="min-w-[11rem]">
                Enregistrer la fiche
              </SubmitButton>
            </div>
          </div>
        </ActionForm>
      </Modal>
    </>
  );
}
