"use client";

import { useState } from "react";
import { Calculator } from "lucide-react";
import { recalculatePayslipSalary } from "@/app/(app)/payroll/actions";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";

export function SalaryRecalcForm({
  payslipId,
  base,
  rate,
}: {
  payslipId: string;
  base: string;
  rate: string;
}) {
  const [baseValue, setBaseValue] = useState(base);
  const [rateValue, setRateValue] = useState(rate.trim() ? rate : "173,33");

  return (
    <ActionForm
      action={recalculatePayslipSalary.bind(null, payslipId)}
      className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-[#e8ecea] bg-white px-4 py-3"
    >
      <Field label="Base" name="base" id="salary-recalc-base" className="w-36">
        <Input
          id="salary-recalc-base"
          name="base"
          value={baseValue}
          onChange={(event) => setBaseValue(event.target.value)}
          inputMode="decimal"
          placeholder="750"
          required
          className="text-right tabular-nums"
        />
      </Field>
      <Field
        label="Taux"
        name="rate"
        id="salary-recalc-rate"
        hint="173,33 par défaut, modifiable."
        className="w-44"
      >
        <Input
          id="salary-recalc-rate"
          name="rate"
          value={rateValue}
          onChange={(event) => setRateValue(event.target.value)}
          inputMode="decimal"
          placeholder="173,33"
          autoComplete="off"
          className="text-right tabular-nums"
        />
      </Field>
      <SubmitButton pendingLabel="Calcul…">
        <Calculator className="size-4" aria-hidden /> Recalculer le salaire
      </SubmitButton>
    </ActionForm>
  );
}
