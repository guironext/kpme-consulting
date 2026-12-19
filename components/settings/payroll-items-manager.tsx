"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import {
  createItem,
  toggleItem,
  updateItem,
  updateItemCalc,
  updateItemCode,
  updateItemFormula,
  updateItemLabel,
} from "@/app/(app)/settings/actions";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { formatFcfa } from "@/lib/format";
import { ITEM_CALC, ITEM_TYPE_OPTIONS, isExceptionalPayrollItem, isNonSoumisePayrollItem, itemTypeLabel, itemTypeUi } from "@/lib/labels";

export type EditablePayrollItem = {
  id: string;
  code: string;
  label: string;
  description: string | null;
  kind: "GAIN" | "DEDUCTION";
  calc: "AMOUNT" | "OVERTIME" | "ABSENCE_DAYS" | "RATE_OF_BASE";
  taxable: boolean;
  cnpsSubject: boolean;
  inKind: boolean;
  exemptCeiling: string | null;
  defaultRate: string | null;
  defaultFormula: string | null;
  overtimeCoefficient: string | null;
  sortOrder: number;
  active: boolean;
};

function ItemFields({
  item,
  idPrefix,
  allowCodeEdit,
  codeOptions,
}: {
  item?: EditablePayrollItem;
  idPrefix: string;
  allowCodeEdit: boolean;
  /** Codes from PayrollItem.code in Prisma (current company). */
  codeOptions?: string[];
}) {
  const id = (n: string) => `${idPrefix}-${n}`;
  const listId = `${idPrefix}-payroll-item-codes`;
  const codes = codeOptions ?? [];
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field
        label="Code *"
        name="code"
        id={id("code")}
        hint={
          allowCodeEdit
            ? "Code ASCII numérique uniquement (ex. 1000, 1020)."
            : undefined
        }
      >
        <Input
          id={id("code")}
          name="code"
          defaultValue={item?.code}
          required
          maxLength={10}
          inputMode="numeric"
          pattern="[0-9]*"
          list={listId}
          autoComplete="off"
          className="font-mono"
        />
        <datalist id={listId}>
          {codes.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field label="Libellé *" name="label" id={id("label")} className="sm:col-span-2">
        <Input id={id("label")} name="label" defaultValue={item?.label} required />
      </Field>
      <Field label="Type" name="kind" id={id("kind")} hint="Gain, retenue, ou non imposable (hors ITS / CNPS).">
        <Select id={id("kind")} name="kind" required defaultValue={item ? itemTypeUi(item) : ""}>
          {ITEM_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value || "empty"} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Mode de calcul" name="calc" id={id("calc")}>
        <Select id={id("calc")} name="calc" defaultValue={item?.calc ?? "AMOUNT"}>
          {Object.entries(ITEM_CALC).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Ordre d'affichage" name="sortOrder" id={id("order")}>
        <Input id={id("order")} name="sortOrder" type="number" defaultValue={item?.sortOrder ?? 50} />
      </Field>
      <Field
        label="Majoration HS (%)"
        name="overtimeCoefficientPercent"
        id={id("ot")}
        hint="Heures supplémentaires uniquement."
      >
        <Input
          id={id("ot")}
          name="overtimeCoefficientPercent"
          inputMode="decimal"
          defaultValue={
            item?.overtimeCoefficient ? String(Number(item.overtimeCoefficient) * 100) : ""
          }
        />
      </Field>
      <Field
        label="Plafond d'exonération (FCFA)"
        name="exemptCeiling"
        id={id("ex")}
        hint="Part du montant exonérée d'ITS et de CNPS."
      >
        <Input
          id={id("ex")}
          name="exemptCeiling"
          inputMode="numeric"
          defaultValue={item?.exemptCeiling ? String(Number(item.exemptCeiling)) : ""}
        />
      </Field>
      <Field
        label="Taux par défaut"
        name="defaultRate"
        id={id("rate")}
        hint="Quantité × taux, ou % du salaire de base."
      >
        <Input
          id={id("rate")}
          name="defaultRate"
          inputMode="decimal"
          defaultValue={item?.defaultRate ? String(Number(item.defaultRate)) : ""}
        />
      </Field>
      <Field
        label="Formule de calcul"
        name="defaultFormula"
        id={id("formula")}
        hint={
          codes.length > 0
            ? `Conservée sur toutes vos sociétés. Référez un code PayrollItem (ex. ${codes[0]}).`
            : "Conservée sur toutes vos sociétés (même code). Ex. BASE * RATE / 100"
        }
        className="sm:col-span-2"
      >
        <Input
          id={id("formula")}
          name="defaultFormula"
          defaultValue={item?.defaultFormula ?? ""}
          list={listId}
          autoComplete="off"
          placeholder="BASE * RATE / 100"
          className="font-mono text-sm"
        />
      </Field>
      <Field label="Description" name="description" id={id("desc")} className="sm:col-span-3">
        <Input id={id("desc")} name="description" defaultValue={item?.description ?? ""} />
      </Field>
      <div className="flex flex-wrap items-center gap-5 text-sm sm:col-span-3">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="taxable"
            defaultChecked={item?.taxable ?? true}
            className="size-4 accent-primary"
          />{" "}
          Imposable (ITS)
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="cnpsSubject"
            defaultChecked={item?.cnpsSubject ?? true}
            className="size-4 accent-primary"
          />{" "}
          Soumis CNPS
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="inKind"
            defaultChecked={item?.inKind ?? false}
            className="size-4 accent-primary"
          />{" "}
          Avantage en nature
        </label>
      </div>
    </div>
  );
}

/** Full plan-de-paie editor: list, inline edit of any field, create, activate/deactivate. */
export function PayrollItemsManager({ items }: { items: EditablePayrollItem[] }) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = items.find((i) => i.id === editingId) ?? null;
  const codeOptions = [
    ...new Set(items.map((i) => i.code.trim().toUpperCase()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const codesListId = "payroll-item-codes-inline";
  const submittedItems = items.filter((i) => !isNonSoumisePayrollItem(i) && !isExceptionalPayrollItem(i));
  const exceptionalItems = items.filter((i) => isExceptionalPayrollItem(i) && !isNonSoumisePayrollItem(i));
  const nonSoumiseItems = items.filter((i) => isNonSoumisePayrollItem(i));

  const renderItemRow = (i: EditablePayrollItem) => (
                <Tr key={i.id} className={i.active ? undefined : "opacity-60"}>
                  <Td className="align-middle">
                    <ActionForm
                      action={updateItemCode.bind(null, i.id)}
                      className="flex min-w-[8.5rem] items-center gap-1.5"
                    >
                      <Input
                        name="code"
                        defaultValue={i.code}
                        required
                        maxLength={10}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        list={codesListId}
                        autoComplete="off"
                        aria-label={`Code ${i.label}`}
                        title="Code ASCII numérique (ex. 1020) — Entrée ou OK"
                        className="h-8 w-[7.5rem] font-mono text-xs"
                      />
                      <Button type="submit" size="sm" variant="secondary" className="h-8 shrink-0 px-2">
                        OK
                      </Button>
                    </ActionForm>
                  </Td>
                  <Td className="align-middle">
                    <ActionForm
                      action={updateItemLabel.bind(null, i.id)}
                      className="flex min-w-[12rem] items-center gap-1.5"
                    >
                      <Input
                        name="label"
                        defaultValue={i.label}
                        required
                        maxLength={120}
                        aria-label={`Libellé ${i.code}`}
                        title="Modifier le libellé puis Entrée ou OK"
                        className="h-8 min-w-[10rem] flex-1 text-sm"
                      />
                      <Button type="submit" size="sm" variant="secondary" className="h-8 shrink-0 px-2">
                        OK
                      </Button>
                    </ActionForm>
                    {i.inKind ? (
                      <Badge tone="warning" className="mt-1">
                        En nature
                      </Badge>
                    ) : null}
                  </Td>
                  <Td>{itemTypeLabel(i)}</Td>
                  <Td className="align-middle">
                    <ActionForm
                      action={updateItemCalc.bind(null, i.id)}
                      className="flex min-w-[11rem] items-center gap-1.5"
                    >
                      <Select
                        name="calc"
                        defaultValue={i.calc}
                        required
                        aria-label={`Calcul ${i.code}`}
                        className="h-8 min-w-[9rem] flex-1 text-xs"
                      >
                        {Object.entries(ITEM_CALC).map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </Select>
                      <Button type="submit" size="sm" variant="secondary" className="h-8 shrink-0 px-2">
                        OK
                      </Button>
                    </ActionForm>
                  </Td>
                  <Td className="align-middle">
                    <ActionForm
                      action={updateItemFormula.bind(null, i.id)}
                      className="flex min-w-[11rem] items-center gap-1.5"
                    >
                      <Input
                        name="defaultFormula"
                        defaultValue={i.defaultFormula ?? ""}
                        maxLength={200}
                        list={codesListId}
                        autoComplete="off"
                        aria-label={`Formule ${i.code}`}
                        placeholder="BASE * RATE / 100"
                        title="Formule : BASE, RATE ou un code PayrollItem — Entrée ou OK"
                        className="h-8 min-w-[9rem] flex-1 font-mono text-xs"
                      />
                      <Button type="submit" size="sm" variant="secondary" className="h-8 shrink-0 px-2">
                        OK
                      </Button>
                    </ActionForm>
                  </Td>
                  <Td>{i.kind === "GAIN" ? (i.taxable ? "Oui" : "Non") : "—"}</Td>
                  <Td>{i.kind === "GAIN" ? (i.cnpsSubject ? "Oui" : "Non") : "—"}</Td>
                  <Td className="num">{i.exemptCeiling ? formatFcfa(i.exemptCeiling) : "—"}</Td>
                  <Td>
                    <Badge tone={i.active ? "success" : "neutral"}>
                      {i.active ? "Active" : "Inactive"}
                    </Badge>
                  </Td>
                  <Td className="text-right align-middle">
                    <div className="inline-flex shrink-0 items-center gap-2">
                      <Button
                        type="button"
                        variant={editingId === i.id ? "secondary" : "outline"}
                        size="sm"
                        className="shrink-0"
                        onClick={() => setEditingId(editingId === i.id ? null : i.id)}
                      >
                        <Pencil className="size-3.5 shrink-0" aria-hidden />
                        <span>{editingId === i.id ? "Fermer" : "Modifier"}</span>
                      </Button>
                      <form action={toggleItem.bind(null, i.id)} className="shrink-0">
                        <Button type="submit" variant="ghost" size="sm" className="shrink-0">
                          {i.active ? "Désactiver" : "Activer"}
                        </Button>
                      </form>
                    </div>
                  </Td>
                </Tr>
  );

  return (
    <div className="flex flex-col gap-6">
      <datalist id={codesListId}>
        {codeOptions.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <Card>
        <CardHeader
          title="Rubriques"
          description="Colonne Code : codes ASCII numériques de PayrollItem (ex. 1000, 1020). Modifiez puis OK."
        />
        <TableWrap>
          <Table>
            <thead>
              <tr>
                <Th className="min-w-[9rem]">Code</Th>
                <Th className="min-w-[14rem]">Libellé</Th>
                <Th>Type</Th>
                <Th className="min-w-[12rem]">Calcul</Th>
                <Th className="min-w-[12rem]">Formule</Th>
                <Th>Imposable</Th>
                <Th>CNPS</Th>
                <Th className="text-right">Exonéré jusqu&apos;à</Th>
                <Th>État</Th>
                <Th className="w-[1%] whitespace-nowrap text-right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {submittedItems.map(renderItemRow)}
              {exceptionalItems.length > 0 ? (
                <Tr className="hover:bg-transparent">
                  <Td
                    colSpan={10}
                    className="bg-muted/60 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    Exceptionnelle
                  </Td>
                </Tr>
              ) : null}
              {exceptionalItems.map(renderItemRow)}
              {nonSoumiseItems.length > 0 ? (
                <Tr className="hover:bg-transparent">
                  <Td
                    colSpan={10}
                    className="bg-muted/60 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    Non imposable
                  </Td>
                </Tr>
              ) : null}
              {nonSoumiseItems.map(renderItemRow)}
            </tbody>
          </Table>
        </TableWrap>

        {editing ? (
          <div className="border-t border-border bg-muted/30 p-5">
            <div className="mb-4">
              <p className="text-sm font-semibold">
                Modifier <span className="font-mono text-xs">{editing.code}</span> — {editing.label}
              </p>
              <p className="text-xs text-muted-foreground">
                Tous les champs sont modifiables. Code, libellé et formule sont reportés sur les
                bulletins des périodes non clôturées.
              </p>
            </div>
            <ActionForm
              key={editing.id}
              action={updateItem.bind(null, editing.id)}
              className="flex flex-col gap-4"
              onSuccess={() => setEditingId(null)}
            >
              <ItemFields
                item={editing}
                idPrefix={`edit-${editing.id}`}
                allowCodeEdit
                codeOptions={codeOptions}
              />
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <SubmitButton pendingLabel="Enregistrement…">Enregistrer les modifications</SubmitButton>
                <Button type="button" variant="outline" className="shrink-0" onClick={() => setEditingId(null)}>
                  Annuler
                </Button>
              </div>
            </ActionForm>
          </div>
        ) : null}
      </Card>

      <Card>
        <CardHeader title="Nouvelle rubrique" />
        <CardBody>
          <ActionForm action={createItem} className="flex flex-col gap-4" resetOnSuccess>
            <ItemFields idPrefix="new" allowCodeEdit codeOptions={codeOptions} />
            <div>
              <SubmitButton pendingLabel="Création…">Créer la rubrique</SubmitButton>
            </div>
          </ActionForm>
        </CardBody>
      </Card>
    </div>
  );
}
