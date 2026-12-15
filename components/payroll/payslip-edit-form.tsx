"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { updatePayslipLines } from "@/app/(app)/payroll/actions";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { evaluateLineFormula, parseDecimalInput } from "@/lib/payroll/line-formula";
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

type Section = (typeof ORDER)[number];

export type EditablePayslipLine = {
  id: string;
  code: string;
  label: string;
  section: Section;
  base: string;
  rate: string;
  amount: string;
  formula: string;
  note: string;
};

let tempSeq = 0;
function newLineId() {
  tempSeq += 1;
  return `new:${Date.now()}-${tempSeq}`;
}

function recomputeAmount(line: EditablePayslipLine, peers: EditablePayslipLine[]): string {
  const formula = line.formula.trim();
  if (!formula) return line.amount;
  const base = parseDecimalInput(line.base) ?? 0;
  const rate = parseDecimalInput(line.rate) ?? 0;
  const vars: Record<string, number> = { BASE: base, RATE: rate };
  for (const p of peers) {
    if (p.id === line.id) continue;
    const code = p.code.trim().toUpperCase();
    if (!code) continue;
    const amt = parseDecimalInput(p.amount);
    if (amt !== null) vars[code] = amt;
  }
  try {
    return String(evaluateLineFormula(formula, vars));
  } catch {
    return line.amount;
  }
}

