import ExcelJS from "exceljs";
import {
  EXPORT_COMPANY_NAME,
  type ExportColumnDefinition,
  type ExportWorkbookPayload,
} from "@/lib/export/export-config";
import {
  formatIdDateTime,
  sanitizeSpreadsheetText,
  sanitizeWorksheetName,
} from "@/lib/export/export-utils";

const HEADER_ROW_INDEX = 6;
const MAX_COL_WIDTH = 48;
const MIN_COL_WIDTH = 12;

function getNumberFormat(type: ExportColumnDefinition["type"]): string | undefined {
  switch (type) {
    case "integer":
      return "#,##0";
    case "decimal":
      return "#,##0.00";
    case "number":
      return "#,##0.##";
    default:
      return undefined;
  }
}

function isNumericColumn(type: ExportColumnDefinition["type"]): boolean {
  return type === "integer" || type === "decimal" || type === "number";
}

function computeAutoColumnWidth(
  column: ExportColumnDefinition,
  rows: Record<string, unknown>[],
): number {
  if (column.width) {
    return Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, column.width));
  }

  let maxLen = column.header.length;
  const sampleCount = Math.min(rows.length, 400);
  for (let i = 0; i < sampleCount; i++) {
    const raw = rows[i][column.key];
    if (raw === null || raw === undefined) continue;
    const str = String(raw);
    const longestLine = str
      .split(/\r?\n/)
      .reduce((best, line) => Math.max(best, line.length), 0);
    if (longestLine > maxLen) {
      maxLen = longestLine;
    }
  }

  return Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, maxLen + 4));
}

/**
 * Builds a professionally formatted multi-worksheet Excel (.xlsx) workbook using ExcelJS.
 * Includes company header, report title, module, reporting period, export timestamp,
 * styled headers, frozen header panes, number/date formatting, and auto-fitted column widths.
 */
