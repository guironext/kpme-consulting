"use client";

import { useState } from "react";
import { addRecurring } from "@/app/(app)/employees/actions";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { toIsoDate } from "@/lib/format";

export type RecurringItemOption = {
  id: string;
  code: string;
  label: string;
  kind: "GAIN" | "DEDUCTION";
};

/** Add a recurring payroll element — pick an existing rubrique or create a new one. */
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
  const gains = items.filter((i) => i.kind === "GAIN");
  const deductions = items.filter((i) => i.kind === "DEDUCTION");
  const taken = new Set(takenItemIds);
  const today = toIsoDate(new Date());

  return (
    <div className="border-t border-border p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium">Ajouter un élément récurrent</p>
          <p className="text-xs text-muted-foreground">
            Gains ou retenues appliqués chaque mois. Vous pouvez aussi créer une nouvelle rubrique.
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
      >
        <input type="hidden" name="mode" value={mode} />

        {mode === "existing" ? (
          <Field label="Rubrique" name="itemId" className="sm:col-span-2 lg:col-span-2">
            <Select id="itemId" name="itemId" required defaultValue="">
              <option value="" disabled>
                Choisir une rubrique…
              </option>
              {gains.length > 0 ? (
                <optgroup label="Gains">
                  {gains.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.code} — {i.label}
                      {taken.has(i.id) ? " (déjà présent)" : ""}
                    </option>
                  ))}
                </optgroup>
              ) : null}
              {deductions.length > 0 ? (
                <optgroup label="Retenues">
                  {deductions.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.code} — {i.label}
                      {taken.has(i.id) ? " (déjà présent)" : ""}
                    </option>
                  ))}
                </optgroup>
              ) : null}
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

        <Field label="Montant (FCFA)" name="amount">
          <Input id="amount" name="amount" inputMode="numeric" required placeholder="30 000" />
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
