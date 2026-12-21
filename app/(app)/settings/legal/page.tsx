import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/form";
import { Notice, PageHeader } from "@/components/ui/page";
import { SubmitButton } from "@/components/ui/submit-button";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { formatDate, formatFcfa, formatNumber, toIsoDate } from "@/lib/format";
import { RULE_GROUPS } from "@/lib/labels";
import { addBracketSet, addReductionSet, addRuleVersion } from "../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Paramètres légaux" };

function display(unit: string, value: { toString(): string }) {
  const n = Number(value.toString());
  if (unit === "RATE") return `${formatNumber(n * 100)} %`;
  if (unit === "AMOUNT") return `${formatFcfa(n)} FCFA`;
  if (unit === "FLAG") return n ? "Oui" : "Non";
  return formatNumber(n);
}

export default async function LegalPage() {
  const session = await requirePagePermission("settings:read");
  const orgId = session.organizationId;
  const canWrite = session.permissions.has("settings:write");
  const today = new Date();
  const { ensureNationalContributionRule } = await import("@/lib/payroll/national-contribution");
  await ensureNationalContributionRule(orgId);
  const { ensureCmuRules } = await import("@/lib/payroll/cmu");
  await ensureCmuRules(orgId);

  const [rules, brackets, reductions] = await Promise.all([
    db.legalRule.findMany({ where: { organizationId: orgId }, orderBy: [{ group: "asc" }, { code: "asc" }, { effectiveFrom: "desc" }] }),
    db.incomeTaxBracket.findMany({ where: { organizationId: orgId }, orderBy: [{ effectiveFrom: "desc" }, { lowerBound: "asc" }] }),
    db.familyTaxReduction.findMany({ where: { organizationId: orgId }, orderBy: [{ effectiveFrom: "desc" }, { parts: "asc" }] }),
  ]);

  // Group versions by code; the "current" one is the latest not in the future.
  const byCode = new Map<string, typeof rules>();
  for (const r of rules) byCode.set(r.code, [...(byCode.get(r.code) ?? []), r]);
  const groups = new Map<string, Array<{ code: string; versions: typeof rules }>>();
  for (const [code, versions] of byCode) {
    const g = versions[0]!.group;
    groups.set(g, [...(groups.get(g) ?? []), { code, versions }]);
  }
  const cmuOrder = [
    "CMU_EMPLOYEE_AMOUNT",
    "CMU_EMPLOYER_AMOUNT",
    "CMU_PER_BENEFICIARY_AMOUNT",
    "CMU_PER_BENEFICIARY_EMPLOYEE_AMOUNT",
  ];
  const cmuEntries = groups.get("CMU");
  if (cmuEntries) {
    cmuEntries.sort((a, b) => cmuOrder.indexOf(a.code) - cmuOrder.indexOf(b.code));
  }

  const setsByDate = <T extends { effectiveFrom: Date }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) map.set(toIsoDate(r.effectiveFrom), [...(map.get(toIsoDate(r.effectiveFrom)) ?? []), r]);
    return [...map.entries()];
  };
  const bracketSets = setsByDate(brackets);
  const reductionSets = setsByDate(reductions);

  return (
    <>
      <PageHeader
        title="Paramètres légaux"
        description={`Taux et barèmes versionnés pour « ${session.organizationName} ». Une paie utilise les valeurs en vigueur à la fin de sa période.`}
      />
      <Notice tone="warning" title="À valider par un expert paie" className="mb-6">
        Les valeurs d&apos;initialisation sont indicatives. Vérifiez-les auprès des sources officielles (CNPS, DGI, Code du travail, convention collective) avant d&apos;établir de vrais bulletins. Pour changer une valeur, ajoutez une nouvelle version avec sa date d&apos;effet.
      </Notice>

      {[...groups.entries()].map(([group, entries]) => (
        <Card key={group} className="mb-6">
          <CardHeader title={RULE_GROUPS[group] ?? group} />
          <TableWrap>
            <Table>
              <thead><tr><Th>Paramètre</Th><Th className="text-right">Valeur en vigueur</Th><Th>Depuis</Th><Th>Historique</Th>{canWrite ? <Th>Nouvelle version</Th> : null}</tr></thead>
              <tbody>
                {entries.map(({ code, versions }) => {
                  const current = versions.find((v) => v.effectiveFrom <= today) ?? versions[versions.length - 1]!;
                  const future = versions.filter((v) => v.effectiveFrom > today);
                  return (
                    <Tr key={code}>
                      <Td>
                        {current.label}
                        <span className="block font-mono text-[11px] text-muted-foreground">{code}</span>
                      </Td>
                      <Td className="num font-medium">{display(current.unit, current.value)}</Td>
                      <Td>{formatDate(current.effectiveFrom)}</Td>
                      <Td className="text-xs text-muted-foreground">
                        {future.map((f) => (
                          <Badge key={f.id} tone="primary" className="mr-1">{display(f.unit, f.value)} dès {formatDate(f.effectiveFrom)}</Badge>
                        ))}
                        {versions.length > 1 ? `${versions.length} version(s)` : "1 version"}
                      </Td>
                      {canWrite ? (
                        <Td>
                          <details>
                            <summary className="cursor-pointer text-primary">Modifier</summary>
                            <ActionForm action={addRuleVersion} className="mt-2 flex flex-wrap items-end gap-2">
                              <input type="hidden" name="code" value={code} />
                              <Field label={current.unit === "RATE" ? "Valeur (%)" : "Valeur"} name="value" id={`v-${code}`}>
                                <Input id={`v-${code}`} name="value" inputMode="decimal" required className="w-28" />
                              </Field>
                              <Field label="Effet au" name="effectiveFrom" id={`d-${code}`}>
                                <Input id={`d-${code}`} name="effectiveFrom" type="date" required />
                              </Field>
                              <Field label="Source" name="source" id={`s-${code}`}>
                                <Input id={`s-${code}`} name="source" placeholder="Loi de finances 2027…" className="w-48" />
                              </Field>
                              <SubmitButton size="sm">Ajouter</SubmitButton>
                            </ActionForm>
                          </details>
                        </Td>
                      ) : null}
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          </TableWrap>
        </Card>
      ))}

      <Card className="mb-6">
        <CardHeader title="Barème de l'ITS (mensuel)" description="Un barème par date d'effet ; tranches progressives." />
        <CardBody className="flex flex-col gap-6">
          {bracketSets.map(([date, rows]) => (
            <div key={date}>
              <p className="mb-2 text-sm font-medium">En vigueur à compter du {formatDate(date)}</p>
              <TableWrap>
                <Table>
                  <thead><tr><Th className="text-right">De (exclu)</Th><Th className="text-right">À (inclus)</Th><Th className="text-right">Taux</Th></tr></thead>
                  <tbody>
                    {rows.map((b) => (
                      <Tr key={b.id}>
                        <Td className="num">{formatFcfa(b.lowerBound)}</Td>
                        <Td className="num">{b.upperBound ? formatFcfa(b.upperBound) : "∞"}</Td>
                        <Td className="num">{formatNumber(Number(b.rate) * 100)} %</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              </TableWrap>
            </div>
          ))}
          {canWrite ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">Ajouter un nouveau barème</summary>
              <ActionForm action={addBracketSet} className="mt-4 flex flex-col gap-3">
                <Field label="Date d'effet" name="effectiveFrom" id="br-date"><Input id="br-date" name="effectiveFrom" type="date" required className="w-48" /></Field>
                <Field label="Tranches (une par ligne : borne basse ; borne haute ; taux %)" name="lines" id="br-lines" hint="Laissez la borne haute vide pour la dernière tranche. Exemple : 75000;240000;16">
                  <Textarea id="br-lines" name="lines" rows={7} required className="font-mono" placeholder={"0;75000;0\n75000;240000;16\n240000;;21"} />
                </Field>
                <div><SubmitButton pendingLabel="Enregistrement…">Enregistrer le barème</SubmitButton></div>
              </ActionForm>
            </details>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Réduction d'impôt pour charges de famille (mensuelle)" description="Montant déduit de l'ITS selon le nombre de parts." />
        <CardBody className="flex flex-col gap-6">
          {reductionSets.map(([date, rows]) => (
            <div key={date}>
              <p className="mb-2 text-sm font-medium">En vigueur à compter du {formatDate(date)}</p>
              <div className="flex flex-wrap gap-2">
                {rows.map((r) => (
                  <Badge key={r.id}>{formatNumber(r.parts)} part(s) : {formatFcfa(r.amount)}</Badge>
                ))}
              </div>
            </div>
          ))}
          {canWrite ? (
            <details>
              <summary className="cursor-pointer text-sm font-medium text-primary">Ajouter une nouvelle table</summary>
              <ActionForm action={addReductionSet} className="mt-4 flex flex-col gap-3">
                <Field label="Date d'effet" name="effectiveFrom" id="rd-date"><Input id="rd-date" name="effectiveFrom" type="date" required className="w-48" /></Field>
                <Field label="Lignes (parts ; réduction)" name="lines" id="rd-lines" hint="Exemple : 1.5;5500">
                  <Textarea id="rd-lines" name="lines" rows={6} required className="font-mono" placeholder={"1;0\n1.5;5500\n2;11000"} />
                </Field>
                <div><SubmitButton pendingLabel="Enregistrement…">Enregistrer la table</SubmitButton></div>
              </ActionForm>
            </details>
          ) : null}
        </CardBody>
      </Card>
    </>
  );
}
