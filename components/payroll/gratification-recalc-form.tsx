"use client";

import { Calculator } from "lucide-react";
import { recalculatePayslipSalary } from "@/app/(app)/payroll/actions";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export function GratificationRecalcForm({
  payslipId,
  base,
  rate,
  nombre,
  leaveReturnLabel,
}: {
  payslipId: string;
  base: string;
  rate: string;
  nombre: string;
  leaveReturnLabel: string;
}) {
  return (
    <ActionForm
      action={recalculatePayslipSalary.bind(null, payslipId)}
      className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-[#e8ecea] bg-white px-4 py-3"
    >
      <Field label="Base" name="base" id="gratification-base" className="w-36">
        <Input
          id="gratification-base"
          name="base"
          defaultValue={base}
          inputMode="decimal"
          required
          className="text-right tabular-nums"
        />
      </Field>
      <Field label="Taux" name="rate" id="gratification-rate" className="w-36">
        <Input
          id="gratification-rate"
          name="rate"
          defaultValue={rate}
          inputMode="decimal"
          required
          className="text-right tabular-nums"
        />
      </Field>
      <Field label="Nombre" name="nombre" id="gratification-nombre" className="w-36">
        <Input
          id="gratification-nombre"
          name="nombre"
          defaultValue={nombre}
          inputMode="decimal"
          required
          className="text-right tabular-nums"
        />
      </Field>
      <SubmitButton pendingLabel="Calcul…">
        <Calculator className="size-4" aria-hidden /> Recalculer le salaire
      </SubmitButton>
      <p className="w-full text-xs text-muted-foreground">
        Montant de la gratification = Base × Taux × Nombre. Le Nombre vient de la date de retour de
        congé ({leaveReturnLabel}) et reste modifiable.
      </p>
    </ActionForm>
  );
}
