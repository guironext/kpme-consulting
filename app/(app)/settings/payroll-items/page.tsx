import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatFcfa } from "@/lib/format";
import { ITEM_CALC, ITEM_KIND } from "@/lib/labels";
import type { PayrollItem } from "@/generated/prisma/client";
import { createItem, toggleItem, updateItem } from "../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Plan de paie" };

function ItemFields({ item, idPrefix }: { item?: PayrollItem; idPrefix: string }) {
  const id = (n: string) => `${idPrefix}-${n}`;
  const isNew = !item;
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="Code *" name="code" id={id("code")} hint={isNew ? "Majuscules, chiffres, _" : "Non modifiable"}>
        <Input id={id("code")} name="code" defaultValue={item?.code} required readOnly={!isNew} className={isNew ? "" : "bg-muted"} />
      </Field>
      <Field label="Libellé *" name="label" id={id("label")} className="sm:col-span-2">
        <Input id={id("label")} name="label" defaultValue={item?.label} required />
      </Field>
      <Field label="Type" name="kind" id={id("kind")}>
        <Select id={id("kind")} name="kind" defaultValue={item?.kind ?? "GAIN"}>
          {Object.entries(ITEM_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </Field>
      <Field label="Mode de calcul" name="calc" id={id("calc")}>
        <Select id={id("calc")} name="calc" defaultValue={item?.calc ?? "AMOUNT"}>
          {Object.entries(ITEM_CALC).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
      </Field>
      <Field label="Ordre d'affichage" name="sortOrder" id={id("order")}>
        <Input id={id("order")} name="sortOrder" type="number" defaultValue={item?.sortOrder ?? 50} />
      </Field>
      <Field label="Majoration HS (%)" name="overtimeCoefficientPercent" id={id("ot")} hint="Heures supplémentaires uniquement.">
        <Input id={id("ot")} name="overtimeCoefficientPercent" inputMode="decimal" defaultValue={item?.overtimeCoefficient ? String(Number(item.overtimeCoefficient) * 100) : ""} />
      </Field>
      <Field label="Plafond d'exonération (FCFA)" name="exemptCeiling" id={id("ex")} hint="Part du montant exonérée d'ITS et de CNPS.">
        <Input id={id("ex")} name="exemptCeiling" inputMode="numeric" defaultValue={item?.exemptCeiling ? String(Number(item.exemptCeiling)) : ""} />
      </Field>
      <Field label="Taux par défaut" name="defaultRate" id={id("rate")} hint="Quantité × taux, ou % du salaire de base.">
        <Input id={id("rate")} name="defaultRate" inputMode="decimal" defaultValue={item?.defaultRate ? String(Number(item.defaultRate)) : ""} />
      </Field>
      <Field
        label="Formule de calcul"
        name="defaultFormula"
        id={id("formula")}
        hint="Conservée sur toutes vos sociétés (même code). Ex. BASE * RATE / 100"
        className="sm:col-span-2"
      >
        <Input
          id={id("formula")}
          name="defaultFormula"
          defaultValue={item?.defaultFormula ?? ""}
          placeholder="BASE * RATE / 100"
          className="font-mono text-sm"
        />
      </Field>
      <Field label="Description" name="description" id={id("desc")} className="sm:col-span-3">
        <Input id={id("desc")} name="description" defaultValue={item?.description ?? ""} />
      </Field>
      <div className="flex flex-wrap items-center gap-5 text-sm sm:col-span-3">
        <label className="flex items-center gap-2"><input type="checkbox" name="taxable" defaultChecked={item?.taxable ?? true} className="size-4 accent-primary" /> Imposable (ITS)</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="cnpsSubject" defaultChecked={item?.cnpsSubject ?? true} className="size-4 accent-primary" /> Soumis CNPS</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="inKind" defaultChecked={item?.inKind ?? false} className="size-4 accent-primary" /> Avantage en nature</label>
      </div>
    </div>
  );
}

export default async function PayrollItemsPage() {
  const session = await requirePagePermission("settings:read");
  const canWrite = session.permissions.has("settings:write");
  const items = await db.payrollItem.findMany({
    where: { organizationId: session.organizationId },
    orderBy: [{ kind: "asc" }, { sortOrder: "asc" }],
  });

  return (
    <>
      <PageHeader
        title="Plan de paie"
        description={`Rubriques de gains et de retenues pour « ${session.organizationName} ». Les cotisations CNPS, CMU et l'ITS viennent des paramètres légaux.`}
      />
      <Card>
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th>Code</Th>
                <Th>Libellé</Th>
                <Th>Type</Th>
                <Th>Calcul</Th>
                <Th>Formule</Th>
                <Th>Imposable</Th>
                <Th>CNPS</Th>
                <Th className="text-right">Exonéré jusqu&apos;à</Th>
                <Th>État</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <Tr key={i.id} className={i.active ? "" : "opacity-60"}>
                  <Td className="font-mono text-xs">{i.code}</Td>
                  <Td>{i.label}{i.inKind ? <Badge tone="warning" className="ml-2">En nature</Badge> : null}</Td>
                  <Td>{ITEM_KIND[i.kind]}</Td>
                  <Td className="text-muted-foreground">{ITEM_CALC[i.calc]}</Td>
                  <Td className="max-w-[14rem] truncate font-mono text-xs text-muted-foreground" title={i.defaultFormula ?? undefined}>
                    {i.defaultFormula?.trim() || "—"}
                  </Td>
                  <Td>{i.kind === "GAIN" ? (i.taxable ? "Oui" : "Non") : "—"}</Td>
                  <Td>{i.kind === "GAIN" ? (i.cnpsSubject ? "Oui" : "Non") : "—"}</Td>
                  <Td className="num">{i.exemptCeiling ? formatFcfa(i.exemptCeiling) : "—"}</Td>
                  <Td><Badge tone={i.active ? "success" : "neutral"}>{i.active ? "Active" : "Inactive"}</Badge></Td>
                  <Td className="text-right">
                    {canWrite ? (
                      <form action={toggleItem.bind(null, i.id)}>
                        <Button type="submit" variant="ghost" size="sm">{i.active ? "Désactiver" : "Activer"}</Button>
                      </form>
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </TableWrap>
      </Card>

      {canWrite ? (
        <>
          <Card className="mt-6">
            <CardHeader title="Nouvelle rubrique" />
            <CardBody>
              <ActionForm action={createItem} className="flex flex-col gap-4" resetOnSuccess>
                <ItemFields idPrefix="new" />
                <div><SubmitButton pendingLabel="Création…">Créer la rubrique</SubmitButton></div>
              </ActionForm>
            </CardBody>
          </Card>

          <Card className="mt-6">
            <CardHeader title="Modifier une rubrique" description="Les bulletins déjà calculés ne changent pas : ils conservent leurs lignes." />
            <div className="divide-y divide-border">
              {items.map((i) => (
                <details key={i.id} className="px-5 py-3">
                  <summary className="cursor-pointer text-sm"><span className="font-mono text-xs">{i.code}</span> — {i.label}</summary>
                  <ActionForm action={updateItem.bind(null, i.id)} className="mt-4 flex flex-col gap-4">
                    <ItemFields item={i} idPrefix={`edit-${i.id}`} />
                    <div><SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton></div>
                  </ActionForm>
                </details>
              ))}
            </div>
          </Card>
        </>
      ) : null}
    </>
  );
}
