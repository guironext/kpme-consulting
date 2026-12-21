"use client";

import { useMemo, useState } from "react";
import { addRecurring } from "@/app/(app)/employees/actions";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { toIsoDate } from "@/lib/format";
import { isExceptionalPayrollItem, isNonSoumisePayrollItem } from "@/lib/labels";

export type RecurringItemOption = {
  id: string;
  code: string;
  label: string;
  kind: "GAIN" | "DEDUCTION";
  calc: "AMOUNT" | "OVERTIME" | "ABSENCE_DAYS" | "RATE_OF_BASE";
  taxable: boolean;
  cnpsSubject: boolean;
  active: boolean;
};

const VALUE_FIELD = {
  AMOUNT: { name: "amount", label: "Montant (FCFA)", placeholder: "30 000" },
  OVERTIME: { name: "quantity", label: "Heures", placeholder: "8" },
  ABSENCE_DAYS: { name: "quantity", label: "Jours", placeholder: "1" },
  RATE_OF_BASE: { name: "rate", label: "Taux (%)", placeholder: "10" },
} as const;

function optionLabel(item: RecurringItemOption, taken: boolean): string {
  const flags = [taken ? "déjà présent" : null, item.active ? null : "inactive"].filter(Boolean);
  return `${item.code} — ${item.label}${flags.length ? ` (${flags.join(", ")})` : ""}`;
}

/** Add a recurring payroll element — pick any plan rubrique or create a new one. */
export function AddRecurringForm({
  employeeId,
  items,
  takenItemIds,
}: {
  employeeId: string;
  items: RecurringItemOption[];
  /** Rubriques already on this employee (still offered, with a hint). */
  takenItemIds: string[];
}) {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [itemId, setItemId] = useState("");
  const taken = new Set(takenItemIds);
  const today = toIsoDate(new Date());
  const selected = items.find((item) => item.id === itemId);
  const calc = mode === "new" ? "AMOUNT" : (selected?.calc ?? "AMOUNT");
  const valueField = VALUE_FIELD[calc];

  const groups = useMemo(() => {
    const plan = items.filter((item) => !isNonSoumisePayrollItem(item) && !isExceptionalPayrollItem(item));
    const exceptional = items.filter((item) => isExceptionalPayrollItem(item) && !isNonSoumisePayrollItem(item));
    const nonImposable = items.filter((item) => isNonSoumisePayrollItem(item));
    return [
      { label: "Rubriques", items: plan },
      { label: "Exceptionnelle", items: exceptional },
      { label: "Non imposable", items: nonImposable },
    ].filter((group) => group.items.length > 0);
  }, [items]);

  return (
    <div className="border-t border-border p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Ajouter un élément récurrent</p>
          <p className="text-xs text-muted-foreground">
            Toutes les rubriques du plan de paie sont disponibles. Vous pouvez aussi créer une nouvelle rubrique.
          </p>
        </div>
        <div className="flex rounded-md border border-border p-0.5 text-xs">
          <button
            type="button"
            className={`rounded px-3 py-1.5 font-medium ${mode === "existing" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            onClick={() => setMode("existing")}
          >
            Rubrique existante
          </button>
          <button
            type="button"
            className={`rounded px-3 py-1.5 font-medium ${mode === "new" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            onClick={() => setMode("new")}
          >
            Nouvelle rubrique
          </button>
        </div>
      </div>

      <ActionForm
        key={mode}
        action={addRecurring.bind(null, employeeId)}
        className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-6"
        resetOnSuccess
        onSuccess={() => setItemId("")}
      >
        <input type="hidden" name="mode" value={mode} />

        {mode === "existing" ? (
          <Field label="Rubrique" name="itemId" className="sm:col-span-2 lg:col-span-2">
            <Select
              id="itemId"
              name="itemId"
              required
              value={itemId}
              onChange={(event) => setItemId(event.target.value)}
            >
              <option value="" disabled>
                Choisir une rubrique…
              </option>
              {groups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {optionLabel(item, taken.has(item.id))}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
        ) : (
          <>
            <Field label="Code" name="newCode" hint="Code ASCII numérique, ex. 1020">
              <Input
                id="newCode"
                name="newCode"
                required
                maxLength={10}
                inputMode="numeric"
                pattern="[0-9]*"
                className="font-mono"
                placeholder="1020"
              />
            </Field>
            <Field label="Libellé" name="newLabel" className="sm:col-span-1 lg:col-span-1">
              <Input id="newLabel" name="newLabel" required maxLength={120} placeholder="Nouvelle prime" />
            </Field>
            <Field label="Type" name="newKind">
              <Select id="newKind" name="newKind" defaultValue="GAIN" required>
                <option value="GAIN">Gain</option>
                <option value="DEDUCTION">Retenue</option>
              </Select>
            </Field>
          </>
        )}

        <Field label={valueField.label} name={valueField.name}>
          <Input
            id={valueField.name}
            name={valueField.name}
            inputMode="decimal"
            required
            placeholder={valueField.placeholder}
          />
        </Field>
        <Field label="À partir du" name="startDate" id="startDate-rec">
          <Input id="startDate-rec" name="startDate" type="date" required defaultValue={today} />
        </Field>
        <Field label="Jusqu’au (optionnel)" name="endDate" id="endDate-rec">
          <Input id="endDate-rec" name="endDate" type="date" />
        </Field>
        <div className="lg:col-span-6">
          <SubmitButton pendingLabel="Ajout…">
            {mode === "new" ? "Créer et ajouter" : "Ajouter l’élément"}
          </SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}
