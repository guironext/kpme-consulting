"use client";

import * as React from "react";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/page";
import type { ActionState } from "@/lib/actions";
import { cn } from "@/lib/utils";

export interface GridColumn {
  itemId: string;
  code: string;
  label: string;
  unit: string;
}

export interface GridRow {
  employeeId: string;
  label: string;
  matricule: string;
  /** itemId → current saved value */
  values: Record<string, string>;
  /** itemId → recurring amount applied when the cell is empty */
  recurring: Record<string, string>;
}

type SaveAction = (changesJson: string) => Promise<ActionState<{ saved: number }>>;

const key = (employeeId: string, itemId: string) => `${employeeId}|${itemId}`;
const NUMERIC = /^-?\d+([.,]\d+)?$/;

function parseNumber(value: string): number | null {
  const clean = value.replace(/[\s\u00a0\u202f]/g, "");
  return NUMERIC.test(clean) ? Number(clean.replace(",", ".")) : null;
}

export function VariablesGrid({
  periodId,
  columns,
  rows,
  readOnly,
  save,
}: {
  periodId: string;
  columns: GridColumn[];
  rows: GridRow[];
  readOnly: boolean;
  save: SaveAction;
}) {
  const baseline = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const row of rows) for (const col of columns) map[key(row.employeeId, col.itemId)] = row.values[col.itemId] ?? "";
    return map;
  }, [rows, columns]);

  const [saved, setSaved] = React.useState(baseline);
  const [values, setValues] = React.useState(baseline);
  const [state, setState] = React.useState<ActionState<{ saved: number }>>(null);
  const [pending, startTransition] = React.useTransition();
  const [restored, setRestored] = React.useState(false);
  const tableRef = React.useRef<HTMLTableElement>(null);
  const storageKey = `nova-paie:variables:${periodId}`;

  // Draft backup: restore unsaved work after a refresh / connection loss.
  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return;
      const draft = JSON.parse(raw) as Record<string, string>;
      const entries = Object.entries(draft).filter(([k, v]) => k in baseline && baseline[k] !== v);
      if (entries.length === 0) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time restore from localStorage after mount
      setValues((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
      setRestored(true);
    } catch {
      /* ignore corrupted draft */
    }
  }, [storageKey, baseline]);

  const dirtyKeys = React.useMemo(
    () => Object.keys(values).filter((k) => (values[k] ?? "") !== (saved[k] ?? "")),
    [values, saved],
  );

  React.useEffect(() => {
    try {
      if (dirtyKeys.length === 0) window.localStorage.removeItem(storageKey);
      else window.localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(dirtyKeys.map((k) => [k, values[k]]))));
    } catch {
      /* storage unavailable */
    }
  }, [dirtyKeys, values, storageKey]);

  React.useEffect(() => {
    if (dirtyKeys.length === 0) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirtyKeys.length]);

  const invalid = React.useMemo(
    () => new Set(dirtyKeys.filter((k) => (values[k] ?? "") !== "" && parseNumber(values[k] ?? "") === null)),
    [dirtyKeys, values],
  );

  const focusCell = (r: number, c: number) => {
    const el = tableRef.current?.querySelector<HTMLInputElement>(`input[data-r="${r}"][data-c="${c}"]`);
    el?.focus();
    el?.select();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    const el = e.currentTarget;
    switch (e.key) {
      case "Enter":
      case "ArrowDown":
        e.preventDefault();
        focusCell(Math.min(rows.length - 1, r + 1), c);
        break;
      case "ArrowUp":
        e.preventDefault();
        focusCell(Math.max(0, r - 1), c);
        break;
      case "ArrowRight":
        if (el.selectionStart === el.value.length && el.selectionEnd === el.value.length) {
          e.preventDefault();
          focusCell(r, Math.min(columns.length - 1, c + 1));
        }
        break;
      case "ArrowLeft":
        if (el.selectionStart === 0 && el.selectionEnd === 0) {
          e.preventDefault();
          focusCell(r, Math.max(0, c - 1));
        }
        break;
    }
  };

  /** Pasting a block copied from Excel fills the grid starting at the focused cell. */
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, r: number, c: number) => {
    const text = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(text.trim())) return; // single value: default behaviour
    e.preventDefault();
    const lines = text.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
    setValues((prev) => {
      const next = { ...prev };
      lines.forEach((line, i) => {
        const row = rows[r + i];
        if (!row) return;
        line.split("\t").forEach((cell, j) => {
          const col = columns[c + j];
          if (col) next[key(row.employeeId, col.itemId)] = cell.trim();
        });
      });
      return next;
    });
  };

  const onSave = () => {
    const changes = dirtyKeys.map((k) => {
      const [employeeId, itemId] = k.split("|") as [string, string];
      return { employeeId, itemId, value: values[k] ?? "" };
    });
    startTransition(async () => {
      const result = await save(JSON.stringify(changes));
      setState(result);
      if (result?.ok) {
        setSaved({ ...values });
        setRestored(false);
      }
    });
  };

  const totals = columns.map((col) =>
    rows.reduce((acc, row) => acc + (parseNumber(values[key(row.employeeId, col.itemId)] ?? "") ?? 0), 0),
  );

  return (
    <div className="flex flex-col gap-4">
      {restored ? (
        <Notice tone="warning" title="Brouillon restauré">
          Des modifications non enregistrées ont été retrouvées sur cet appareil. Enregistrez-les ou rechargez pour les abandonner.
        </Notice>
      ) : null}
      {state && !state.ok ? <Notice tone="danger">{state.error}</Notice> : null}
      {state?.ok && state.message ? <Notice tone="success">{state.message}</Notice> : null}

      {!readOnly ? (
        <div className="no-print flex flex-wrap items-center gap-3">
          <Button onClick={onSave} disabled={pending || dirtyKeys.length === 0 || invalid.size > 0}>
            {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />}
            Enregistrer{dirtyKeys.length > 0 ? ` (${dirtyKeys.length})` : ""}
          </Button>
          <p className="text-xs text-muted-foreground">
            Flèches / Entrée pour naviguer · collez un bloc depuis Excel · un champ vide supprime la variable ·
            les valeurs en gris sont des éléments récurrents appliqués automatiquement.
          </p>
          {invalid.size > 0 ? <p className="text-xs text-destructive">{invalid.size} valeur(s) non numérique(s).</p> : null}
        </div>
      ) : null}

      <div className="overflow-auto rounded-lg border border-border bg-card shadow-sm">
        <table ref={tableRef} className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-56 border-b border-border bg-muted px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Salarié
              </th>
              {columns.map((col) => (
                <th
                  key={col.itemId}
                  title={col.label}
                  className="min-w-28 border-b border-l border-border bg-muted px-2 py-2 text-right text-xs font-semibold text-muted-foreground"
                >
                  <span className="block max-w-28 truncate">{col.label}</span>
                  <span className="font-normal opacity-70">{col.unit}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, r) => (
              <tr key={row.employeeId} className="hover:bg-accent/40">
                <th scope="row" className="sticky left-0 z-10 border-b border-border bg-card px-3 py-1 text-left font-normal">
                  <span className="font-medium">{row.label}</span>
                  <span className="ml-2 font-mono text-xs text-muted-foreground">{row.matricule}</span>
                </th>
                {columns.map((col, c) => {
                  const k = key(row.employeeId, col.itemId);
                  const isDirty = (values[k] ?? "") !== (saved[k] ?? "");
                  return (
                    <td key={col.itemId} className="border-b border-l border-border p-0">
                      <input
                        data-r={r}
                        data-c={c}
                        value={values[k] ?? ""}
                        readOnly={readOnly}
                        placeholder={row.recurring[col.itemId] ?? ""}
                        inputMode="decimal"
                        aria-label={`${col.label} — ${row.label}`}
                        aria-invalid={invalid.has(k) || undefined}
                        onChange={(e) => setValues((prev) => ({ ...prev, [k]: e.target.value }))}
                        onKeyDown={(e) => onKeyDown(e, r, c)}
                        onPaste={(e) => onPaste(e, r, c)}
                        onFocus={(e) => e.currentTarget.select()}
                        className={cn(
                          "num h-9 w-full bg-transparent px-2 text-right outline-none placeholder:text-muted-foreground/60 focus:bg-primary-soft focus:ring-2 focus:ring-inset focus:ring-ring",
                          isDirty && "bg-warning-soft",
                          invalid.has(k) && "bg-destructive-soft text-destructive",
                        )}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th className="sticky left-0 z-10 bg-muted px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Total
              </th>
              {totals.map((t, i) => (
                <td key={columns[i]!.itemId} className="num border-l border-border bg-muted px-2 py-2 text-xs font-medium">
                  {t ? new Intl.NumberFormat("fr-FR").format(t) : ""}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
