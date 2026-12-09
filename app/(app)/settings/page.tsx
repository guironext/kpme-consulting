import { ActionForm } from "@/components/ui/action-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/form";
import { Notice, PageHeader } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { updateCompany } from "./actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Société" };

export default async function CompanySettingsPage() {
  const session = await requirePagePermission("settings:read");
  const org = await db.organization.findUniqueOrThrow({ where: { id: session.organizationId } });
  const canWrite = session.permissions.has("settings:write");

  return (
    <>
      <PageHeader title="Paramètres" description="Informations légales de la société, reprises sur les bulletins et les états." />
      {!canWrite ? <Notice className="mb-4">Lecture seule : seul un administrateur peut modifier ces informations.</Notice> : null}
      <ActionForm action={updateCompany}>
        <fieldset disabled={!canWrite} className="contents">
          <Card>
            <CardHeader title="Société" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Nom commercial *" name="name"><Input id="name" name="name" defaultValue={org.name} required /></Field>
              <Field label="Raison sociale" name="legalName"><Input id="legalName" name="legalName" defaultValue={org.legalName ?? ""} /></Field>
              <Field label="N° CNPS employeur" name="cnpsNumber"><Input id="cnpsNumber" name="cnpsNumber" defaultValue={org.cnpsNumber ?? ""} /></Field>
              <Field label="N° compte contribuable" name="taxId"><Input id="taxId" name="taxId" defaultValue={org.taxId ?? ""} /></Field>
              <Field label="Régime d'imposition" name="taxRegime"><Input id="taxRegime" name="taxRegime" defaultValue={org.taxRegime ?? ""} placeholder="Réel normal, RSI…" /></Field>
              <Field label="Taux accident du travail (%)" name="workAccidentRate" hint="2 à 5 % selon le risque. Vide = taux légal par défaut.">
                <Input id="workAccidentRate" name="workAccidentRate" inputMode="decimal" defaultValue={org.workAccidentRate ? String(Number(org.workAccidentRate) * 100) : ""} />
              </Field>
              <Field label="Adresse" name="address"><Input id="address" name="address" defaultValue={org.address ?? ""} /></Field>
              <Field label="Ville" name="city"><Input id="city" name="city" defaultValue={org.city ?? ""} /></Field>
              <Field label="Téléphone" name="phone"><Input id="phone" name="phone" defaultValue={org.phone ?? ""} /></Field>
              <Field label="E-mail" name="email"><Input id="email" name="email" type="email" defaultValue={org.email ?? ""} /></Field>
            </CardBody>
          </Card>
          {canWrite ? <div className="mt-4 flex justify-end"><SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton></div> : null}
        </fieldset>
      </ActionForm>
    </>
  );
}