/** Full line editor: add, edit, delete, and optional calculation formula. */
export function PayslipEditForm({
  payslipId,
  lines: initialLines,
}: {
  payslipId: string;
  lines: EditablePayslipLine[];
}) {
  const [lines, setLines] = useState<EditablePayslipLine[]>(initialLines);

  const payload = useMemo(
    () =>
      JSON.stringify({
        lines: lines.map((l) => ({
          id: l.id,
          code: l.code,
          label: l.label,
          section: l.section,
          base: l.base,
          rate: l.rate,
          amount: l.amount,
          formula: l.formula,
          note: l.note,
        })),
      }),
    [lines],
  );

  function patchLine(id: string, patch: Partial<EditablePayslipLine>) {
    setLines((prev) => {
      const next = prev.map((l) => (l.id === id ? { ...l, ...patch } : l));
      return next.map((l) => {
        if (l.id !== id) return l;
        const merged = { ...l, ...patch };
        if (merged.formula.trim()) {
          return { ...merged, amount: recomputeAmount(merged, next) };
        }
        return merged;
      });
    });
  }

  function addLine(section: Section) {
    setLines((prev) => [
      ...prev,
      {
        id: newLineId(),
        code: `LIGNE_${prev.length + 1}`,
        label: "Nouvelle ligne",
        section,
        base: "",
        rate: "",
        amount: "0",
        formula: "",
        note: "",
      },
    ]);
  }

  function removeLine(id: string) {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((l) => l.id !== id)));
  }

  return (
    <ActionForm action={updatePayslipLines.bind(null, payslipId)} className="flex flex-col gap-4">
      <input type="hidden" name="payload" value={payload} />
      <p className="px-5 pt-2 text-xs text-muted-foreground">
        Formule : utilisez <code className="rounded bg-muted px-1">BASE</code>,{" "}
        <code className="rounded bg-muted px-1">RATE</code> et les codes des autres lignes (ex.{" "}
        <code className="rounded bg-muted px-1">BASE * RATE / 100</code> ou{" "}
        <code className="rounded bg-muted px-1">SALAIRE_BASE * 0.07</code>).
      </p>
      <TableWrap>
        <Table>
          <thead>
            <tr>
              <Th>Code</Th>
              <Th>Libellé</Th>
              <Th>Section</Th>
              <Th className="text-right">Base</Th>
              <Th className="text-right">Taux</Th>
              <Th>Formule</Th>
              <Th className="text-right">Montant</Th>
              <Th>Note</Th>
              <Th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {ORDER.map((section) => {
              const sectionLines = lines.filter((l) => l.section === section);
              const muted = section.startsWith("EMPLOYER");
              return (
                <SectionBlock
                  key={section}
                  title={LINE_SECTIONS[section]}
                  muted={muted}
                  onAdd={() => addLine(section)}
                >
                  {sectionLines.length === 0 ? (
                    <Tr>
                      <Td colSpan={9} className="text-sm text-muted-foreground">
                        Aucune ligne — ajoutez-en une ci-dessous.
                      </Td>
                    </Tr>
                  ) : (
                    sectionLines.map((l) => (
                      <Tr key={l.id} className={muted ? "text-muted-foreground" : undefined}>
                        <Td>
                          <Input
                            value={l.code}
                            onChange={(e) => patchLine(l.id, { code: e.target.value })}
                            aria-label={`Code ${l.label}`}
                            className="h-9 w-28 font-mono text-xs uppercase"
                          />
                        </Td>
                        <Td>
                          <Input
                            value={l.label}
                            onChange={(e) => patchLine(l.id, { label: e.target.value })}
                            aria-label="Libellé"
                            className="h-9 min-w-[10rem]"
                          />
                        </Td>
                        <Td>
                          <Select
                            value={l.section}
                            onChange={(e) => patchLine(l.id, { section: e.target.value as Section })}
                            aria-label="Section"
                            className="h-9 min-w-[9rem]"
                          >
                            {ORDER.map((s) => (
                              <option key={s} value={s}>
                                {LINE_SECTIONS[s]}
                              </option>
                            ))}
                          </Select>
                        </Td>
                        <Td className="text-right">
                          <Input
                            value={l.base}
                            onChange={(e) => patchLine(l.id, { base: e.target.value })}
                            inputMode="decimal"
                            aria-label="Base"
                            className="ml-auto h-9 w-28 text-right tabular-nums"
                          />
                        </Td>
                        <Td className="text-right">
                          <Input
                            value={l.rate}
                            onChange={(e) => patchLine(l.id, { rate: e.target.value })}
                            inputMode="decimal"
                            aria-label="Taux"
                            className="ml-auto h-9 w-24 text-right tabular-nums"
                          />
                        </Td>
                        <Td>
                          <Input
                            value={l.formula}
                            onChange={(e) => patchLine(l.id, { formula: e.target.value })}
                            placeholder="BASE * RATE / 100"
                            aria-label="Formule"
                            className="h-9 min-w-[9rem] font-mono text-xs"
                          />
                        </Td>
                        <Td className="text-right">
                          <Input
                            value={l.amount}
                            onChange={(e) => patchLine(l.id, { amount: e.target.value, formula: "" })}
                            inputMode="decimal"
                            required
                            aria-label="Montant"
                            className="ml-auto h-9 w-32 text-right tabular-nums"
                            title={l.formula ? "Montant calculé par la formule (effacez la formule pour forcer)" : undefined}
                          />
                        </Td>
                        <Td>
                          <Input
                            value={l.note}
                            onChange={(e) => patchLine(l.id, { note: e.target.value })}
                            aria-label="Note"
                            className="h-9 min-w-[7rem] text-xs"
                          />
                        </Td>
                        <Td className="text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Supprimer ${l.label}`}
                            disabled={lines.length <= 1}
                            onClick={() => removeLine(l.id)}
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </Td>
                      </Tr>
                    ))
                  )}
                </SectionBlock>
              );
            })}
          </tbody>
        </Table>
      </TableWrap>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4">
        <Button type="button" variant="outline" onClick={() => addLine("EARNING")}>
          <Plus className="size-4" aria-hidden /> Ajouter une ligne
        </Button>
        <SubmitButton pendingLabel="Enregistrement…">Enregistrer les modifications</SubmitButton>
      </div>
    </ActionForm>
  );
}

function SectionBlock({
  title,
  muted,
  onAdd,
  children,
}: {
  title: string;
  muted?: boolean;
  onAdd: () => void;
  children: React.ReactNode;
}) {
  return (
    <>
      <tr>
        <td
          colSpan={9}
          className={cn(
            "border-b border-border bg-muted/40 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide",
            muted ? "text-muted-foreground" : "text-primary",
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <span>{title}</span>
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium normal-case tracking-normal text-primary hover:bg-primary-soft"
            >
              <Plus className="size-3" aria-hidden /> Ajouter
            </button>
          </div>
        </td>
      </tr>
      {children}
    </>
  );
}
