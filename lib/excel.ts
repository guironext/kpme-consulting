import "server-only";
import ExcelJS from "exceljs";

export const FCFA_FORMAT = '#,##0;[Red]-#,##0';

export function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B6B4F" } };
  row.alignment = { vertical: "middle", wrapText: true };
  row.height = 26;
}

export async function toBuffer(workbook: ExcelJS.Workbook): Promise<Uint8Array> {
  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