export async function buildExcelBuffer(
  payload: ExportWorkbookPayload,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = EXPORT_COMPANY_NAME;
  workbook.created = payload.exportedAt;
  workbook.modified = payload.exportedAt;
  workbook.properties.date1904 = false;

  const usedSheetNames = new Set<string>();
  const exportedAtText = formatIdDateTime(payload.exportedAt);

  for (const sheetDef of payload.sheets) {
    const safeName = sanitizeWorksheetName(sheetDef.name, usedSheetNames);
    const worksheet = workbook.addWorksheet(safeName, {
      views: [{ state: "frozen", ySplit: HEADER_ROW_INDEX }],
    });

    const colCount = Math.max(1, sheetDef.columns.length);

    // Row 1: Company Name
    worksheet.mergeCells(1, 1, 1, colCount);
    const companyCell = worksheet.getCell(1, 1);
    companyCell.value = EXPORT_COMPANY_NAME.toUpperCase();
    companyCell.font = {
      name: "Calibri",
      size: 14,
      bold: true,
      color: { argb: "FF0F1F38" },
    };
    worksheet.getRow(1).height = 24;

    // Row 2: Report Title & Module Name
    worksheet.mergeCells(2, 1, 2, colCount);
    const titleCell = worksheet.getCell(2, 1);
    titleCell.value = `${payload.title} — ${payload.moduleName}`;
    titleCell.font = {
      name: "Calibri",
      size: 11,
      bold: true,
      color: { argb: "FF1E293B" },
    };
    worksheet.getRow(2).height = 20;

    // Row 3: Reporting Period & Active Filters
    worksheet.mergeCells(3, 1, 3, colCount);
    const periodCell = worksheet.getCell(3, 1);
    periodCell.value = `Periode: ${payload.periodLabel}  |  Filter: ${payload.filterSummary}`;
    periodCell.font = {
      name: "Calibri",
      size: 9.5,
      color: { argb: "FF475569" },
    };
    worksheet.getRow(3).height = 17;

    // Row 4: Export Timestamp & User Level
    worksheet.mergeCells(4, 1, 4, colCount);
    const metaCell = worksheet.getCell(4, 1);
    metaCell.value = `Diekspor pada: ${exportedAtText}  |  Oleh: ${payload.exportedByLabel}  |  Total baris: ${sheetDef.rows.length}`;
    metaCell.font = {
      name: "Calibri",
      size: 9.5,
      italic: true,
      color: { argb: "FF64748B" },
    };
    worksheet.getRow(4).height = 17;

    // Row 5: Spacer
    worksheet.getRow(5).height = 8;

    // Row 6: Table Header Row
    const headerRow = worksheet.getRow(HEADER_ROW_INDEX);
    headerRow.height = 24;
    sheetDef.columns.forEach((col, index) => {
      const cell = headerRow.getCell(index + 1);
      cell.value = col.header;
      cell.font = {
        name: "Calibri",
        size: 10,
        bold: true,
        color: { argb: "FFFFFFFF" },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0F1F38" },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: isNumericColumn(col.type) ? "right" : "left",
        wrapText: true,
      };
      cell.border = {
        top: { style: "thin", color: { argb: "FF0F1F38" } },
        bottom: { style: "medium", color: { argb: "FF0F1F38" } },
        left: { style: "thin", color: { argb: "FF334155" } },
        right: { style: "thin", color: { argb: "FF334155" } },
      };
    });

    // Enable Excel AutoFilter on table headers
    if (sheetDef.columns.length > 0) {
      worksheet.autoFilter = {
        from: { row: HEADER_ROW_INDEX, column: 1 },
        to: { row: HEADER_ROW_INDEX, column: sheetDef.columns.length },
      };
    }

    // Data Rows
    if (sheetDef.rows.length === 0) {
      const emptyRowIdx = HEADER_ROW_INDEX + 1;
      worksheet.mergeCells(emptyRowIdx, 1, emptyRowIdx, colCount);
      const emptyCell = worksheet.getCell(emptyRowIdx, 1);
      emptyCell.value = "Tidak ada data sesuai filter yang dipilih.";
      emptyCell.font = {
        name: "Calibri",
        size: 10,
        italic: true,
        color: { argb: "FF64748B" },
      };
      emptyCell.alignment = { horizontal: "center", vertical: "middle" };
      worksheet.getRow(emptyRowIdx).height = 24;
    } else {
      sheetDef.rows.forEach((rowData, rowIdx) => {
        const excelRow = worksheet.getRow(HEADER_ROW_INDEX + 1 + rowIdx);
        const isStriped = rowIdx % 2 === 1;

        sheetDef.columns.forEach((col, colIdx) => {
          const cell = excelRow.getCell(colIdx + 1);
          const rawVal = rowData[col.key];

          if (rawVal === null || rawVal === undefined) {
            cell.value = "";
          } else if (typeof rawVal === "boolean") {
            cell.value = rawVal ? "Ya" : "Tidak";
          } else if (typeof rawVal === "number") {
            cell.value = Number.isFinite(rawVal) ? rawVal : "";
          } else {
            cell.value = sanitizeSpreadsheetText(rawVal);
          }

          cell.font = {
            name: "Calibri",
            size: 10,
            color: { argb: "FF0F172A" },
          };

          const numFmt = getNumberFormat(col.type);
          if (numFmt && typeof rawVal === "number") {
            cell.numFmt = numFmt;
          }

          cell.alignment = {
            vertical: "top",
            horizontal: isNumericColumn(col.type) ? "right" : "left",
            wrapText: true,
          };

          if (isStriped) {
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: "FFF8FAFC" },
            };
          }

          cell.border = {
            top: { style: "thin", color: { argb: "FFE2E8F0" } },
            bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
            left: { style: "thin", color: { argb: "FFE2E8F0" } },
            right: { style: "thin", color: { argb: "FFE2E8F0" } },
          };
        });
      });
    }

    // Set automatic column widths
    sheetDef.columns.forEach((col, index) => {
      worksheet.getColumn(index + 1).width = computeAutoColumnWidth(
        col,
        sheetDef.rows,
      );
    });
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
