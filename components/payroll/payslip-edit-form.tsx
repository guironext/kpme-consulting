"use client";

import { ActionForm } from "@/components/ui/action-form";
import { Input } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { updatePayslipLines } from "@/app/(app)/payroll/actions";
import { formatNumber } from "@/lib/format";
import { LINE_SECTIONS } from "@/lib/labels";
import { cn } from "@/lib/utils";

const ORDER = [
  "EARNING",
  "EMPLOYEE_CONTRIBUTION",
  "TAX",
  "DEDUCTION",
  "EMPLOYER_CONTRIBUTION",
  "EMPLOYER_TAX",
] as const;

type Line = {
  id: string;
  label: string;
  section: (typeof ORDER)[number];
  base: string | null;
  rate: string | null;
  amount: string;
  note: string | null;
};

/** Editable payslip lines — gestionnaire can change amounts after issue. */
export function PayslipEditForm({
  payslipId,
  lines,
}: {
  payslipId: string;
  lines: Line[];
}) {
  return (
    <ActionForm action={updatePayslipLines.bind(null, payslipId)} className="flex flex-col gap-4">
      <TableWrap>
        <Table>
          <thead>
            <tr>
              <Th>Libellé</Th>
              <Th className="text-right">Base</Th>
              <Th className="text-right">Taux / unité</Th>
              <Th className="w-40 text-right">Montant</Th>
              <Th>Détail</Th>
            </tr>
          </thead>
          <tbody>
            {ORDER.map((section) => {
              const sectionLines = lines.filter((l) => l.section === section);
              if (sectionLines.length === 0) return null;
              const muted = section.startsWith("EMPLOYER");
              return (
                <SectionRows
                  key={section}
                  title={LINE_SECTIONS[section]}
                  muted={muted}
                >
                  {sectionLines.map((l) => (
                    <Tr key={l.id} className={muted ? "text-muted-foreground" : undefined}>
                      <Td>{l.label}</Td>
                      <Td className="num">{l.base ? formatNumber(l.base) : ""}</Td>
                      <Td className="num">{l.rate ? formatNumber(l.rate) : ""}</Td>
                      <Td className="text-right">
                        <Input
                          name={`amount_${l.id}`}
                          defaultValue={l.amount}
                          inputMode="decimal"
                          required
                          aria-label={`Montant ${l.label}`}
                          className="ml-auto h-9 w-36 rounded-lg text-right tabular-nums"
                        />
                      </Td>
                      <Td className="text-xs text-muted-foreground">{l.note}</Td>
                    </Tr>
                  ))}
                </SectionRows>
              );
            })}
          </tbody>
        </Table>
      </TableWrap>
      <div className="flex justify-end border-t border-border px-5 py-4">
        <SubmitButton pendingLabel="Enregistrement…">Enregistrer les modifications</SubmitButton>
      </div>
    </ActionForm>
  );
}

function SectionRows({
  title,
  muted,
  children,
}: {
  title: string;
  muted?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      <tr>
        <td
          colSpan={5}
          className={cn(
            "border-b border-border bg-muted/40 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide",
            muted ? "text-muted-foreground" : "text-primary",
          )}
        >
          {title}
        </td>
      </tr>
      {children}
    </>
  );
}
