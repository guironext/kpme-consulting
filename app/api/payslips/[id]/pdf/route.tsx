import { renderToBuffer } from "@react-pdf/renderer";
import { fileResponse, handleRoute, safeFilename } from "@/lib/api";
import { requireAnyPermission } from "@/lib/auth/session";
import { can } from "@/lib/auth/permissions";
import { db } from "@/lib/db";
import { ForbiddenError, UserError } from "@/lib/errors";
import { PayslipDocument } from "@/lib/pdf/payslip-document";
import { loadPayslipsForPdf } from "@/lib/pdf/payslip-data";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleRoute(async () => {
    const { id } = await params;
    const session = await requireAnyPermission(["export:read", "payslip:read:own"]);

    const payslip = await db.payslip.findFirst({
      where: { id, organizationId: session.organizationId },
      include: { period: true },
    });
    if (!payslip) throw new UserError("Bulletin introuvable.");

    // Staff with export rights see everything; others only their own validated payslips.
    if (!can(session.role, "export:read")) {
      const own = session.employeeId === payslip.employeeId;
      const published = payslip.period.status === "VALIDATED" || payslip.period.status === "CLOSED";
      if (!own || !published) throw new ForbiddenError();
    }

    const data = await loadPayslipsForPdf({ id }, session.organizationId);
    const buffer = await renderToBuffer(<PayslipDocument payslips={data} />);
    return fileResponse(new Uint8Array(buffer), "application/pdf", `bulletin-${safeFilename(payslip.number)}.pdf`, true);
  });
}
