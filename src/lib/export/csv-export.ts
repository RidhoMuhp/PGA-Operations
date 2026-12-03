import type { ExportSheetDefinition } from "@/lib/export/export-config";
import { escapeCsvCell } from "@/lib/export/export-utils";

const UTF8_BOM = "\uFEFF";

/**
 * Generates an RFC 4180 compliant UTF-8 CSV buffer with BOM so Microsoft Excel
 * and Google Sheets preserve Indonesian characters, commas, quotes, and line breaks.
 */
export function buildCsvBuffer(sheet: ExportSheetDefinition): Buffer {
  const lines: string[] = [];

  lines.push(sheet.columns.map((column) => escapeCsvCell(column.header)).join(","));

  for (const row of sheet.rows) {
    const cells = sheet.columns.map((column) => escapeCsvCell(row[column.key]));
    lines.push(cells.join(","));
  }

  const content = `${UTF8_BOM}${lines.join("\r\n")}\r\n`;
  return Buffer.from(content, "utf8");
}
