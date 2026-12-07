import ExcelJS from "exceljs";
import {
  EXPORT_COMPANY_NAME,
  type ExportCellValue,
  type ExportColumnDefinition,
  type ExportSheetDefinition,
  type ExportWorkbookPayload,
} from "@/lib/export/export-config";
import { renderDetailLaporanSheet } from "@/lib/export/excel-detail-sheet";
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

function isStatusColumn(col: ExportColumnDefinition): boolean {
  return (
    col.key === "status" ||
    col.header.toLocaleLowerCase() === "status"
  );
}

function resolveStatusStyle(value: string): {
  fill: string;
  text: string;
} | null {
  const normalized = value.trim().toLocaleLowerCase();
  if (
    normalized === "disetujui" ||
    normalized === "diterima" ||
    normalized === "hadir" ||
    normalized === "tepat waktu"
  ) {
    return { fill: "FFECFDF5", text: "FF065F46" };
  }
  if (
    normalized === "perlu revisi" ||
    normalized === "tidak hadir" ||
    normalized.startsWith("terlambat")
  ) {
    return { fill: "FFFEF2F2", text: "FF991B1B" };
  }
  if (
    normalized === "disubmit" ||
    normalized === "dalam tinjauan" ||
    normalized === "belum pulang"
  ) {
    return { fill: "FFFFFBEB", text: "FF92400E" };
  }
  if (normalized === "draft") {
    return { fill: "FFF1F5F9", text: "FF475569" };
  }
  return null;
}

function computeAutoColumnWidth(
  column: ExportColumnDefinition,
  rows: Record<string, ExportCellValue>[],
  totalsRow?: Record<string, ExportCellValue>,
): number {
  let maxLen = column.header.length;

  const inspectValue = (raw: ExportCellValue) => {
    if (raw === null || raw === undefined) return;
    const str =
      typeof raw === "number"
        ? raw.toLocaleString("id-ID", { maximumFractionDigits: 2 })
        : String(raw);
    const longestLine = str
      .split(/\r?\n/)
      .reduce((best, line) => Math.max(best, line.length), 0);
    if (longestLine > maxLen) {
      maxLen = longestLine;
    }
  };

  const sampleCount = Math.min(rows.length, 400);
  for (let i = 0; i < sampleCount; i++) {
    inspectValue(rows[i][column.key]);
  }
  if (totalsRow) {
    inspectValue(totalsRow[column.key]);
  }

  const computed = maxLen + 5;
  if (column.width) {
    // Respect configured width as a baseline while expanding slightly for long numeric values
    const preferred = isNumericColumn(column.type)
      ? Math.max(column.width, computed)
      : column.width;
    return Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, preferred));
  }

  return Math.min(MAX_COL_WIDTH, Math.max(MIN_COL_WIDTH, computed));
}

function estimateRowHeight(
  columns: ExportColumnDefinition[],
  colWidths: number[],
  rowData: Record<string, ExportCellValue>,
  minHeight = 21,
): number {
  let maxLines = 1;
  for (let i = 0; i < columns.length; i++) {
    const raw = rowData[columns[i].key];
    if (raw === null || raw === undefined || typeof raw === "number") continue;
    const str = String(raw);
    if (!str) continue;
    const effectiveWidth = Math.max(8, (colWidths[i] ?? MIN_COL_WIDTH) - 3);
    const lines = str.split(/\r?\n/).reduce((sum, segment) => {
      return sum + Math.max(1, Math.ceil(segment.length / effectiveWidth));
    }, 0);
    if (lines > maxLines) maxLines = lines;
  }
  return Math.max(minHeight, Math.min(115, maxLines * 14.5 + 7));
}

