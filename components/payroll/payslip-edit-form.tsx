"use client";

import { Fragment, useContext, useEffect, useMemo, useState } from "react";
import { Calculator, Plus, Trash2 } from "lucide-react";
import { updatePayslipLines } from "@/app/(app)/payroll/actions";
import { ActionForm } from "@/components/ui/action-form";
import { Button } from "@/components/ui/button";
import { FieldErrorsContext } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/form";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { formatFcfa } from "@/lib/format";
import {
  evaluateLineFormula,
  FormulaError,
  formulaInputsReady,
  parseDecimalInput,
  resolvePayslipLineFormula,
} from "@/lib/payroll/line-formula";
import {
  isExceptionalPayrollItem,
  isCongesRemovedPayslipLine,
  isGratificationPayrollItem,
  isGratificationRemovedPayslipLine,
  isHourlyBaseSalaryLine,
  isNonSoumisePayrollItem,
  isTransportAllowancePayslipLine,
  isPayslipRubriqueChoice,
  lineSectionForRubrique,
  nonImposableLineVisible,
  payslipLineInExceptionalRubrique,
  payslipLineIsNonImposable,
  payslipLineSectionChoice,
  payslipLineShownOnBulletin,
  LINE_SECTIONS,
  PAYSLIP_RUBRIQUE_CHOICES,
  type PayrollPlanItemRef,
  type PayslipRubriqueChoice,
} from "@/lib/labels";
import { gratificationLineFormula } from "@/lib/payroll/gratification-nombre";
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
  quantity: string;
  amount: string;
  formula: string;
  note: string;
  manual?: boolean;
  rubrique?: string | null;
};

function lineShownInEditor(line: EditablePayslipLine, payslipType: string): boolean {
  if (payslipType === "GRATIFICATION" && isGratificationRemovedPayslipLine(line)) return false;
  if (payslipType === "CONGES" && isCongesRemovedPayslipLine(line)) return false;
  if (line.manual || line.id.startsWith("new:")) return true;
  return payslipLineShownOnBulletin(line, payslipType);
}

/** A line added with « Ajouter une ligne » stays in its section, even at amount 0. */
function addedBulletinLine(
  line: EditablePayslipLine,
  planItems: ReadonlyArray<PayrollPlanItemRef>,
  nonImposableIds: ReadonlySet<string>,
): boolean {
  if (nonImposableIds.has(line.id)) return false;
  if (!line.manual && !line.id.startsWith("new:")) return false;
  return !payslipLineIsNonImposable(line, planItems);
}

let tempSeq = 0;
function newLineId() {
  tempSeq += 1;
  return `new:${Date.now()}-${tempSeq}`;
}

function nextAsciiCode(lines: Array<{ code: string }>, planItems: Array<{ code: string }> = []): string {
  const used = new Set(
    [...lines.map((l) => l.code.trim()), ...planItems.map((item) => item.code.trim())].filter(Boolean),
  );
  for (let n = 9000; n <= 9999; n += 1) {
    const code = String(n);
    if (!used.has(code)) return code;
  }
  return String(Date.now()).slice(-10);
}

function buildVars(line: EditablePayslipLine, peers: EditablePayslipLine[]): Record<string, number> {
  const base = parseDecimalInput(line.base) ?? 0;
  const rate = parseDecimalInput(line.rate) ?? 0;
  const nombre = parseDecimalInput(line.quantity) ?? 0;
  const vars: Record<string, number> = { BASE: base, RATE: rate, NOMBRE: nombre };
  for (const p of peers) {
    if (p.id === line.id) continue;
    const code = p.code.trim().toUpperCase();
    if (!code) continue;
    const amt = parseDecimalInput(p.amount);
    if (amt !== null) vars[code] = amt;
  }
  return vars;
}

/** Normalize common French formula typing (comma decimals, × ÷). */
function normalizeFormula(formula: string): string {
  return formula.trim().replace(/×/g, "*").replace(/÷/g, "/").replace(/,/g, ".");
}

