import { Check, FileSpreadsheet, FileText, History, KeyRound, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { MockFrame } from "@/components/marketing/blocks";
import { formatFcfa } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Illustrative mock-ups. Payslip figures come from the payroll engine run on the
 * indicative default parameters (salary 620 000, 2.5 tax parts, seniority since 2020).
 */

const PAYSLIP_LINES: Array<{ label: string; detail?: string; amount: number; tone?: "plus" | "minus" }> = [
  { label: "Salaire catégoriel", amount: 620_000, tone: "plus" },
  { label: "Prime d'ancienneté", detail: "6 % du salaire de base", amount: 37_200, tone: "plus" },
  { label: "CNPS – Retraite (salarié)", detail: "6,3 % sur 657 200", amount: -41_404, tone: "minus" },
  { label: "CMU (salarié)", amount: -500, tone: "minus" },
  { label: "ITS", detail: "Barème progressif, 2,5 parts", amount: -69_910, tone: "minus" },
];

export function PayslipMock({ className }: { className?: string }) {
  return (
    <MockFrame title="Bulletin de paie — décembre 2026" note="Exemple fictif calculé avec les paramètres indicatifs d'initialisation." className={className}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-semibold">Yao Kouassi</p>
          <p className="text-xs text-muted-foreground">M0002 · Comptable · 2,5 parts</p>
        </div>
        <Badge tone="success">Validé</Badge>
      </div>
      <ul className="divide-y divide-border text-sm">
        {PAYSLIP_LINES.map((l) => (
          <li key={l.label} className="flex items-baseline justify-between gap-4 py-2">
            <span>
              {l.label}
              {l.detail ? <span className="block text-[11px] text-muted-foreground">{l.detail}</span> : null}
            </span>
            <span className={cn("num font-medium", l.tone === "minus" ? "text-destructive" : "")}>{formatFcfa(l.amount)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center justify-between rounded-lg bg-primary px-4 py-3 text-primary-foreground">
        <span className="text-sm font-medium">Net à payer</span>
        <span className="num text-lg font-semibold">{formatFcfa(545_386)} FCFA</span>
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">Coût employeur : {formatFcfa(725_195)} FCFA · chaque ligne conserve base, taux et montant.</p>
    </MockFrame>
  );
}

const GRID_ROWS = [
  ["M0001", "Koné Awa", "—", "25 000", "—"],
  ["M0002", "Kouassi Yao", "12", "—", "50 000"],
  ["M0003", "Traoré Mariam", "—", "15 000", "—"],
  ["M0004", "N'Guessan Serge", "8", "—", "—"],
];

export function GridMock({ className }: { className?: string }) {
  return (
    <MockFrame title="Variables du mois — décembre 2026" className={className}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[26rem] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              {["Matricule", "Salarié", "H. sup. 15 %", "Prime", "Avance"].map((h) => (
                <th key={h} scope="col" className="border-b border-border px-2 py-2 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GRID_ROWS.map((row, r) => (
              <tr key={row[0]}>
                {row.map((cell, c) => (
                  <td
                    key={c}
                    className={cn(
                      "border-b border-border px-2 py-1.5",
                      c >= 2 && "num",
                      r === 1 && c === 2 && "rounded-sm bg-primary-soft font-medium text-primary outline-2 -outline-offset-2 outline-primary",
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground">
        {["Flèches / Tab", "Coller depuis Excel", "Brouillon enregistré"].map((t) => (
          <span key={t} className="rounded-md border border-border bg-muted px-2 py-1">{t}</span>
        ))}
      </div>
    </MockFrame>
  );
}

const PEOPLE = [
  { initials: "AK", name: "Awa Koné", role: "Directrice administrative", contract: "CDI" },
  { initials: "MT", name: "Mariam Traoré", role: "Assistante RH", contract: "CDI" },
  { initials: "RT", name: "Rose Tano", role: "Stagiaire", contract: "Stage" },
];

export function EmployeesMock({ className }: { className?: string }) {
  return (
    <MockFrame title="Dossier du personnel" className={className}>
      <ul className="divide-y divide-border">
        {PEOPLE.map((p) => (
          <li key={p.name} className="flex items-center gap-3 py-2.5">
            <span aria-hidden className="grid size-9 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary">{p.initials}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{p.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{p.role}</span>
            </span>
            <Badge tone={p.contract === "CDI" ? "primary" : "warning"}>{p.contract}</Badge>
          </li>
        ))}
      </ul>
      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <div className="flex items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-2">
          <KeyRound className="size-3.5 text-primary" aria-hidden /> IBAN chiffré · •••• 4821
        </div>
        <div className="flex items-center gap-2 rounded-md border border-border bg-muted/50 px-3 py-2">
          <History className="size-3.5 text-primary" aria-hidden /> Historique des avenants
        </div>
      </div>
    </MockFrame>
  );
}

const FILES = [
  { icon: FileText, name: "Bulletins_2026-12.pdf", meta: "Lot de bulletins", tone: "danger" as const, label: "PDF" },
  { icon: FileSpreadsheet, name: "Livre_de_paie_2026-12.xlsx", meta: "Brut, retenues, net, coût employeur", tone: "success" as const, label: "Excel" },
  { icon: FileSpreadsheet, name: "Salaries.xlsx", meta: "Export du personnel", tone: "success" as const, label: "Excel" },
];

export function DocsMock({ className }: { className?: string }) {
  return (
    <MockFrame title="Bulletins et états" className={className}>
      <ul className="space-y-2">
        {FILES.map((f) => (
          <li key={f.name} className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5">
            <f.icon className="size-5 shrink-0 text-primary" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{f.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{f.meta}</span>
            </span>
            <Badge tone={f.tone}>{f.label}</Badge>
          </li>
        ))}
      </ul>
    </MockFrame>
  );
}

const AUDIT = [
  { action: "payroll.close", text: "Période 11/2026 clôturée", who: "Awa Koné", when: "30 nov. · 18:42" },
  { action: "employee.update", text: "Salaire de base modifié", who: "Mariam Traoré", when: "28 nov. · 10:15", diff: ["480 000", "495 000"] },
  { action: "settings.rule", text: "Plafond CNPS : nouvelle version", who: "Awa Koné", when: "02 nov. · 09:03" },
];

export function AuditMock({ className }: { className?: string }) {
  return (
    <MockFrame title="Journal d'audit" className={className}>
      <ul className="divide-y divide-border">
        {AUDIT.map((e) => (
          <li key={e.action + e.when} className="py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{e.action}</code>
              <span className="text-xs text-muted-foreground">{e.when}</span>
            </div>
            <p className="mt-1">{e.text} <span className="text-muted-foreground">· {e.who}</span></p>
            {e.diff ? (
              <p className="mt-1 text-xs">
                <span className="rounded bg-destructive-soft px-1.5 py-0.5 text-destructive line-through">{e.diff[0]}</span>{" "}
                <span className="rounded bg-success-soft px-1.5 py-0.5 text-success">{e.diff[1]}</span>
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-3 flex items-center gap-2 rounded-md bg-primary-soft px-3 py-2 text-xs text-primary">
        <ShieldCheck className="size-3.5" aria-hidden /> Aucune entrée ne peut être modifiée ni supprimée.
      </p>
    </MockFrame>
  );
}

const VERSIONS = [
  { from: "01/01/2024", value: "1 647 315", current: false },
  { from: "01/01/2027", value: "1 700 000", current: true },
];

export function RulesMock({ className }: { className?: string }) {
  return (
    <MockFrame title="Paramètres légaux — plafond CNPS retraite" note="Exemple fictif : une nouvelle version ne modifie jamais les paies passées." className={className}>
      <ol className="relative space-y-4 border-l border-border pl-6">
        {VERSIONS.map((v) => (
          <li key={v.from} className="relative">
            <span aria-hidden className={cn("absolute -left-[1.9rem] top-1 grid size-4 place-items-center rounded-full border-2", v.current ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card")}>
              {v.current ? <Check className="size-2.5" /> : null}
            </span>
            <p className="text-xs text-muted-foreground">À compter du {v.from}</p>
            <p className="font-medium tabular-nums">{v.value} FCFA</p>
          </li>
        ))}
      </ol>
    </MockFrame>
  );
}
