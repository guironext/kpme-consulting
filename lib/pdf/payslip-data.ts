import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { periodBounds } from "@/lib/payroll/service";
import type { PayslipPdfData } from "./payslip-document";

type PayslipWithLines = Prisma.PayslipGetPayload<{ include: { lines: true; period: true } }>;

function logoDataUrl(mime: string | null | undefined, bytes: Uint8Array | Buffer | null | undefined): string | null {
  if (!mime || !bytes || bytes.length === 0) return null;
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

/** Same product logo as the public site / auth screens, used when the company has none. */
async function defaultProductLogoDataUrl(): Promise<string | null> {
  try {
    const file = path.join(process.cwd(), "public", "nova-paie-logo.png");
    const bytes = await readFile(file);
    return logoDataUrl("image/png", bytes);
  } catch {
    return null;
  }
}

export async function loadPayslipsForPdf(where: Prisma.PayslipWhereInput, organizationId: string): Promise<PayslipPdfData[]> {
  const [org, payslips] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: organizationId } }),
    db.payslip.findMany({
      where: { ...where, organizationId },
      include: { lines: { orderBy: { sortOrder: "asc" } }, period: true },
      orderBy: { number: "asc" },
    }),
  ]);

  if (payslips.length === 0) return [];

  const employeeIds = [...new Set(payslips.map((p) => p.employeeId))];
  const years = [...new Set(payslips.map((p) => p.period.year))];

  const [employees, leaveBalances, ytdRows] = await Promise.all([
    db.employee.findMany({
      where: { organizationId, id: { in: employeeIds } },
      select: {
        id: true,
        email: true,
        phone: true,
        address: true,
        bankName: true,
        ibanLast4: true,
      },
    }),
    db.leaveBalance.findMany({
      where: { organizationId, employeeId: { in: employeeIds }, year: { in: years } },
      include: { leaveType: { select: { code: true } } },
    }),
    db.payslip.findMany({
      where: {
        organizationId,
        employeeId: { in: employeeIds },
        sequence: 0,
        period: { year: { in: years }, status: { in: ["VALIDATED", "CLOSED", "CALCULATED", "OPEN"] } },
      },
      select: {
        employeeId: true,
        gross: true,
        employeeContributions: true,
        its: true,
        deductions: true,
        employerContributions: true,
        employerTaxes: true,
        netTaxable: true,
        period: { select: { year: true, month: true } },
      },
    }),
  ]);

  const employeeById = new Map(employees.map((e) => [e.id, e]));
  const leaveByKey = new Map(
    leaveBalances
      .filter((b) => b.leaveType.code === "CP")
      .map((b) => [`${b.employeeId}:${b.year}`, b] as const),
  );

  const logo = logoDataUrl(org.logoMimeType, org.logoBytes) ?? (await defaultProductLogoDataUrl());

  return payslips.map((p) => {
    const live = employeeById.get(p.employeeId);
    const snapshot = p.employeeSnapshot as Record<string, string | null>;
    const bounds = periodBounds(p.period.year, p.period.month);
    const leave = leaveByKey.get(`${p.employeeId}:${p.period.year}`);
    const ytd = ytdRows.filter(
      (r) =>
        r.employeeId === p.employeeId &&
        r.period.year === p.period.year &&
        r.period.month <= p.period.month,
    );
    const sum = (pick: (r: (typeof ytd)[number]) => unknown) =>
      ytd.reduce((acc, r) => acc + Number(pick(r)), 0);

    const periodEmployeeCharges =
      Number(p.employeeContributions) + Number(p.its) + Number(p.deductions);
    const periodEmployerCharges = Number(p.employerContributions) + Number(p.employerTaxes);
    const yearEmployeeCharges = sum(
      (r) => Number(r.employeeContributions) + Number(r.its) + Number(r.deductions),
    );
    const yearEmployerCharges = sum((r) => Number(r.employerContributions) + Number(r.employerTaxes));

    const paymentLabel =
      live?.bankName || snapshot.bankName || snapshot.ibanLast4 || live?.ibanLast4
        ? "par Virement"
        : "par Espèces";

    const monthHours = "173.33";
    const monthsCount = ytd.length || 1;

    return toPdfData(p, {
      name: org.name,
      legalName: org.legalName,
      sigle: org.sigle,
      cnpsNumber: org.cnpsNumber,
      taxId: org.taxId,
      rccm: org.rccm,
      address: org.address,
      city: org.city,
      email: org.email,
      phone: org.phone,
      logoDataUrl: logo,
    }, {
      ...snapshot,
      email: snapshot.email ?? live?.email ?? null,
      phone: snapshot.phone ?? live?.phone ?? null,
      address: snapshot.address ?? live?.address ?? null,
      monthlyHours: snapshot.monthlyHours ?? "173,33",
    }, bounds, paymentLabel, {
      periodGross: p.gross.toString(),
      periodEmployeeCharges: String(periodEmployeeCharges),
      periodEmployerCharges: String(periodEmployerCharges),
      periodNetTaxable: p.netTaxable.toString(),
      periodBenefitsInKind: "0",
      periodHours: monthHours,
      periodOvertimeHours: "0",
      yearGross: String(sum((r) => r.gross)),
      yearEmployeeCharges: String(yearEmployeeCharges),
      yearEmployerCharges: String(yearEmployerCharges),
      yearNetTaxable: String(sum((r) => r.netTaxable)),
      yearBenefitsInKind: "0",
      yearHours: String(Number(monthHours) * monthsCount),
      yearOvertimeHours: "0",
    }, leave
      ? {
          taken: leave.taken.toString(),
          accrued: leave.accrued.toString(),
          remaining: String(Math.max(0, Number(leave.accrued) - Number(leave.taken))),
        }
      : null);
  });
}

function toPdfData(
  p: PayslipWithLines,
  company: PayslipPdfData["company"],
  employee: Record<string, string | null>,
  bounds: { start: string; end: string },
  paymentLabel: string,
  cumuls: PayslipPdfData["cumuls"],
  leave: PayslipPdfData["leave"],
): PayslipPdfData {
  return {
    company,
    period: { year: p.period.year, month: p.period.month, start: bounds.start, end: bounds.end },
    provisional: p.period.status !== "VALIDATED" && p.period.status !== "CLOSED",
    number: p.number,
    paymentLabel,
    employee,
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
    cumuls,
    leave,
  };
}