/** Show amount as FCFA grouping (1 234 567); keep empty while typing incomplete values. */
function formatAmountDisplay(raw: string): string {
  if (!raw.trim()) return "";
  const n = parseDecimalInput(raw);
  if (n === null) return raw;
  return formatFcfa(n);
}

/** Accept typed FCFA (spaces, commas) and store a plain numeric string. */
function parseAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^\d,.\-]/g, "").trim();
  if (!cleaned || cleaned === "-" || cleaned === "." || cleaned === ",") return cleaned;
  const n = parseDecimalInput(cleaned);
  if (n === null) return cleaned;
  return String(Math.round(n));
}

function catalogFormulaFor(
  line: EditablePayslipLine,
  formulasByCode: Record<string, string>,
): string | null {
  return formulasByCode[line.code.trim().toUpperCase()] ?? null;
}

function seedLineFormula(
  line: EditablePayslipLine,
  formulasByCode: Record<string, string>,
): string {
  if (isGratificationPayrollItem(line)) {
    return gratificationLineFormula(normalizeFormula(line.formula));
  }
  return (
    resolvePayslipLineFormula({
      formula: normalizeFormula(line.formula),
      base: line.base,
      rate: line.rate,
      catalogFormula: catalogFormulaFor(line, formulasByCode),
      hourly: isHourlyBaseSalaryLine(line),
    }) ?? ""
  );
}

function tryApplyFormula(
  line: EditablePayslipLine,
  peers: EditablePayslipLine[],
): { amount: string; error: string | null } {
  const formula = normalizeFormula(line.formula);
  if (!formula) return { amount: line.amount, error: null };
  // Keep the typed amount when the formula still needs an empty Base or Taux.
  if (!formulaInputsReady(formula, line.base, line.rate, line.quantity)) return { amount: line.amount, error: null };
  try {
    // FCFA amounts are whole francs.
    const amount = String(Math.round(evaluateLineFormula(formula, buildVars(line, peers))));
    return { amount, error: null };
  } catch (error) {
    const message = error instanceof FormulaError ? error.message : "Formule invalide.";
    return { amount: line.amount, error: message };
  }
}

/** Seed the rubrique formula when needed, then recompute Montant (multi-pass). */
function recomputeAllLines(
  source: EditablePayslipLine[],
  formulasByCode: Record<string, string> = {},
): { lines: EditablePayslipLine[]; errors: Record<string, string> } {
  let working = source.map((l) => ({ ...l, formula: seedLineFormula(l, formulasByCode) }));
  const nextErrors: Record<string, string> = {};
  for (let pass = 0; pass < working.length + 1; pass++) {
    let changed = false;
    working = working.map((line) => {
      if (!line.formula.trim()) return line;
      const { amount, error } = tryApplyFormula(line, working);
      if (error) {
        nextErrors[line.id] = error;
        return line;
      }
      delete nextErrors[line.id];
      if (amount !== line.amount) changed = true;
      return { ...line, amount };
    });
    if (!changed) break;
  }
  return { lines: working, errors: nextErrors };
}

function lineStaysNonImposable(
  line: EditablePayslipLine,
  planItems: ReadonlyArray<PayrollPlanItemRef>,
  addedIds: ReadonlySet<string>,
): boolean {
  if (payslipLineIsNonImposable(line, planItems)) return true;
  if (!addedIds.has(line.id)) return false;
  const planItem = planItems.find((item) => item.code === line.code.trim());
  return !(planItem && !isNonSoumisePayrollItem(planItem));
}

/** Zero non-imposable lines stay editable only while the gestionnaire is filling them in. */
function nonImposableLineShown(
  line: EditablePayslipLine,
  planItems: ReadonlyArray<PayrollPlanItemRef>,
  addedIds: ReadonlySet<string>,
  amountFocusId: string | null,
): boolean {
  if (!lineStaysNonImposable(line, planItems, addedIds)) return false;
  if (addedIds.has(line.id) || amountFocusId === line.id) return true;
  return nonImposableLineVisible(line.amount);
}

