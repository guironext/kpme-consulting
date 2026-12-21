"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Notice } from "@/components/ui/page";
import type { ActionState } from "@/lib/actions";
import type { ImportReport } from "@/app/(app)/employees/import/actions";

type ImportAction = (state: ActionState<ImportReport>, formData: FormData) => Promise<ActionState<ImportReport>>;

export function ImportForm({ action }: { action: ImportAction }) {
  const [state, formAction, pending] = useActionState(action, null);
  const report = state?.ok ? state.data : undefined;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="file"
          name="file"
          accept=".csv,.xlsx,.pdf,application/pdf"
          required
          className="max-w-sm py-1.5"
          aria-label="Fichier à importer"
        />
        <Button type="submit" name="mode" value="preview" variant="secondary" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
          Vérifier le fichier
        </Button>
        <Button
          type="submit"
          name="mode"
          value="import"
          disabled={pending}
          title="Importe uniquement si aucune ligne n'est en erreur"
        >
          Importer
        </Button>
      </div>

      {state && !state.ok ? <Notice tone="danger">{state.error}</Notice> : null}

      {report ? (
        <div className="flex flex-col gap-3">
          <Notice
            tone={report.errors.length > 0 ? "danger" : report.created > 0 ? "success" : "info"}
            title={
              report.created > 0
                ? `${report.created} salarié(s) importé(s)`
                : report.errors.length > 0
                  ? `${report.errors.length} erreur(s) — rien n'a été importé`
                  : "Fichier valide"
            }
          >
            {report.total} ligne(s) lues, {report.valid} valide(s).
            {report.unknownHeaders.length > 0 ? ` Colonnes ignorées : ${report.unknownHeaders.join(", ")}.` : ""}
          </Notice>
          {report.warnings.length > 0 ? (
            <ul className="max-h-72 overflow-auto rounded-md border border-border text-sm">
              {report.warnings.slice(0, 200).map((warning, index) => (
                <li key={`w-${index}`} className="flex gap-3 border-b border-border px-3 py-2 last:border-0">
                  <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">ligne {warning.line}</span>
                  <span>{warning.message}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {report.errors.length > 0 ? (
            <ul className="max-h-72 overflow-auto rounded-md border border-border text-sm">
              {report.errors.slice(0, 200).map((e, i) => (
                <li key={i} className="flex gap-3 border-b border-border px-3 py-2 last:border-0">
                  <span className="w-16 shrink-0 font-mono text-xs text-muted-foreground">ligne {e.line}</span>
                  <span>{e.message}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}
