import "server-only";
import { db } from "@/lib/db";
import { isBaseSalaryPayslipLine } from "@/lib/labels";

/** Data of the "livre de paie" (one row per employee) and "journal de paie" (totals per rubrique). */
export async function loadLivre(organizationId: string, periodId: string) {
  const { ensurePeriodNationalContribution } = await import("@/lib/payroll/national-contribution");
  await ensurePeriodNationalContribution(organizationId, periodId);
  const payslips = await db.payslip.findMany({
    where: { organizationId, periodId, sequence: 0 },
    include: { employee: { select: { matricule: true, lastName: true, firstName: true } }, lines: true },
    orderBy: { employee: { lastName: "asc" } },
  });

  const rows = payslips.map((p) => {
    const get = (...codes: string[]) =>
      Number(p.lines.find((l) => codes.includes(l.code))?.amount ?? 0);
    return {
      id: p.id,
      matricule: p.employee.matricule,
      name: `${p.employee.lastName} ${p.employee.firstName}`,
      gross: Number(p.gross),
      cnpsBase: Number(p.cnpsBase),
      cnpsEmployee: get("3030", "CNPS_RETRAITE_S"),
      cmuEmployee: get("3040", "CMU_S"),
      its: Number(p.its),
      deductions: Number(p.deductions),
      netPay: Number(p.netPay),
      employerContributions: Number(p.employerContributions),
      employerTaxes: Number(p.employerTaxes),
      employerCost: Number(p.employerCost),
    };
  });

  const journal = new Map<string, { code: string; label: string; section: string; amount: number; sortOrder: number }>();
  for (const p of payslips) {
    for (const l of p.lines) {
      const label =
        p.type === "NORMAL" && isBaseSalaryPayslipLine(l) ? "Salaire catégoriel" : l.label;
      const entry = journal.get(l.code) ?? {
        code: l.code,
        label,
        section: l.section,
        amount: 0,
        sortOrder: l.sortOrder,
      };
      if (p.type === "NORMAL" && isBaseSalaryPayslipLine(l)) entry.label = "Salaire catégoriel";
      entry.amount += Number(l.amount);
      journal.set(l.code, entry);
    }
  }
  const sectionOrder = ["EARNING", "EMPLOYEE_CONTRIBUTION", "TAX", "DEDUCTION", "EMPLOYER_CONTRIBUTION", "EMPLOYER_TAX"];
  const journalRows = [...journal.values()].sort(
    (a, b) => sectionOrder.indexOf(a.section) - sectionOrder.indexOf(b.section) || a.sortOrder - b.sortOrder,
  );

  const total = (key: keyof (typeof rows)[number]) => rows.reduce((acc, r) => acc + Number(r[key]), 0);
  const totals = {
    gross: total("gross"),
    cnpsBase: total("cnpsBase"),
    cnpsEmployee: total("cnpsEmployee"),
    cmuEmployee: total("cmuEmployee"),
    its: total("its"),
    deductions: total("deductions"),
    netPay: total("netPay"),
    employerContributions: total("employerContributions"),
    employerTaxes: total("employerTaxes"),
    employerCost: total("employerCost"),
  };
  return { rows, journalRows, totals };
}