/** Full line editor: add, edit, delete, and apply calculation formulas into Montant. */
export function PayslipEditForm({
  payslipId,
  lines: initialLines,
  planItems,
  payslipType,
  formulasByCode = {},
}: {
  payslipId: string;
  lines: EditablePayslipLine[];
  planItems: PayrollPlanItemRef[];
  payslipType: string;
  formulasByCode?: Record<string, string>;
}) {
  // Auto-seed formulas and fill Montant on first render.
  const [boot] = useState(() => recomputeAllLines(initialLines, formulasByCode));
  const [lines, setLines] = useState<EditablePayslipLine[]>(boot.lines);
  const [errors, setErrors] = useState<Record<string, string>>(boot.errors);
  const [amountFocusId, setAmountFocusId] = useState<string | null>(null);
  const [nonImposableIds, setNonImposableIds] = useState<Set<string>>(() => new Set());
  const [revealId, setRevealId] = useState<string | null>(null);
  const [recalcNotice, setRecalcNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!revealId) return;
    const row = document.getElementById(`payslip-line-${revealId}`);
    row?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (!row) return;
    const label = row.querySelector<HTMLInputElement>('input[aria-label="Libellé"]');
    label?.focus();
    label?.select();
    setRevealId(null);
  }, [revealId, lines]);

  const payload = useMemo(() => {
    const isNonImposable = (line: EditablePayslipLine) =>
      lineStaysNonImposable(line, planItems, nonImposableIds);
    const ordered = [
      ...ORDER.flatMap((section) =>
        lines.filter(
          (line) =>
            lineShownInEditor(line, payslipType) &&
            line.section === section &&
            (!isNonImposable(line) || addedBulletinLine(line, planItems, nonImposableIds)) &&
            !payslipLineInExceptionalRubrique(line, payslipType),
        ),
      ),
      ...lines.filter(
        (line) => lineShownInEditor(line, payslipType) && payslipLineInExceptionalRubrique(line, payslipType),
      ),
      ...lines.filter(
        (line) =>
          lineShownInEditor(line, payslipType) &&
          isNonImposable(line) &&
          !addedBulletinLine(line, planItems, nonImposableIds),
      ),
    ];
    const seen = new Set(ordered.map((line) => line.id));
    for (const line of lines) {
      if (!seen.has(line.id)) ordered.push(line);
    }
    return JSON.stringify({
      lines: ordered.map((l) => ({
        id: l.id,
        code: l.code,
        label: l.label,
        section: l.section,
        rubrique: l.rubrique ?? null,
        base: l.base,
        rate: l.rate,
        quantity: l.quantity,
        amount: l.amount,
        formula: normalizeFormula(l.formula),
        note: l.note,
      })),
    });
  }, [lines, nonImposableIds, planItems, payslipType]);

  function setLineError(id: string, error: string | null) {
    setErrors((prevErr) => {
      const copy = { ...prevErr };
      if (error) copy[id] = error;
      else delete copy[id];
      return copy;
    });
  }

  function patchLine(id: string, patch: Partial<EditablePayslipLine>, opts?: { apply?: boolean }) {
    const next = lines.map((l) => (l.id === id ? { ...l, ...patch } : l));
    const merged = next.find((l) => l.id === id);
    if (!merged) return;

    // While typing the formula, keep the text; calculate on blur / Appliquer.
    if (opts?.apply === false && patch.formula !== undefined) {
      setLines(next);
      return;
    }

    // Base / Taux / Appliquer: seed default formula if needed, then recompute all lines.
    const shouldApply =
      opts?.apply === true ||
      patch.base !== undefined ||
      patch.rate !== undefined ||
      patch.quantity !== undefined ||
      (opts?.apply !== false && Boolean(merged.formula.trim()));

    if (!shouldApply) {
      setLines(next);
      return;
    }

    const seeded = next.map((l) => {
      if (l.id !== id) return l;
      return { ...l, formula: seedLineFormula(l, formulasByCode) || normalizeFormula(l.formula) };
    });
    const { lines: recomputed, errors: nextErrors } = recomputeAllLines(seeded, formulasByCode);
    setErrors(nextErrors);
    setLines(recomputed);
  }

  function applyFormula(id: string, opts?: { quiet?: boolean }) {
    const line = lines.find((l) => l.id === id);
    if (!line) return;
    const formula = seedLineFormula(line, formulasByCode);
    if (!formula) {
      if (!opts?.quiet) {
        setLineError(id, "Saisissez une formule (ou Base et Taux) avant d'appliquer.");
      }
      return;
    }
    const seeded = lines.map((l) => (l.id === id ? { ...l, formula } : l));
    const { lines: next, errors: nextErrors } = recomputeAllLines(seeded, formulasByCode);
    setErrors(nextErrors);
    setLines(next);
  }

  function applyAllFormulas() {
    const { lines: next, errors: nextErrors } = recomputeAllLines(lines, formulasByCode);
    setErrors(nextErrors);
    setLines(next);
    setRecalcNotice(
      Object.keys(nextErrors).length > 0
        ? "Certaines formules n'ont pas pu être calculées. Corrigez-les puis réessayez."
        : "Montants recalculés. La formule est conservée à l'enregistrement sur toutes vos sociétés.",
    );
  }

  function addLine(section: Section) {
    const id = newLineId();
    setLines((prev) => [
      ...prev,
      {
        id,
        code: nextAsciiCode(prev, planItems),
        label: "Nouvelle ligne",
        section,
        base: "",
        rate: "",
        quantity: "",
        amount: "0",
        formula: "",
        note: "",
        manual: true,
      },
    ]);
    setRevealId(id);
  }

  function addExceptionalLine() {
    const id = newLineId();
    setLines((prev) => {
      const used = new Set(prev.map((line) => line.code.trim()));
      const planItem = planItems.find(
        (item) =>
          item.active !== false &&
          isExceptionalPayrollItem(item) &&
          !(payslipType === "CONGES" && isGratificationPayrollItem(item)) &&
          !used.has(item.code),
      );
      return [
        ...prev,
        {
          id,
          code: planItem?.code ?? nextAsciiCode(prev, planItems),
          label: planItem?.label ?? (payslipType === "CONGES" ? "Allocation de congé" : "Gratification"),
          section: "EARNING",
          base: "",
          rate: "",
          quantity: "",
          amount: "0",
          formula: "",
          note: "",
          manual: true,
        },
      ];
    });
    setRevealId(id);
  }

  function addNonImposableLine() {
    const hidden = lines.find(
      (line) =>
        lineStaysNonImposable(line, planItems, nonImposableIds) &&
        !nonImposableLineVisible(line.amount) &&
        !nonImposableIds.has(line.id) &&
        !(payslipType === "GRATIFICATION" && isTransportAllowancePayslipLine(line)) &&
        !(payslipType === "CONGES" && isCongesRemovedPayslipLine(line)),
    );
    if (hidden) {
      setNonImposableIds((prev) => new Set(prev).add(hidden.id));
      setAmountFocusId(hidden.id);
      setRevealId(hidden.id);
      return;
    }
    const id = newLineId();
    setLines((prev) => {
      const used = new Set(prev.map((line) => line.code.trim()));
      const planItem = planItems.find(
        (item) =>
          item.active !== false &&
          isNonSoumisePayrollItem(item) &&
          !used.has(item.code) &&
          !(payslipType === "GRATIFICATION" && isTransportAllowancePayslipLine(item)) &&
          !(payslipType === "CONGES" && isCongesRemovedPayslipLine(item)),
      );
      return [
        ...prev,
        {
          id,
          code: planItem?.code ?? nextAsciiCode(prev, planItems),
          label: planItem?.label ?? "Nouvelle ligne",
          section: planItem?.kind === "DEDUCTION" ? "DEDUCTION" : "EARNING",
          base: "",
          rate: "",
          quantity: "",
          amount: "0",
          formula: "",
          note: "",
        },
      ];
    });
    setNonImposableIds((prev) => new Set(prev).add(id));
    setAmountFocusId(id);
    setRevealId(id);
  }

  function setRubrique(id: string, choice: PayslipRubriqueChoice) {
    setLines((prev) =>
      prev.map((line) =>
        line.id === id
          ? { ...line, rubrique: choice, section: lineSectionForRubrique(choice, line.section) }
          : line,
      ),
    );
    setNonImposableIds((prev) => {
      const next = new Set(prev);
      if (choice === "NON_IMPOSABLE") next.add(id);
      else next.delete(id);
      return next;
    });
    if (choice === "NON_IMPOSABLE") setAmountFocusId(id);
    setRevealId(id);
  }

  function removeLine(id: string) {
    setLines((prev) => (prev.length <= 1 ? prev : prev.filter((l) => l.id !== id)));
    setNonImposableIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  }

  return (
    <ActionForm action={updatePayslipLines.bind(null, payslipId)} className="flex flex-col gap-4">
      <input type="hidden" name="payload" value={payload} />
      <PayslipEditFormFields
        lines={lines}
        planItems={planItems}
        payslipType={payslipType}
        nonImposableIds={nonImposableIds}
        errors={errors}
        amountFocusId={amountFocusId}
        setAmountFocusId={setAmountFocusId}
        patchLine={patchLine}
        setRubrique={setRubrique}
        applyFormula={applyFormula}
        applyAllFormulas={applyAllFormulas}
        recalcNotice={recalcNotice}
        removeLine={removeLine}
        addLine={addLine}
        addExceptionalLine={addExceptionalLine}
        addNonImposableLine={addNonImposableLine}
      />
    </ActionForm>
  );
}

