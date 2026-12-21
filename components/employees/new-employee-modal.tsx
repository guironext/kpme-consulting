"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Briefcase,
  CalendarDays,
  IdCard,
  MapPinned,
  Phone,
  Plus,
  Wallet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { createEmployee } from "@/app/(app)/employees/actions";
import type { EmployeeFormOptions } from "@/components/employees/employee-form";
import { ActionForm } from "@/components/ui/action-form";
import { buttonVariants, Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { SubmitButton } from "@/components/ui/submit-button";
import { CONTRACT_TYPES, GENDER, MARITAL_STATUS } from "@/lib/labels";
import { cn } from "@/lib/utils";

const TABS = [
  { id: "etat-civil", label: "État civil", icon: IdCard },
  { id: "coordonnees", label: "Coordonnées", icon: MapPinned },
  { id: "contact", label: "Contact", icon: Phone },
  { id: "poste", label: "Poste", icon: Briefcase },
  { id: "paie", label: "Paie", icon: Wallet },
  { id: "conge", label: "Congé", icon: CalendarDays },
] as const;

type TabId = (typeof TABS)[number]["id"];

const fieldControl =
  "h-11 rounded-xl border-[#dde3e0] bg-white shadow-none transition-[border-color,box-shadow] placeholder:text-[#9aaba3] hover:border-[#c5d0cb] focus-visible:border-[#0b6b4f] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[#0b6b4f]/25";

function Opt({ items, empty = "—" }: { items: { id: string; label: string }[]; empty?: string }) {
  return (
    <>
      <option value="">{empty}</option>
      {items.map((i) => (
        <option key={i.id} value={i.id}>
          {i.label}
        </option>
      ))}
    </>
  );
}

function Fields({ children, hidden }: { children: React.ReactNode; hidden?: boolean }) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2", hidden && "hidden")} aria-hidden={hidden || undefined}>
      {children}
    </div>
  );
}

