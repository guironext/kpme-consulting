import ExcelJS from "exceljs";
import { fileResponse, handleRoute } from "@/lib/api";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { FCFA_FORMAT, styleHeader, toBuffer, XLSX_MIME } from "@/lib/excel";
import { periodLabel } from "@/lib/format";
import { LINE_SECTIONS } from "@/lib/labels";
import { loadLivre } from "@/lib/payroll/livre";

/** Livre de paie + journal de paie as an Excel workbook. */
export async function GET(_request: Request, { params }: { params: Promise<{ periodId: string }> }) {
  return handleRoute(async () => {
    const { periodId } = await params;
    const session = await requirePermission("export:read");
    const period = await db.payrollPeriod.findFirst({ where: { id: periodId, organizationId: session.organizationId } });
    if (!period) throw new UserError("Période introuvable.");
    const { rows, journalRows, totals } = await loadLivre(session.organizationId, periodId);
    if (rows.length === 0) throw new UserError("Aucun bulletin : calculez d'abord la paie.");

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Nova Paie";
    const label = periodLabel(period.year, period.month);

    const livre = workbook.addWorksheet("Livre de paie", { views: [{ state: "frozen", ySplit: 2, xSplit: 2 }] });
    livre.addRow([`Livre de paie - ${label}`]).font = { bold: true, size: 13 };
    const header = livre.addRow([
      "Matricule", "Salarié", "Brut", "Base CNPS", "CNPS salariale", "CMU salariale", "ITS",
      "Retenues", "Net à payer", "Cotisations patronales", "Taxes patronales", "Coût employeur",
    ]);
    styleHeader(header);
    for (const r of rows) {
      livre.addRow([
        r.matricule, r.name, r.gross, r.cnpsBase, r.cnpsEmployee, r.cmuEmployee, r.its,
        r.deductions, r.netPay, r.employerContributions, r.employerTaxes, r.employerCost,
      ]);
    }
    const total = livre.addRow([
      "", `Total (${rows.length})`, totals.gross, totals.cnpsBase, totals.cnpsEmployee, totals.cmuEmployee, totals.its,
      totals.deductions, totals.netPay, totals.employerContributions, totals.employerTaxes, totals.employerCost,
    ]);
    total.font = { bold: true };
    livre.columns.forEach((col, i) => {
      col.width = i === 1 ? 32 : i === 0 ? 12 : 16;
      if (i >= 2) col.numFmt = FCFA_FORMAT;
    });

    const journal = workbook.addWorksheet("Journal de paie");
    journal.addRow([`Journal de paie - ${label}`]).font = { bold: true, size: 13 };
    styleHeader(journal.addRow(["Section", "Code", "Libellé", "Montant"]));
    for (const j of journalRows) {
      journal.addRow([LINE_SECTIONS[j.section as keyof typeof LINE_SECTIONS], j.code, j.label, j.amount]);
    }
    journal.columns = [{ width: 26 }, { width: 24 }, { width: 52 }, { width: 18, style: { numFmt: FCFA_FORMAT } }];

    const mm = String(period.month).padStart(2, "0");
    return fileResponse(await toBuffer(workbook), XLSX_MIME, `livre-de-paie-${period.year}-${mm}.xlsx`);
  });
}