function PayslipEditFormFields({
  lines,
  planItems,
  payslipType,
  nonImposableIds,
  errors,
  amountFocusId,
  setAmountFocusId,
  patchLine,
  setRubrique,
  applyFormula,
  applyAllFormulas,
  recalcNotice,
  removeLine,
  addLine,
  addExceptionalLine,
  addNonImposableLine,
}: {
  lines: EditablePayslipLine[];
  planItems: PayrollPlanItemRef[];
  payslipType: string;
  nonImposableIds: ReadonlySet<string>;
  errors: Record<string, string>;
  amountFocusId: string | null;
  setAmountFocusId: (id: string | null) => void;
  patchLine: (id: string, patch: Partial<EditablePayslipLine>, opts?: { apply?: boolean }) => void;
  setRubrique: (id: string, choice: PayslipRubriqueChoice) => void;
  applyFormula: (id: string, opts?: { quiet?: boolean }) => void;
  applyAllFormulas: () => void;
  recalcNotice: string | null;
  removeLine: (id: string) => void;
  addLine: (section: Section) => void;
  addExceptionalLine: () => void;
  addNonImposableLine: () => void;
}) {
  const fieldErrors = useContext(FieldErrorsContext);
  const lineIndexById = useMemo(() => {
    const map = new Map<string, number>();
    lines.forEach((l, i) => map.set(l.id, i));
    return map;
  }, [lines]);
  function serverError(lineId: string, field: string): string | undefined {
    const index = lineIndexById.get(lineId);
    if (index === undefined) return undefined;
    return fieldErrors[`lines.${index}.${field}`]?.[0];
  }

  function codeError(line: EditablePayslipLine): string | undefined {
    const server = serverError(line.id, "code");
    if (server) return server;
    const code = line.code.trim();
    if (!code) return undefined;
    const taken = lines.some((other) => other.id !== line.id && other.code.trim() === code);
    return taken ? "Ce N° est déjà utilisé sur le bulletin." : undefined;
  }

  function lineHasServerError(lineId: string): boolean {
    const index = lineIndexById.get(lineId);
    if (index === undefined) return false;
    const prefix = `lines.${index}.`;
    return Object.keys(fieldErrors).some((key) => key === `lines.${index}` || key.startsWith(prefix));
  }

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-2">
        <p className="text-xs text-muted-foreground">
          Montant calculé automatiquement (
          <code className="rounded bg-muted px-1">
            {payslipType === "GRATIFICATION" ? "BASE * RATE * NOMBRE" : "BASE * RATE / 100"}
          </code>{" "}
          {payslipType === "GRATIFICATION"
            ? "pour la gratification, dès que Base, Taux et Nombre sont renseignés"
            : "si Base et Taux sont renseignés"}
          ). La formule est conservée à l&apos;enregistrement sur toutes vos sociétés. Corrigez au
          besoin puis{" "}
          <strong>Appliquer</strong> / Enregistrer.
        </p>
        <Button type="button" variant="outline" size="sm" onClick={applyAllFormulas}>
          <Calculator className="size-4" aria-hidden /> Recalculer les montants
        </Button>
      </div>
      {recalcNotice ? (
        <p className="px-5 text-xs text-primary" role="status">
          {recalcNotice}
        </p>
      ) : null}
      <TableWrap>
        <Table>
          <thead>
            <tr>
              <Th>N°</Th>
              <Th>Libellé</Th>
              <Th>Section</Th>
              {payslipType === "GRATIFICATION" ? <Th className="text-right">Nombre</Th> : null}
              <Th className="text-right">Base</Th>
              <Th className="text-right">Taux</Th>
              <Th>Formule</Th>
              <Th className="text-right">Montant (FCFA)</Th>
              <Th>Note</Th>
              <Th className="w-24" />
            </tr>
          </thead>
          <tbody>
            {ORDER.map((section) => {
              const sectionLines = lines.filter(
                (l) =>
                  lineShownInEditor(l, payslipType) &&
                  l.section === section &&
                  (!lineStaysNonImposable(l, planItems, nonImposableIds) ||
                    addedBulletinLine(l, planItems, nonImposableIds)) &&
                  !payslipLineInExceptionalRubrique(l, payslipType),
              );
              const muted = section.startsWith("EMPLOYER");
              return (
                <Fragment key={section}>
                  <SectionBlock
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
                        <PayslipLineEditorRow
                          key={l.id}
                          line={l}
                          muted={muted}
                          canDelete={lines.length > 1}
                          codeErr={codeError(l)}
                          labelErr={serverError(l.id, "label")}
                          lineInvalid={lineHasServerError(l.id) || Boolean(errors[l.id]) || Boolean(codeError(l))}
                          formulaError={errors[l.id]}
                          amountFocused={amountFocusId === l.id}
                          setAmountFocusId={setAmountFocusId}
                          patchLine={patchLine}
                          setRubrique={setRubrique}
                          planItems={planItems}
                          payslipType={payslipType}
                          applyFormula={applyFormula}
                          removeLine={removeLine}
                        />
                      ))
                    )}
                  </SectionBlock>
                  {section === "EARNING" &&
                  (payslipType === "CONGES" ||
                    lines.some((l) => payslipLineInExceptionalRubrique(l, payslipType))) ? (
                    <SectionBlock title="Exceptionnelle" onAdd={addExceptionalLine}>
                      {lines.filter((l) => lineShownInEditor(l, payslipType) && payslipLineInExceptionalRubrique(l, payslipType)).length === 0 ? (
                        <Tr>
                          <Td colSpan={9} className="text-sm text-muted-foreground">
                            Aucune ligne — ajoutez-en une ci-dessous.
                          </Td>
                        </Tr>
                      ) : (
                        lines
                          .filter((l) => lineShownInEditor(l, payslipType) && payslipLineInExceptionalRubrique(l, payslipType))
                          .map((l) => (
                            <PayslipLineEditorRow
                              key={l.id}
                              line={l}
                              canDelete={lines.length > 1}
                              codeErr={codeError(l)}
                              labelErr={serverError(l.id, "label")}
                              lineInvalid={lineHasServerError(l.id) || Boolean(errors[l.id]) || Boolean(codeError(l))}
                              formulaError={errors[l.id]}
                              amountFocused={amountFocusId === l.id}
                              setAmountFocusId={setAmountFocusId}
                              patchLine={patchLine}
                              setRubrique={setRubrique}
                              planItems={planItems}
                              payslipType={payslipType}
                              applyFormula={applyFormula}
                              removeLine={removeLine}
                            />
                          ))
                      )}
                    </SectionBlock>
                  ) : null}
                </Fragment>
              );
            })}
            {(() => {
              const nonImposableLines = lines.filter(
                (l) =>
                  lineShownInEditor(l, payslipType) &&
                  !addedBulletinLine(l, planItems, nonImposableIds) &&
                  nonImposableLineShown(l, planItems, nonImposableIds, amountFocusId),
              );
              return (
                <SectionBlock title="Non imposable" onAdd={addNonImposableLine}>
                  {nonImposableLines.length === 0 ? (
                    <Tr>
                      <Td colSpan={9} className="text-sm text-muted-foreground">
                        Aucune ligne — ajoutez-en une ci-dessous.
                      </Td>
                    </Tr>
                  ) : (
                    nonImposableLines.map((l) => (
                      <PayslipLineEditorRow
                        key={l.id}
                        line={l}
                        canDelete={lines.length > 1}
                        codeErr={codeError(l)}
                        labelErr={serverError(l.id, "label")}
                        lineInvalid={lineHasServerError(l.id) || Boolean(errors[l.id]) || Boolean(codeError(l))}
                        formulaError={errors[l.id]}
                        amountFocused={amountFocusId === l.id}
                        setAmountFocusId={setAmountFocusId}
                        patchLine={patchLine}
                        setRubrique={setRubrique}
                        planItems={planItems}
                        payslipType={payslipType}
                        applyFormula={applyFormula}
                        removeLine={removeLine}
                      />
                    ))
                  )}
                </SectionBlock>
              );
            })()}
          </tbody>
        </Table>
      </TableWrap>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4">
        <Button type="button" variant="outline" onClick={() => addLine("EARNING")}>
          <Plus className="size-4" aria-hidden /> Ajouter une ligne
        </Button>
        <SubmitButton pendingLabel="Enregistrement…">Enregistrer les modifications</SubmitButton>
      </div>
    </>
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

