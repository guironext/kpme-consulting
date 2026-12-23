import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page";
import { Table, TableWrap, Td, Th, Tr } from "@/components/ui/table";
import {
  PayrollItemsManager,
  type EditablePayrollItem,
} from "@/components/settings/payroll-items-manager";
import { requirePagePermission } from "@/lib/auth/session";
import { db, withDbRetry } from "@/lib/db";
import { formatFcfa } from "@/lib/format";
import { ITEM_CALC, isExceptionalPayrollItem, isNonSoumisePayrollItem, itemTypeLabel } from "@/lib/labels";
import { ensureAsciiPayrollItemCodes } from "@/lib/payroll/ascii-item-codes";
import { ensureExceptionalPayrollItems } from "@/lib/payroll/exceptional-items";
import { removeHourlyBaseSalaryItem } from "@/lib/payroll/hourly-base";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Plan de paie" };

export default async function PayrollItemsPage() {
  const session = await requirePagePermission("settings:read");
  const canWrite = session.permissions.has("settings:write");
  await withDbRetry(() => ensureAsciiPayrollItemCodes(session.organizationId));
  await withDbRetry(() => ensureExceptionalPayrollItems(session.organizationId));
  await withDbRetry(() => removeHourlyBaseSalaryItem(session.organizationId));
  const rows = await withDbRetry(() =>
    db.payrollItem.findMany({
      where: { organizationId: session.organizationId },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
    }),
  );

  const items: EditablePayrollItem[] = rows.map((i) => ({
    id: i.id,
    code: i.code,
    label: i.label,
    description: i.description,
    kind: i.kind,
    calc: i.calc,
    taxable: i.taxable,
    cnpsSubject: i.cnpsSubject,
    inKind: i.inKind,
    exemptCeiling: i.exemptCeiling?.toString() ?? null,
    defaultRate: i.defaultRate?.toString() ?? null,
    defaultFormula: i.defaultFormula,
    overtimeCoefficient: i.overtimeCoefficient?.toString() ?? null,
    sortOrder: i.sortOrder,
    active: i.active,
  }));

  return (
    <>
      <PageHeader
        title="Plan de paie"
        description={`Rubriques de « ${session.organizationName} ». La colonne Code utilise uniquement des codes ASCII numériques (ex. 1000, 1020). Les cotisations CNPS, la taxe d'apprentissage, la FPC, la CN et la rubrique Non imposable (indemnité de transport, acompte paie, assurance) et la rubrique Exceptionnelle (allocation de congé, gratification) sont affichées pour toutes les sociétés. L'allocation de congé apparaît sur le bulletin de congés. La gratification apparaît sur le bulletin de gratification. ${
          canWrite
            ? "Modifiez code, libellé, formule et autres paramètres."
            : "Consultation seule."
        }`}
      />
      {canWrite ? (
        <PayrollItemsManager items={items} />
      ) : (
        <Card>
          <TableWrap>
            <Table>
              <thead>
                <tr>
                  <Th>Code</Th>
                  <Th>Libellé</Th>
                  <Th>Type</Th>
                  <Th>Calcul</Th>
                  <Th>Formule</Th>
                  <Th className="text-right">Exonéré jusqu&apos;à</Th>
                  <Th>État</Th>
                </tr>
              </thead>
              <tbody>
                {items
                  .filter((i) => !isNonSoumisePayrollItem(i) && !isExceptionalPayrollItem(i))
                  .map((i) => (
                    <Tr key={i.id} className={i.active ? undefined : "opacity-60"}>
                      <Td className="font-mono text-xs">{i.code}</Td>
                      <Td>{i.label}</Td>
                      <Td>{itemTypeLabel(i)}</Td>
                      <Td className="text-muted-foreground">{ITEM_CALC[i.calc]}</Td>
                      <Td className="font-mono text-xs text-muted-foreground">
                        {i.defaultFormula?.trim() || "—"}
                      </Td>
                      <Td className="num">{i.exemptCeiling ? formatFcfa(i.exemptCeiling) : "—"}</Td>
                      <Td>
                        <Badge tone={i.active ? "success" : "neutral"}>
                          {i.active ? "Active" : "Inactive"}
                        </Badge>
                      </Td>
                    </Tr>
                  ))}
                {items.some((i) => isExceptionalPayrollItem(i)) ? (
                  <Tr className="hover:bg-transparent">
                    <Td colSpan={7} className="bg-muted/60 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Exceptionnelle
                    </Td>
                  </Tr>
                ) : null}
                {items
                  .filter((i) => isExceptionalPayrollItem(i))
                  .map((i) => (
                    <Tr key={i.id} className={i.active ? undefined : "opacity-60"}>
                      <Td className="font-mono text-xs">{i.code}</Td>
                      <Td>{i.label}</Td>
                      <Td>{itemTypeLabel(i)}</Td>
                      <Td className="text-muted-foreground">{ITEM_CALC[i.calc]}</Td>
                      <Td className="font-mono text-xs text-muted-foreground">
                        {i.defaultFormula?.trim() || "—"}
                      </Td>
                      <Td className="num">{i.exemptCeiling ? formatFcfa(i.exemptCeiling) : "—"}</Td>
                      <Td>
                        <Badge tone={i.active ? "success" : "neutral"}>
                          {i.active ? "Active" : "Inactive"}
                        </Badge>
                      </Td>
                    </Tr>
                  ))}
                {items.some((i) => isNonSoumisePayrollItem(i)) ? (
                  <Tr className="hover:bg-transparent">
                    <Td colSpan={7} className="bg-muted/60 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Non imposable
                    </Td>
                  </Tr>
                ) : null}
                {items
                  .filter((i) => isNonSoumisePayrollItem(i))
                  .map((i) => (
                    <Tr key={i.id} className={i.active ? undefined : "opacity-60"}>
                      <Td className="font-mono text-xs">{i.code}</Td>
                      <Td>{i.label}</Td>
                      <Td>{itemTypeLabel(i)}</Td>
                      <Td className="text-muted-foreground">{ITEM_CALC[i.calc]}</Td>
                      <Td className="font-mono text-xs text-muted-foreground">
                        {i.defaultFormula?.trim() || "—"}
                      </Td>
                      <Td className="num">{i.exemptCeiling ? formatFcfa(i.exemptCeiling) : "—"}</Td>
                      <Td>
                        <Badge tone={i.active ? "success" : "neutral"}>
                          {i.active ? "Active" : "Inactive"}
                        </Badge>
                      </Td>
                    </Tr>
                  ))}
              </tbody>
            </Table>
          </TableWrap>
        </Card>
      )}
    </>
  );
}
