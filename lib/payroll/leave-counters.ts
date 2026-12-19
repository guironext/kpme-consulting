import "server-only";
import { db } from "@/lib/db";
import { toIsoDate } from "@/lib/format";
import { buildLeaveCounter, type LeaveCounter } from "@/lib/payroll/leave-accrual";

type EmployeeLeaveSource = {
  id: string;
  hireDate: Date;
  seniorityDate: Date | null;
  exitDate: Date | null;
  birthDate: Date | null;
  childrenCount: number;
  dependents: Array<{ relation: string }>;
};

/**
 * Congé counters for every employee of a company, computed at bulletin date.
 * Existing and future payslips use the same calculation; nothing is written back.
 */
export async function loadLeaveCounterBook(organizationId: string, employeeIds: string[]) {
  const ids = [...new Set(employeeIds)];
  if (ids.length === 0) {
    return {
      forPayslip: (_employeeId: string, _periodEnd: string, _fallbackHireDate?: string | null): LeaveCounter =>
        emptyCounter(),
    };
  }

  const [employees, leaveTypes, balances, requests] = await Promise.all([
    db.employee.findMany({
      where: { organizationId, id: { in: ids } },
      select: {
        id: true,
        hireDate: true,
        seniorityDate: true,
        exitDate: true,
        birthDate: true,
        childrenCount: true,
        dependents: { select: { relation: true } },
      },
    }),
    db.leaveType.findMany({
      where: { organizationId, code: "CP" },
      select: { id: true, accrualPerMonth: true },
    }),
    db.leaveBalance.findMany({
      where: { organizationId, employeeId: { in: ids }, leaveType: { code: "CP" } },
      select: { employeeId: true, year: true, accrued: true, taken: true },
    }),
    db.leaveRequest.findMany({
      where: { organizationId, employeeId: { in: ids }, leaveType: { code: "CP" } },
      select: { employeeId: true, startDate: true, endDate: true, days: true, status: true },
    }),
  ]);

  const accrual = Number(leaveTypes[0]?.accrualPerMonth ?? 2.2);
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  const balancesByEmployee = groupBy(balances, (row) => row.employeeId);
  const requestsByEmployee = groupBy(requests, (row) => row.employeeId);

  return {
    forPayslip(employeeId: string, periodEnd: string, fallbackHireDate?: string | null): LeaveCounter {
      const employee = employeeById.get(employeeId);
      const hireDate = employee ? toIsoDate(employee.hireDate) : fallbackHireDate?.slice(0, 10) ?? "";
      if (!hireDate) return emptyCounter();

      const year = Number(periodEnd.slice(0, 4));
      const stored = (balancesByEmployee.get(employeeId) ?? []).filter((row) => row.year <= year);
      const storedAccrued = stored.reduce((max, row) => Math.max(max, Number(row.accrued)), 0);
      const storedTaken = stored.reduce((max, row) => Math.max(max, Number(row.taken)), 0);

      return buildLeaveCounter({
        hireDate,
        seniorityDate: employee?.seniorityDate ? toIsoDate(employee.seniorityDate) : null,
        exitDate: employee?.exitDate ? toIsoDate(employee.exitDate) : null,
        birthDate: employee?.birthDate ? toIsoDate(employee.birthDate) : null,
        childrenCount: childrenInCare(employee),
        accrualPerMonth: accrual > 0 ? accrual : 2.2,
        periodEnd,
        storedAccrued,
        storedTaken,
        requests: (requestsByEmployee.get(employeeId) ?? []).map((request) => ({
          startDate: toIsoDate(request.startDate),
          endDate: toIsoDate(request.endDate),
          days: Number(request.days),
          status: request.status,
        })),
      });
    },
  };
}

function childrenInCare(employee: EmployeeLeaveSource | undefined): number {
  if (!employee) return 0;
  const dependents = employee.dependents.filter((dependent) => dependent.relation === "CHILD").length;
  return Math.max(employee.childrenCount, dependents);
}

function emptyCounter(): LeaveCounter {
  return { taken: "0.00", accrued: "0.00", remaining: "0.00", periods: [] };
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const list = map.get(id);
    if (list) list.push(row);
    else map.set(id, [row]);
  }
  return map;
}