function PayslipLineEditorRow({
  line: l,
  muted,
  canDelete,
  codeErr,
  labelErr,
  lineInvalid,
  formulaError,
  amountFocused,
  setAmountFocusId,
  patchLine,
  setRubrique,
  planItems,
  payslipType,
  applyFormula,
  removeLine,
}: {
  line: EditablePayslipLine;
  muted?: boolean;
  canDelete: boolean;
  codeErr?: string;
  labelErr?: string;
  lineInvalid: boolean;
  formulaError?: string;
  amountFocused: boolean;
  setAmountFocusId: (id: string | null) => void;
  patchLine: (id: string, patch: Partial<EditablePayslipLine>, opts?: { apply?: boolean }) => void;
  setRubrique: (id: string, choice: PayslipRubriqueChoice) => void;
  planItems: PayrollPlanItemRef[];
  payslipType: string;
  applyFormula: (id: string, opts?: { quiet?: boolean }) => void;
  removeLine: (id: string) => void;
}) {
  const hasFormula = Boolean(l.formula.trim());
  return (
    <Tr
      id={`payslip-line-${l.id}`}
      className={cn(
        muted && !lineInvalid && "text-muted-foreground",
        lineInvalid && "bg-destructive/15 ring-1 ring-inset ring-destructive/40",
      )}
    >
      <Td>
        <Input
          value={l.code}
          onChange={(e) =>
            patchLine(l.id, {
              code: e.target.value.replace(/\D/g, "").slice(0, 10),
            })
          }
          inputMode="numeric"
          spellCheck={false}
          aria-label={`N° ${l.label}`}
          aria-invalid={Boolean(codeErr) || undefined}
          title="Tapez le code ASCII du plan de paie (ex. 1000, 1020)"
          placeholder="1000"
          className={cn(
            "h-9 w-28 font-mono text-xs",
            codeErr && "border-destructive focus-visible:outline-destructive",
          )}
        />
        {codeErr ? (
          <p role="alert" className="mt-1 text-[11px] text-destructive">
            {codeErr}
          </p>
        ) : null}
      </Td>
      <Td>
        <Input
          value={l.label}
          onChange={(e) => patchLine(l.id, { label: e.target.value })}
          aria-label="Libellé"
          aria-invalid={Boolean(labelErr) || undefined}
          className={cn(
            "h-9 min-w-[10rem]",
            labelErr && "border-destructive focus-visible:outline-destructive",
          )}
        />
        {labelErr ? (
          <p role="alert" className="mt-1 text-[11px] text-destructive">
            {labelErr}
          </p>
        ) : null}
      </Td>
      <Td>
        <Select
          value={payslipLineSectionChoice(l, planItems, payslipType)}
          onChange={(e) => {
            const choice = e.target.value;
            if (isPayslipRubriqueChoice(choice)) setRubrique(l.id, choice);
          }}
          aria-label="Section"
          className="h-9 min-w-[12rem]"
        >
          {PAYSLIP_RUBRIQUE_CHOICES.map((choice) => (
            <option key={choice.value} value={choice.value}>
              {choice.label}
            </option>
          ))}
        </Select>
      </Td>
      {payslipType === "GRATIFICATION" ? (
        <Td className="text-right">
          <Input
            value={l.quantity}
            onChange={(e) => patchLine(l.id, { quantity: e.target.value })}
            inputMode="decimal"
            aria-label="Nombre"
            className="ml-auto h-9 w-24 text-right tabular-nums"
          />
        </Td>
      ) : null}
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
        <div className="flex min-w-[12rem] flex-col gap-1">
          <div className="flex items-center gap-1">
            <Input
              value={l.formula}
              onChange={(e) => patchLine(l.id, { formula: e.target.value }, { apply: false })}
              onBlur={() => applyFormula(l.id, { quiet: true })}
              placeholder="BASE * RATE / 100"
              aria-label="Formule"
              className="h-9 flex-1 font-mono text-xs"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="shrink-0 gap-1 px-2"
              title="Recalculer Montant (conserve la formule)"
              aria-label="Appliquer la formule"
              onClick={() => applyFormula(l.id)}
            >
              <Calculator className="size-3.5" aria-hidden />
              <span className="hidden sm:inline">Appliquer</span>
            </Button>
          </div>
          {formulaError ? <p className="text-[11px] text-destructive">{formulaError}</p> : null}
        </div>
      </Td>
      <Td className="text-right">
        <div className="ml-auto flex w-48 items-center justify-end gap-1.5">
          <Input
            value={amountFocused ? l.amount : formatAmountDisplay(l.amount)}
            onFocus={() => setAmountFocusId(l.id)}
            onBlur={() => {
              setAmountFocusId(null);
              // With a formula, Montant always comes from the formula (kept).
              if (l.formula.trim()) {
                applyFormula(l.id, { quiet: true });
                return;
              }
              const n = parseDecimalInput(l.amount);
              if (n !== null) {
                patchLine(l.id, { amount: String(Math.round(n)) }, { apply: false });
              }
            }}
            onChange={(e) =>
              patchLine(l.id, { amount: parseAmountInput(e.target.value) }, { apply: false })
            }
            inputMode="numeric"
            required
            aria-label="Montant en FCFA"
            className={cn(
              "h-9 w-36 text-right tabular-nums",
              hasFormula && "bg-primary-soft/40 font-semibold text-foreground",
            )}
            title={
              hasFormula
                ? "Résultat de la formule (conservée). Effacez la formule pour forcer un montant libre."
                : "Montant en FCFA"
            }
          />
          <span className="shrink-0 text-xs font-medium text-muted-foreground">FCFA</span>
        </div>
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
          disabled={!canDelete}
          onClick={() => removeLine(l.id)}
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </Td>
    </Tr>
  );
}
