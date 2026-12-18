/**
 * One-shot / ops: remap every company plan de paie to ASCII numeric codes (1000, 1020, …).
 *
 *   npx tsx --conditions=react-server scripts/ensure-ascii-codes.ts
 */
import "./load-env";
import { ensureAsciiPayrollItemCodesForAllOrganizations } from "@/lib/payroll/ascii-item-codes";
import { db } from "@/lib/db";

async function main() {
  const result = await ensureAsciiPayrollItemCodesForAllOrganizations();
  const items = await db.payrollItem.findMany({
    select: { organizationId: true, code: true },
    orderBy: [{ organizationId: "asc" }, { code: "asc" }],
  });
  const letter = items.filter((i) => !/^\d{1,10}$/.test(i.code));
  const liveOrgs = await db.organization.findMany({ select: { id: true, name: true } });
  const liveIds = new Set(liveOrgs.map((o) => o.id));
  const liveItems = items.filter((i) => liveIds.has(i.organizationId));
  console.log(
    JSON.stringify(
      {
        remappedOrganizations: result.organizationCount,
        liveOrganizations: liveOrgs,
        itemCount: liveItems.length,
        letterCodesRemaining: letter.filter((i) => liveIds.has(i.organizationId)),
        codesByOrganization: Object.fromEntries(
          liveOrgs.map((org) => [
            org.name,
            liveItems.filter((i) => i.organizationId === org.id).map((i) => i.code),
          ]),
        ),
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect().catch(() => undefined);
  });
