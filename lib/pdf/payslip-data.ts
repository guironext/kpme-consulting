import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { PayslipPdfData } from "./payslip-document";

type PayslipWithLines = Prisma.PayslipGetPayload<{ include: { lines: true; period: true } }>;

export async function loadPayslipsForPdf(where: Prisma.PayslipWhereInput, organizationId: string): Promise<PayslipPdfData[]> {
  const [org, payslips] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    db.payslip.findMany({
      where: { ...where, organizationId },
      include: { lines: { orderBy: { sortOrder: "asc" } }, period: true },
      orderBy: { number: "asc" },
    }),
  ]);
  return payslips.map((p) => toPdfData(p, org));
}

function toPdfData(
  p: PayslipWithLines,
  org: { name: string; legalName: string | null; cnpsNumber: string | null; taxId: string | null; address: string | null; city: string | null },
): PayslipPdfData {
  return {
    company: {
      name: org.name,
      legalName: org.legalName,
      cnpsNumber: org.cnpsNumber,
      taxId: org.taxId,
      address: org.address,
      city: org.city,
    },
    period: { year: p.period.year, month: p.period.month },
    provisional: p.period.status !== "VALIDATED" && p.period.status !== "CLOSED",
    number: p.number,
    employee: p.employeeSnapshot as Record<string, string | null>,
    lines: p.lines.map((l) => ({
      code: l.code,
      label: l.label,
      section: l.section,
      base: l.base?.toString() ?? null,
      rate: l.rate?.toString() ?? null,
      amount: l.amount.toString(),
      note: l.note,
    })),
    totals: {
      gross: p.gross.toString(),
      employeeContributions: p.employeeContributions.toString(),
      its: p.its.toString(),
      deductions: p.deductions.toString(),
      netPay: p.netPay.toString(),
      netTaxable: p.netTaxable.toString(),
      employerContributions: p.employerContributions.toString(),
      employerTaxes: p.employerTaxes.toString(),
      employerCost: p.employerCost.toString(),
    },
  };
}
