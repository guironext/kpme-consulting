import { ActionForm } from "@/components/ui/action-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/form";
import { Notice, PageHeader } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { CompanyLogoField } from "@/components/settings/company-logo-field";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { toCompanyFormValues } from "@/lib/org/company-form";
import { updateCompany } from "./actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Société" };

export default async function CompanySettingsPage() {
  const session = await requirePagePermission("settings:read");
  const org = await db.organization.findUniqueOrThrow({ where: { id: session.organizationId } });
  const company = toCompanyFormValues(org);
  const canWrite = session.permissions.has("settings:write");

  return (
    <>
      <PageHeader
        title="Société"
        description={`Fiche de « ${session.organizationName} » — enregistrée pour cette société uniquement. Changez de société dans la barre pour modifier une autre.`}
      />
      {!canWrite ? (
        <Notice className="mb-4">Lecture seule : vous n&apos;avez pas le droit de modifier ces informations.</Notice>
      ) : null}
      <ActionForm action={updateCompany} className="space-y-6">
        <fieldset disabled={!canWrite} className="contents">
          <Card>
            <CardHeader title="Identité" description="Raison sociale, logo et activité." />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <CompanyLogoField hasLogo={company.hasLogo} logoVersion={company.logoVersion} />
              <Field label="Nom commercial" name="name">
                <Input id="name" name="name" defaultValue={org.name} />
              </Field>
              <Field label="Raison sociale *" name="legalName">
                <Input id="legalName" name="legalName" defaultValue={company.legalName} required />
              </Field>
              <Field label="Sigle" name="sigle">
                <Input id="sigle" name="sigle" defaultValue={company.sigle} />
              </Field>
              <Field label="Forme juridique" name="formeJuridique">
                <Input
                  id="formeJuridique"
                  name="formeJuridique"
                  defaultValue={company.formeJuridique}
                  placeholder="SARL, SA, SAS…"
                />
              </Field>
              <Field label="Activité" name="activite" className="sm:col-span-2">
                <Input id="activite" name="activite" defaultValue={company.activite} />
              </Field>
              <Field label="Effectif" name="effectif">
                <Input id="effectif" name="effectif" inputMode="numeric" defaultValue={company.effectif} />
              </Field>
              <Field label="Au capital de" name="capital">
                <Input id="capital" name="capital" defaultValue={company.capital} placeholder="10 000 000 FCFA" />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Immatriculation" description="Identifiants fiscaux et sociaux." />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="N° CNPS employeur" name="cnpsNumber">
                <Input id="cnpsNumber" name="cnpsNumber" defaultValue={company.cnpsNumber} />
              </Field>
              <Field label="N° compte contribuable" name="taxId">
                <Input id="taxId" name="taxId" defaultValue={company.taxId} />
              </Field>
              <Field label="RCCM" name="rccm">
                <Input id="rccm" name="rccm" defaultValue={company.rccm} />
              </Field>
              <Field label="SIREN + NGI" name="sirenNgi">
                <Input id="sirenNgi" name="sirenNgi" defaultValue={company.sirenNgi} />
              </Field>
              <Field label="Code établissement" name="codeEtablissement">
                <Input id="codeEtablissement" name="codeEtablissement" defaultValue={company.codeEtablissement} />
              </Field>
              <Field label="Code activité" name="codeActivite">
                <Input id="codeActivite" name="codeActivite" defaultValue={company.codeActivite} />
              </Field>
              <Field label="APE / NAF" name="apeNaf">
                <Input id="apeNaf" name="apeNaf" defaultValue={company.apeNaf} />
              </Field>
              <Field label="Code NAF 2008" name="codeNaf2008">
                <Input id="codeNaf2008" name="codeNaf2008" defaultValue={company.codeNaf2008} />
              </Field>
              <Field label="Établissement principal" name="etablissementPrincipal" className="sm:col-span-2">
                <Input
                  id="etablissementPrincipal"
                  name="etablissementPrincipal"
                  defaultValue={company.etablissementPrincipal}
                />
              </Field>
              <Field label="Régime d'imposition" name="taxRegime">
                <Input
                  id="taxRegime"
                  name="taxRegime"
                  defaultValue={org.taxRegime ?? ""}
                  placeholder="Réel normal, RSI…"
                />
              </Field>
              <Field
                label="Taux accident du travail (%)"
                name="workAccidentRate"
                hint="2 à 5 % selon le risque. Vide = taux légal par défaut."
              >
                <Input
                  id="workAccidentRate"
                  name="workAccidentRate"
                  inputMode="decimal"
                  defaultValue={org.workAccidentRate ? String(Number(org.workAccidentRate) * 100) : ""}
                />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Banque" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Banque" name="banque">
                <Input id="banque" name="banque" defaultValue={company.banque} />
              </Field>
              <Field label="Agence" name="agence">
                <Input id="agence" name="agence" defaultValue={company.agence} />
              </Field>
              <Field label="Compte" name="compte" className="sm:col-span-2">
                <Input id="compte" name="compte" defaultValue={company.compte} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Adresse" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="Adresse postale" name="adressePostale" className="sm:col-span-2">
                <Input id="adressePostale" name="adressePostale" defaultValue={company.adressePostale} />
              </Field>
              <Field label="Adresse complète" name="address" className="sm:col-span-2">
                <Textarea id="address" name="address" defaultValue={company.address} rows={3} />
              </Field>
              <Field label="Commune" name="city">
                <Input id="city" name="city" defaultValue={company.city} />
              </Field>
              <Field label="Code postal" name="codePostal">
                <Input id="codePostal" name="codePostal" defaultValue={company.codePostal} />
              </Field>
              <Field label="Code INSEE" name="codeInsee">
                <Input id="codeInsee" name="codeInsee" defaultValue={company.codeInsee} />
              </Field>
              <Field label="Pays" name="pays">
                <Input id="pays" name="pays" defaultValue={company.pays || "Côte d'Ivoire"} />
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Contact" />
            <CardBody className="grid gap-4 sm:grid-cols-2">
              <Field label="E-mail" name="email" className="sm:col-span-2">
                <Input id="email" name="email" type="email" defaultValue={company.email} />
              </Field>
              <Field label="Tél. 1" name="phone">
                <Input id="phone" name="phone" defaultValue={company.phone} />
              </Field>
              <Field label="Tél. 2" name="tel2">
                <Input id="tel2" name="tel2" defaultValue={company.tel2} />
              </Field>
              <Field label="Confidentialité" name="confidentialite" className="sm:col-span-2">
                <Input
                  id="confidentialite"
                  name="confidentialite"
                  defaultValue={company.confidentialite}
                  placeholder="Mention ou niveau de confidentialité"
                />
              </Field>
            </CardBody>
          </Card>

          {canWrite ? (
            <div className="flex justify-end">
              <SubmitButton pendingLabel="Enregistrement…">Enregistrer la société</SubmitButton>
            </div>
          ) : null}
        </fieldset>
      </ActionForm>
    </>
  );
}
