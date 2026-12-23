import Link from "next/link";
import { notFound } from "next/navigation";
import { VariablesGrid, type GridColumn, type GridRow } from "@/components/payroll/variables-grid";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState, Notice, PageHeader } from "@/components/ui/page";
import { pathsFor } from "@/lib/auth/app-paths";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { periodLabel } from "@/lib/format";
import { periodBounds } from "@/lib/payroll/service";
import { saveVariables } from "../../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Variables de paie" };

const UNIT = { AMOUNT: "FCFA", OVERTIME: "heures", ABSENCE_DAYS: "jours", RATE_OF_BASE: "%" } as const;

export default async function VariablesPage({ params }: { params: Promise<{ periodId: string }> }) {
  const { periodId } = await params;
  const session = await requirePagePermission("payroll:read");
  const orgId = session.organizationId;
  const payrollBase = pathsFor(session.role).payroll;

  const period = await db.payrollPeriod.findFirst({ where: { id: periodId, organizationId: orgId } });
  if (!period) notFound();

  const { start, end } = periodBounds(period.year, period.month);
  const startDate = new Date(`${start}T00:00:00.000Z`);
  const endDate = new Date(`${end}T00:00:00.000Z`);

  const [items, employees, variables, recurring] = await Promise.all([
    db.payrollItem.findMany({ where: { organizationId: orgId, active: true }, orderBy: [{ kind: "asc" }, { sortOrder: "asc" }] }),
    db.employee.findMany({
      where: {
        organizationId: orgId,
        status: { not: "LEFT" },
        hireDate: { lte: endDate },
        OR: [{ exitDate: null }, { exitDate: { gte: startDate } }],
        periodExclusions: { none: { periodId } },
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: { id: true, firstName: true, lastName: true, matricule: true },
    }),
    db.payrollVariable.findMany({ where: { organizationId: orgId, periodId } }),
    db.recurringElement.findMany({
      where: { organizationId: orgId, startDate: { lte: endDate }, OR: [{ endDate: null }, { endDate: { gte: startDate } }] },
    }),
  ]);

  const columns: GridColumn[] = items.map((i) => ({ itemId: i.id, code: i.code, label: i.label, unit: UNIT[i.calc] }));
  const itemById = new Map(items.map((i) => [i.id, i]));

  const valueOf = (v: { amount: unknown; quantity: unknown; rate: unknown }, calc: keyof typeof UNIT) => {
    const raw = calc === "AMOUNT" ? v.amount : calc === "RATE_OF_BASE" ? v.rate : v.quantity;
    return raw === null || raw === undefined ? "" : String(raw);
  };

  const rows: GridRow[] = employees.map((e) => {
    const values: Record<string, string> = {};
    const rec: Record<string, string> = {};
    for (const v of variables.filter((x) => x.employeeId === e.id)) {
      const item = itemById.get(v.itemId);
      if (item) values[v.itemId] = valueOf(v, item.calc);
    }
    for (const r of recurring.filter((x) => x.employeeId === e.id)) {
      const recurringValue = r.amount ?? r.quantity ?? r.rate;
      if (itemById.has(r.itemId) && recurringValue) {
        rec[r.itemId] = new Intl.NumberFormat("fr-FR").format(Number(recurringValue));
      }
    }
    return { employeeId: e.id, label: `${e.lastName} ${e.firstName}`, matricule: e.matricule, values, recurring: rec };
  });

  const locked = period.status === "CLOSED" || period.status === "VALIDATED";
  const canWrite = session.permissions.has("variables:write") && !locked;

  return (
    <>
      <PageHeader
        title={`Variables — ${periodLabel(period.year, period.month)}`}
        description="Heures supplémentaires, primes, absences, avances : une ligne par salarié, une colonne par rubrique."
        actions={<Link href={`${payrollBase}/${periodId}`} className={buttonVariants({ variant: "outline" })}>Retour à la période</Link>}
      />
      {locked ? (
        <Notice tone="info" className="mb-4">
          {period.status === "CLOSED" ? "Période clôturée : lecture seule." : "Période validée : dévalidez-la pour modifier les variables."}
        </Notice>
      ) : null}
      {employees.length === 0 ? (
        <EmptyState title="Aucun salarié à payer sur cette période" description="Créez des salariés avant de saisir des variables." />
      ) : (
        <VariablesGrid
          periodId={periodId}
          columns={columns}
          rows={rows}
          readOnly={!canWrite}
          save={saveVariables.bind(null, periodId)}
        />
      )}
    </>
  );
}
