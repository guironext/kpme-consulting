import Link from "next/link";
import { ActionForm } from "@/components/ui/action-form";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import type { ActionState } from "@/lib/actions";
import { CONTRACT_TYPES, GENDER, MARITAL_STATUS } from "@/lib/labels";

export interface EmployeeFormOptions {
  establishments: { id: string; name: string }[];
  departments: { id: string; name: string }[];
  positions: { id: string; title: string }[];
  managers: { id: string; label: string }[];
  categories: { id: string; label: string }[];
}

export interface EmployeeFormValues {
  matricule?: string;
  firstName?: string;
  lastName?: string;
  gender?: string | null;
  birthDate?: string;
  birthPlace?: string | null;
  nationality?: string | null;
  maritalStatus?: string;
  childrenCount?: string;
  taxParts?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  cnpsNumber?: string | null;
  hireDate?: string;
  seniorityDate?: string;
  exitDate?: string;
  leaveStartDate?: string;
  leaveReturnDate?: string;
  status?: string;
  establishmentId?: string | null;
  departmentId?: string | null;
  positionId?: string | null;
  managerId?: string | null;
  bankName?: string | null;
  ibanLast4?: string | null;
}

type Action = (state: ActionState, formData: FormData) => Promise<ActionState>;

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

export function EmployeeForm({
  action,
  values = {},
  options,
  mode,
  canSalary,
  cancelHref,
}: {
  action: Action;
  values?: EmployeeFormValues;
  options: EmployeeFormOptions;
  mode: "create" | "edit";
  canSalary: boolean;
  cancelHref: string;
}) {
  const v = values;
  return (
    <ActionForm action={action} className="flex flex-col gap-6">
      <Card>
        <CardHeader title="Identité" />
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Matricule *" name="matricule">
            <Input id="matricule" name="matricule" defaultValue={v.matricule} required />
          </Field>
          <Field label="Nom *" name="lastName">
            <Input id="lastName" name="lastName" defaultValue={v.lastName} required autoComplete="off" />
          </Field>
          <Field label="Prénoms *" name="firstName">
            <Input id="firstName" name="firstName" defaultValue={v.firstName} required autoComplete="off" />
          </Field>
          <Field label="Sexe" name="gender">
            <Select id="gender" name="gender" defaultValue={v.gender ?? ""}>
              <option value="">—</option>
              {Object.entries(GENDER).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
          </Field>
          <Field label="Date de naissance" name="birthDate">
            <Input id="birthDate" name="birthDate" type="date" defaultValue={v.birthDate} />
          </Field>
          <Field label="Lieu de naissance" name="birthPlace">
            <Input id="birthPlace" name="birthPlace" defaultValue={v.birthPlace ?? ""} />
          </Field>
          <Field label="Nationalité" name="nationality">
            <Input id="nationality" name="nationality" defaultValue={v.nationality ?? "Ivoirienne"} />
          </Field>
          <Field label="Situation familiale" name="maritalStatus">
            <Select id="maritalStatus" name="maritalStatus" defaultValue={v.maritalStatus ?? "SINGLE"}>
              {Object.entries(MARITAL_STATUS).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </Select>
          </Field>
          <Field label="Nombre d'enfants" name="childrenCount">
            <Input
              id="childrenCount"
              name="childrenCount"
              inputMode="numeric"
              defaultValue={v.childrenCount ?? "0"}
              min={0}
              max={20}
            />
          </Field>
          <Field
            label="Nombre de parts (quotient familial)"
            name="taxParts"
            hint="1 célibataire, 2 marié(e), +0,5 par enfant à charge (max 5) — à valider avec votre expert paie."
          >
            <Input id="taxParts" name="taxParts" inputMode="decimal" defaultValue={v.taxParts ?? "1"} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Coordonnées" />
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Adresse" name="address" className="sm:col-span-2 lg:col-span-3">
            <Input id="address" name="address" defaultValue={v.address ?? ""} />
          </Field>
          <Field label="E-mail" name="email">
            <Input id="email" name="email" type="email" defaultValue={v.email ?? ""} />
          </Field>
          <Field label="Téléphone" name="phone">
            <Input id="phone" name="phone" defaultValue={v.phone ?? ""} />
          </Field>
          <Field label="Personne à prévenir" name="emergencyContactName">
            <Input id="emergencyContactName" name="emergencyContactName" defaultValue={v.emergencyContactName ?? ""} />
          </Field>
          <Field label="Tél. personne à prévenir" name="emergencyContactPhone">
            <Input id="emergencyContactPhone" name="emergencyContactPhone" defaultValue={v.emergencyContactPhone ?? ""} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Emploi" />
        <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Date d'embauche *" name="hireDate">
            <Input id="hireDate" name="hireDate" type="date" defaultValue={v.hireDate} required />
          </Field>
          <Field label="Reprise d'ancienneté (date)" name="seniorityDate" hint="Laisser vide = date d'embauche.">
            <Input id="seniorityDate" name="seniorityDate" type="date" defaultValue={v.seniorityDate} />
          </Field>
          <Field label="Date de début de congé" name="leaveStartDate">
            <Input id="leaveStartDate" name="leaveStartDate" type="date" defaultValue={v.leaveStartDate} />
          </Field>
          <Field label="Date de retour de congé" name="leaveReturnDate">
            <Input id="leaveReturnDate" name="leaveReturnDate" type="date" defaultValue={v.leaveReturnDate} />
          </Field>
          {mode === "edit" ? (
            <>
              <Field label="Date de sortie" name="exitDate">
                <Input id="exitDate" name="exitDate" type="date" defaultValue={v.exitDate} />
              </Field>
              <Field label="Statut" name="status">
                <Select id="status" name="status" defaultValue={v.status ?? "ACTIVE"}>
                  <option value="ACTIVE">Actif</option>
                  <option value="SUSPENDED">Suspendu</option>
                  <option value="LEFT">Sorti</option>
                </Select>
              </Field>
            </>
          ) : null}
          <Field label="N° CNPS du salarié" name="cnpsNumber">
            <Input id="cnpsNumber" name="cnpsNumber" defaultValue={v.cnpsNumber ?? ""} />
          </Field>
          <Field label="Établissement" name="establishmentId">
            <Select id="establishmentId" name="establishmentId" defaultValue={v.establishmentId ?? ""}>
              <Opt items={options.establishments.map((e) => ({ id: e.id, label: e.name }))} />
            </Select>
          </Field>
          <Field label="Service" name="departmentId">
            <Select id="departmentId" name="departmentId" defaultValue={v.departmentId ?? ""}>
              <Opt items={options.departments.map((d) => ({ id: d.id, label: d.name }))} />
            </Select>
          </Field>
          <Field label="Poste" name="positionId">
            <Select id="positionId" name="positionId" defaultValue={v.positionId ?? ""}>
              <Opt items={options.positions.map((p) => ({ id: p.id, label: p.title }))} />
            </Select>
          </Field>
          <Field label="Responsable (manager)" name="managerId">
            <Select id="managerId" name="managerId" defaultValue={v.managerId ?? ""}>
              <Opt items={options.managers} />
            </Select>
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Coordonnées bancaires" description="Le numéro de compte est chiffré avant stockage." />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Banque" name="bankName">
            <Input id="bankName" name="bankName" defaultValue={v.bankName ?? ""} />
          </Field>
          <Field
            label="IBAN / numéro de compte"
            name="iban"
            hint={v.ibanLast4 ? `Enregistré (…${v.ibanLast4}). Laisser vide pour le conserver.` : undefined}
          >
            <Input id="iban" name="iban" autoComplete="off" placeholder={v.ibanLast4 ? "••••••••" : ""} />
          </Field>
        </CardBody>
      </Card>

      {mode === "create" && canSalary ? (
        <Card>
          <CardHeader title="Premier contrat" description="Optionnel : vous pourrez le saisir plus tard depuis la fiche." />
          <CardBody className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Type de contrat" name="contractType">
              <Select id="contractType" name="contractType" defaultValue="CDI">
                {Object.entries(CONTRACT_TYPES).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </Select>
            </Field>
            <Field label="Début (défaut : embauche)" name="contractStart">
              <Input id="contractStart" name="contractStart" type="date" />
            </Field>
            <Field label="Fin (CDD)" name="contractEnd">
              <Input id="contractEnd" name="contractEnd" type="date" />
            </Field>
            <Field label="Salaire de base mensuel (FCFA)" name="baseSalary">
              <Input id="baseSalary" name="baseSalary" inputMode="numeric" placeholder="300000" />
            </Field>
            <Field label="Catégorie / échelon" name="categoryId">
              <Select id="categoryId" name="categoryId">
                <Opt items={options.categories} />
              </Select>
            </Field>
          </CardBody>
        </Card>
      ) : null}

      <div className="flex justify-end gap-2">
        <Link href={cancelHref} className={buttonVariants({ variant: "outline" })}>Annuler</Link>
        <SubmitButton pendingLabel="Enregistrement…">
          {mode === "create" ? "Créer le salarié" : "Enregistrer"}
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
