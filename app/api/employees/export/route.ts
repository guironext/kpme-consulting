import ExcelJS from "exceljs";
import { fileResponse, handleRoute } from "@/lib/api";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { FCFA_FORMAT, styleHeader, toBuffer, XLSX_MIME } from "@/lib/excel";
import { toIsoDate } from "@/lib/format";
import { audit } from "@/lib/audit";

export async function GET() {
  return handleRoute(async () => {
    const session = await requirePermission("export:read");
    const canSalary = session.permissions.has("employee:salary");
    const employees = await db.employee.findMany({
      where: { organizationId: session.organizationId },
      orderBy: { matricule: "asc" },
      include: {
        department: true,
        position: true,
        contracts: { orderBy: { startDate: "desc" }, take: 1, include: { amendments: { orderBy: { effectiveDate: "desc" }, take: 1 } } },
      },
    });

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Salariés", { views: [{ state: "frozen", ySplit: 1 }] });
    const headers = ["Matricule", "Nom", "Prénoms", "Statut", "Date d'embauche", "Poste", "Service", "Parts", "N° CNPS", "E-mail", "Téléphone"];
    if (canSalary) headers.push("Contrat", "Salaire de base");
    styleHeader(sheet.addRow(headers));
    for (const e of employees) {
      const contract = e.contracts[0];
      const row: Array<string | number> = [
        e.matricule, e.lastName, e.firstName, e.status, toIsoDate(e.hireDate), e.position?.title ?? "", e.department?.name ?? "",
        Number(e.taxParts), e.cnpsNumber ?? "", e.email ?? "", e.phone ?? "",
      ];
      if (canSalary) row.push(contract?.type ?? "", Number(contract?.amendments[0]?.baseSalary ?? contract?.baseSalary ?? 0));
      sheet.addRow(row);
    }
    sheet.columns.forEach((c, i) => {
      c.width = i === 1 || i === 2 || i === 9 ? 26 : 16;
    });
    if (canSalary) sheet.getColumn(headers.length).numFmt = FCFA_FORMAT;

    await audit(session, { action: "employee.export", entity: "Employee", summary: `Export Excel de ${employees.length} salarié(s).` });
    return fileResponse(await toBuffer(workbook), XLSX_MIME, "salaries.xlsx");
  });
}
