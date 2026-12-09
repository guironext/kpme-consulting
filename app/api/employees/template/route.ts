import { fileResponse, handleRoute } from "@/lib/api";
import { requirePermission } from "@/lib/auth/session";
import { IMPORT_COLUMNS } from "@/lib/employees/import";

export async function GET() {
  return handleRoute(async () => {
    await requirePermission("employee:import");
    const header = IMPORT_COLUMNS.map((c) => c.label).join(";");
    const example = IMPORT_COLUMNS.map((c) => c.example).join(";");
    const csv = `\uFEFF${header}\r\n${example}\r\n`;
    return fileResponse(new TextEncoder().encode(csv), "text/csv; charset=utf-8", "modele-import-salaries.csv");
  });
}