export function NewEmployeeButton({
  options,
  canSalary,
  triggerClassName,
  defaultOpen = false,
}: {
  options: EmployeeFormOptions;
  canSalary: boolean;
  triggerClassName?: string;
  defaultOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<TabId>("etat-civil");

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  function close() {
    setOpen(false);
    if (!defaultOpen) return;
    const url = new URL(window.location.href);
    if (!url.searchParams.has("nouveau")) return;
    url.searchParams.delete("nouveau");
    const next = `${url.pathname}${url.search}${url.hash}`;
    router.replace(next);
  }

  return (
    <>
      <Button
        type="button"
        className={triggerClassName}
        onClick={() => {
          setTab("etat-civil");
          setOpen(true);
        }}
      >
        <Plus className="size-4" aria-hidden />
        Nouveau salarié
      </Button>

      <Modal
        open={open}
        onClose={close}
        title="Nouveau salarié"
        description="Fiche salarié — renseignez les onglets puis enregistrez."
        className="max-w-4xl"
        bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden bg-white p-0"
      >
        <ActionForm
          action={createEmployee}
          className="flex min-h-0 flex-1 flex-col"
          onSuccess={() => {
            window.setTimeout(() => {
              close();
              router.refresh();
            }, 500);
          }}
        >
          <input type="hidden" name="returnToList" value="1" />

          <div className="shrink-0 border-b border-[#eef1ef] bg-white px-4 pt-3 sm:px-6">
            <div role="tablist" aria-label="Sections de la fiche salarié" className="flex gap-1 overflow-x-auto pb-3">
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
                      "inline-flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-[#f3f5f4] text-[#0b6b4f] ring-1 ring-[#e3e8e5]"
                        : "text-[#5b6b64] hover:bg-[#f7faf8] hover:text-[#14201b]",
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
            <Fields hidden={tab !== "etat-civil"}>
              <Field label="Matricule *" name="matricule">
                <Input id="matricule" name="matricule" className={fieldControl} />
              </Field>
              <Field label="Nom *" name="lastName">
                <Input id="lastName" name="lastName" autoComplete="off" className={fieldControl} />
              </Field>
              <Field label="Prénoms *" name="firstName">
                <Input id="firstName" name="firstName" autoComplete="off" className={fieldControl} />
              </Field>
              <Field label="Sexe" name="gender">
                <Select id="gender" name="gender" defaultValue="" className={fieldControl}>
                  <option value="">—</option>
                  {Object.entries(GENDER).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Date de naissance" name="birthDate">
                <Input id="birthDate" name="birthDate" type="date" className={fieldControl} />
              </Field>
              <Field label="Lieu de naissance" name="birthPlace">
                <Input id="birthPlace" name="birthPlace" className={fieldControl} />
              </Field>
              <Field label="Nationalité" name="nationality">
                <Input id="nationality" name="nationality" defaultValue="Ivoirienne" className={fieldControl} />
              </Field>
              <Field label="Situation familiale" name="maritalStatus">
                <Select id="maritalStatus" name="maritalStatus" defaultValue="SINGLE" className={fieldControl}>
                  {Object.entries(MARITAL_STATUS).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Nombre d'enfants" name="childrenCount">
                <Input id="childrenCount" name="childrenCount" inputMode="numeric" defaultValue="0" min={0} max={20} className={fieldControl} />
              </Field>
            </Fields>

            <Fields hidden={tab !== "coordonnees"}>
              <Field label="Adresse complète" name="address" className="sm:col-span-2">
                <Input id="address" name="address" placeholder="Quartier, rue, villa…" className={fieldControl} />
              </Field>
            </Fields>

            <Fields hidden={tab !== "contact"}>
              <Field label="E-mail" name="email">
                <Input id="email" name="email" type="email" className={fieldControl} />
              </Field>
              <Field label="Téléphone" name="phone">
                <Input id="phone" name="phone" className={fieldControl} />
              </Field>
              <Field label="Personne à prévenir" name="emergencyContactName">
                <Input id="emergencyContactName" name="emergencyContactName" className={fieldControl} />
              </Field>
              <Field label="Tél. personne à prévenir" name="emergencyContactPhone">
                <Input id="emergencyContactPhone" name="emergencyContactPhone" className={fieldControl} />
              </Field>
            </Fields>

            <Fields hidden={tab !== "poste"}>
              <Field label="Date d'embauche *" name="hireDate">
                <Input id="hireDate" name="hireDate" type="date" className={fieldControl} />
              </Field>
              <Field label="Reprise d'ancienneté" name="seniorityDate" hint="Laisser vide = date d'embauche.">
                <Input id="seniorityDate" name="seniorityDate" type="date" className={fieldControl} />
              </Field>
              <Field label="Date de début de congé" name="leaveStartDate">
                <Input id="leaveStartDate" name="leaveStartDate" type="date" className={fieldControl} />
              </Field>
              <Field label="Date de retour de congé" name="leaveReturnDate">
                <Input id="leaveReturnDate" name="leaveReturnDate" type="date" className={fieldControl} />
              </Field>
              <Field label="N° CNPS" name="cnpsNumber">
                <Input id="cnpsNumber" name="cnpsNumber" className={fieldControl} />
              </Field>
              <Field label="Établissement" name="establishmentId">
                <Select id="establishmentId" name="establishmentId" defaultValue="" className={fieldControl}>
                  <Opt items={options.establishments.map((e) => ({ id: e.id, label: e.name }))} />
                </Select>
              </Field>
              <Field label="Service" name="departmentId">
                <Select id="departmentId" name="departmentId" defaultValue="" className={fieldControl}>
                  <Opt items={options.departments.map((d) => ({ id: d.id, label: d.name }))} />
                </Select>
              </Field>
              <Field label="Poste" name="positionId">
                <Select id="positionId" name="positionId" defaultValue="" className={fieldControl}>
                  <Opt items={options.positions.map((p) => ({ id: p.id, label: p.title }))} />
                </Select>
              </Field>
              <Field label="Responsable" name="managerId">
                <Select id="managerId" name="managerId" defaultValue="" className={fieldControl}>
                  <Opt items={options.managers} />
                </Select>
              </Field>
              <Field label="Type de contrat" name="contractType">
                <Select id="contractType" name="contractType" defaultValue="CDI" className={fieldControl}>
                  {Object.entries(CONTRACT_TYPES).map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Début de contrat" name="contractStart" hint="Défaut : date d'embauche.">
                <Input id="contractStart" name="contractStart" type="date" className={fieldControl} />
              </Field>
              <Field label="Fin de contrat (CDD)" name="contractEnd">
                <Input id="contractEnd" name="contractEnd" type="date" className={fieldControl} />
              </Field>
            </Fields>

            <Fields hidden={tab !== "paie"}>
              {canSalary ? (
                <>
                  <Field label="Salaire de base mensuel (FCFA)" name="baseSalary">
                    <Input id="baseSalary" name="baseSalary" inputMode="numeric" placeholder="300000" className={fieldControl} />
                  </Field>
                  <Field label="Catégorie / échelon" name="categoryId">
                    <Select id="categoryId" name="categoryId" defaultValue="" className={fieldControl}>
                      <Opt items={options.categories} />
                    </Select>
                  </Field>
                  <Field label="Heures hebdomadaires" name="weeklyHours">
                    <Input id="weeklyHours" name="weeklyHours" inputMode="decimal" defaultValue="40" className={fieldControl} />
                  </Field>
                </>
              ) : (
                <p className="sm:col-span-2 text-sm text-[#5b6b64]">
                  Vous n&apos;avez pas le droit de saisir le salaire. Un gestionnaire pourra le compléter ensuite.
                </p>
              )}
              <Field
                label="Nombre de parts (ITS)"
                name="taxParts"
                hint="1 célibataire, 2 marié(e), +0,5 par enfant à charge (max 5)."
              >
                <Input id="taxParts" name="taxParts" inputMode="decimal" defaultValue="1" className={fieldControl} />
              </Field>
              <Field label="Banque" name="bankName">
                <Input id="bankName" name="bankName" className={fieldControl} />
              </Field>
              <Field label="IBAN / n° de compte" name="iban" className="sm:col-span-2">
                <Input id="iban" name="iban" autoComplete="off" className={fieldControl} />
              </Field>
            </Fields>

            <Fields hidden={tab !== "conge"}>
              <Field
                label="Droits congés payés (jours)"
                name="leaveAccrued"
                hint="Solde initial de l'année en cours (congés payés)."
              >
                <Input id="leaveAccrued" name="leaveAccrued" inputMode="decimal" placeholder="26" className={fieldControl} />
              </Field>
              <Field label="Jours déjà pris" name="leaveTaken">
                <Input id="leaveTaken" name="leaveTaken" inputMode="decimal" defaultValue="0" className={fieldControl} />
              </Field>
              <p className="sm:col-span-2 text-sm leading-relaxed text-[#5b6b64]">
                Les soldes détaillés et les demandes de congé se gèrent ensuite depuis la fiche salarié. Compteur indicatif Côte
                d&apos;Ivoire : environ 2,2 jours / mois (26,4 j / an).
              </p>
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
              <SubmitButton pendingLabel="Création…" size="lg" className="min-w-[11rem]">
                Créer le salarié
              </SubmitButton>
            </div>
          </div>
        </ActionForm>
      </Modal>
    </>
  );
}