function renderTabularSheet(
  workbook: ExcelJS.Workbook,
  payload: ExportWorkbookPayload,
  sheetDef: ExportSheetDefinition,
  exportedAtText: string,
  usedSheetNames: Set<string>,
) {
  const safeName = sanitizeWorksheetName(sheetDef.name, usedSheetNames);
  const worksheet = workbook.addWorksheet(safeName, {
    views: [{ state: "frozen", ySplit: HEADER_ROW_INDEX, showGridLines: true }],
  });

  const colCount = Math.max(1, sheetDef.columns.length);

  // Precompute column widths so row-height wrapping estimation is exact
  const colWidths = sheetDef.columns.map((col) =>
    computeAutoColumnWidth(col, sheetDef.rows, sheetDef.totalsRow),
  );
  colWidths.forEach((width, index) => {
    worksheet.getColumn(index + 1).width = width;
  });

  // Row 1: Company Name (Corporate Navy Banner)
  worksheet.mergeCells(1, 1, 1, colCount);
  const companyCell = worksheet.getCell(1, 1);
  companyCell.value = EXPORT_COMPANY_NAME.toUpperCase();
  companyCell.font = {
    name: "Calibri",
    size: 13.5,
    bold: true,
    color: { argb: "FFFFFFFF" },
  };
  companyCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F1F38" },
  };
  companyCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  worksheet.getRow(1).height = 28;

  // Row 2: Report Title & Module Name
  worksheet.mergeCells(2, 1, 2, colCount);
  const titleCell = worksheet.getCell(2, 1);
  titleCell.value = `${payload.title} — ${payload.moduleName}`;
  titleCell.font = {
    name: "Calibri",
    size: 11,
    bold: true,
    color: { argb: "FF0F1F38" },
  };
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFEEF2F7" },
  };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  worksheet.getRow(2).height = 22;

  // Row 3: Reporting Period & Active Filters
  worksheet.mergeCells(3, 1, 3, colCount);
  const periodCell = worksheet.getCell(3, 1);
  periodCell.value = `Periode: ${payload.periodLabel}  |  Filter: ${payload.filterSummary}`;
  periodCell.font = {
    name: "Calibri",
    size: 9.5,
    color: { argb: "FF334155" },
  };
  periodCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF8FAFC" },
  };
  periodCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  worksheet.getRow(3).height = 18;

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
  metaCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF8FAFC" },
  };
  metaCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  for (let c = 1; c <= colCount; c++) {
    worksheet.getCell(4, c).border = {
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
    };
  }
  worksheet.getRow(4).height = 18;

  // Row 5: Spacer
  worksheet.getRow(5).height = 8;

  // Row 6: Table Header Row
  const headerRow = worksheet.getRow(HEADER_ROW_INDEX);
  let maxHeaderLines = 1;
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
      horizontal: isNumericColumn(col.type)
        ? "right"
        : isStatusColumn(col)
          ? "center"
          : "left",
      wrapText: true,
    };
    cell.border = {
      top: { style: "thin", color: { argb: "FF0F1F38" } },
      bottom: { style: "medium", color: { argb: "FF0F1F38" } },
      left: { style: "thin", color: { argb: "FF334155" } },
      right: { style: "thin", color: { argb: "FF334155" } },
    };
    const headerLines = Math.max(
      1,
      Math.ceil(col.header.length / Math.max(8, (colWidths[index] ?? 12) - 2)),
    );
    if (headerLines > maxHeaderLines) maxHeaderLines = headerLines;
  });
  headerRow.height = Math.max(26, Math.min(44, maxHeaderLines * 14 + 10));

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
    for (let c = 1; c <= colCount; c++) {
      worksheet.getCell(emptyRowIdx, c).border = {
        top: { style: "thin", color: { argb: "FFCBD5E1" } },
        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };
    }
    worksheet.getRow(emptyRowIdx).height = 24;
  } else {
    sheetDef.rows.forEach((rowData, rowIdx) => {
      const excelRow = worksheet.getRow(HEADER_ROW_INDEX + 1 + rowIdx);
      const isStriped = rowIdx % 2 === 1;
      const computedHeight = estimateRowHeight(
        sheetDef.columns,
        colWidths,
        rowData,
      );
      excelRow.height = computedHeight;
      const isMultiLine = computedHeight > 26;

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

        const statusStyle =
          isStatusColumn(col) && typeof rawVal === "string"
            ? resolveStatusStyle(rawVal)
            : null;

        cell.font = {
          name: "Calibri",
          size: 10,
          bold: Boolean(statusStyle),
          color: { argb: statusStyle?.text ?? "FF0F172A" },
        };

        const numFmt = getNumberFormat(col.type);
        if (numFmt && typeof rawVal === "number") {
          cell.numFmt = numFmt;
        }

        cell.alignment = {
          vertical: isMultiLine ? "top" : "middle",
          horizontal: isNumericColumn(col.type)
            ? "right"
            : statusStyle
              ? "center"
              : "left",
          wrapText: true,
        };

        if (statusStyle) {
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: statusStyle.fill },
          };
        } else if (isStriped) {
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

    // Optional Styled TOTAL Footer Row
    if (sheetDef.totalsRow) {
      const totalRowIdx = HEADER_ROW_INDEX + 1 + sheetDef.rows.length;
      const totalRow = worksheet.getRow(totalRowIdx);
      totalRow.height = 24;

      sheetDef.columns.forEach((col, colIdx) => {
        const cell = totalRow.getCell(colIdx + 1);
        const rawVal = sheetDef.totalsRow?.[col.key];

        if (rawVal === null || rawVal === undefined) {
          cell.value = "";
        } else if (typeof rawVal === "number") {
          cell.value = Number.isFinite(rawVal) ? rawVal : "";
          const numFmt = getNumberFormat(col.type);
          if (numFmt && Number.isFinite(rawVal)) {
            cell.numFmt = numFmt;
          }
        } else {
          cell.value = sanitizeSpreadsheetText(String(rawVal));
        }

        cell.font = {
          name: "Calibri",
          size: 10,
          bold: true,
          color: { argb: "FF0F1F38" },
        };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFE2E8F0" },
        };
        cell.alignment = {
          vertical: "middle",
          horizontal: isNumericColumn(col.type) ? "right" : "left",
          wrapText: true,
        };
        cell.border = {
          top: { style: "thin", color: { argb: "FF475569" } },
          bottom: { style: "double", color: { argb: "FF0F1F38" } },
          left: { style: "thin", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });
    }
  }

  // Print-ready A4 Page Setup
  worksheet.pageSetup = {
    paperSize: 9, // A4
    orientation: colCount > 6 ? "landscape" : "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: `1:${HEADER_ROW_INDEX}`,
    horizontalCentered: true,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.45,
      bottom: 0.45,
      header: 0.2,
      footer: 0.2,
    },
  };
}

/**
 * Builds a professionally formatted multi-worksheet Excel (.xlsx) workbook using ExcelJS.
 * Includes corporate banner, report title, module, reporting period, export timestamp,
 * styled headers, frozen header panes, auto-fitted column widths, auto-calculated row heights,
 * optional totals row, print-ready page setup, and structured "Detail Laporan" worksheet
 * mirroring ReportDetail.tsx.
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

  const hasDetailReports = Boolean(
    payload.detailReports && payload.detailReports.length > 0,
  );

  // When exporting a single report directly from Detail Laporan modal, put Detail Laporan first
  if (hasDetailReports && payload.detailFirst) {
    renderDetailLaporanSheet(workbook, payload, usedSheetNames);
  }

  for (const sheetDef of payload.sheets) {
    renderTabularSheet(
      workbook,
      payload,
      sheetDef,
      exportedAtText,
      usedSheetNames,
    );
  }

  // For module/batch exports, append the formatted Detail Laporan worksheet alongside summary sheets
  if (hasDetailReports && !payload.detailFirst) {
    renderDetailLaporanSheet(workbook, payload, usedSheetNames);
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
