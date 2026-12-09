import { renderToBuffer } from "@react-pdf/renderer";
import { fileResponse, handleRoute } from "@/lib/api";
import { requirePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { UserError } from "@/lib/errors";
import { PayslipDocument } from "@/lib/pdf/payslip-document";
import { loadPayslipsForPdf } from "@/lib/pdf/payslip-data";

/** All payslips of a period in a single PDF (batch printing). */
export async function GET(_request: Request, { params }: { params: Promise<{ periodId: string }> }) {
  return handleRoute(async () => {
    const { periodId } = await params;
    const session = await requirePermission("export:read");
    const period = await db.payrollPeriod.findFirst({ where: { id: periodId, organizationId: session.organizationId } });
    if (!period) throw new UserError("Période introuvable.");

    const data = await loadPayslipsForPdf({ periodId, sequence: 0 }, session.organizationId);
    if (data.length === 0) throw new UserError("Aucun bulletin à imprimer : calculez d'abord la paie.");
    const buffer = await renderToBuffer(<PayslipDocument payslips={data} />);
    const mm = String(period.month).padStart(2, "0");
    return fileResponse(new Uint8Array(buffer), "application/pdf", `bulletins-${period.year}-${mm}.pdf`, true);
  });
}
