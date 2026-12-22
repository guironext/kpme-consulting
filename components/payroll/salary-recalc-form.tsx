"use client";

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
  return (
    <ActionForm
      action={recalculatePayslipSalary.bind(null, payslipId)}
      className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-[#e8ecea] bg-white px-4 py-3"
    >
      <Field label="Base" name="base" className="w-36">
        <Input
          id="base"
          name="base"
          defaultValue={base}
          inputMode="decimal"
          placeholder="750"
          required
          className="text-right tabular-nums"
        />
      </Field>
      <Field label="Taux" name="rate" className="w-36">
        <Input
          id="rate"
          name="rate"
          defaultValue={rate}
          inputMode="decimal"
          placeholder="173,33"
          className="text-right tabular-nums"
        />
      </Field>
      <SubmitButton pendingLabel="Calcul…">
        <Calculator className="size-4" aria-hidden /> Recalculer le salaire
      </SubmitButton>
    </ActionForm>
  );
}
