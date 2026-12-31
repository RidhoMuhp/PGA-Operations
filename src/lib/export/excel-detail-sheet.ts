import ExcelJS from "exceljs";
import {
  EXPORT_COMPANY_NAME,
  type ExportWorkbookPayload,
} from "@/lib/export/export-config";
import {
  formatIdDate,
  formatIdDateTime,
  formatReportStatusLabel,
  sanitizeSpreadsheetText,
  sanitizeWorksheetName,
} from "@/lib/export/export-utils";
import type { OperationsReport } from "@/types/operations";
import { tapiocaStaffTaskOptions } from "@/types/tapiocaProduction";

const MAX_DETAIL_REPORTS_IN_SHEET = 50;

const COLORS = {
  navy: "FF0F1F38",
  navySub: "FF1E3A5F",
  slate900: "FF0F172A",
  slate700: "FF334155",
  slate600: "FF475569",
  slate500: "FF64748B",
  borderLight: "FFE2E8F0",
  borderMed: "FFCBD5E1",
  borderDark: "FF94A3B8",
  surfaceSubtle: "FFF8FAFC",
  surfaceMuted: "FFF1F5F9",
  surfaceTint: "FFEEF2F7",
  totalFill: "FFE2E8F0",
  emeraldFill: "FFECFDF5",
  emeraldText: "FF065F46",
  emeraldBorder: "FFA7F3D0",
  amberFill: "FFFFFBEB",
  amberText: "FF92400E",
  amberBorder: "FFFDE68A",
  roseFill: "FFFEF2F2",
  roseText: "FF991B1B",
  roseBorder: "FFFECACA",
  blueFill: "FFEFF6FF",
  blueText: "FF1E40AF",
  blueBorder: "FFBFDBFE",
  white: "FFFFFFFF",
} as const;

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: COLORS.borderMed } },
  bottom: { style: "thin", color: { argb: COLORS.borderMed } },
  left: { style: "thin", color: { argb: COLORS.borderMed } },
  right: { style: "thin", color: { argb: COLORS.borderMed } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: COLORS.slate600 } },
  bottom: { style: "double", color: { argb: COLORS.navy } },
  left: { style: "thin", color: { argb: COLORS.borderMed } },
  right: { style: "thin", color: { argb: COLORS.borderMed } },
};

const tapiocaTaskLabelMap = new Map<string, string>(
  tapiocaStaffTaskOptions.map((option) => [option.value, option.label]),
);

function safeText(value: string | null | undefined): string {
  if (!value) return "—";
  const trimmed = value.trim();
  return trimmed ? sanitizeSpreadsheetText(trimmed) : "—";
}

function estimateWrappedHeight(
  texts: Array<{ text: string; widthChars: number }>,
  baseHeight = 20,
  lineHeight = 14.5,
  maxHeight = 110,
): number {
  let maxLines = 1;
  for (const item of texts) {
    if (!item.text) continue;
    const effectiveWidth = Math.max(8, item.widthChars - 2);
    const lines = item.text.split(/\r?\n/).reduce((sum, segment) => {
      return sum + Math.max(1, Math.ceil(segment.length / effectiveWidth));
    }, 0);
    if (lines > maxLines) maxLines = lines;
  }
  return Math.max(baseHeight, Math.min(maxHeight, maxLines * lineHeight + 7));
}

function resolveStatusColors(status: OperationsReport["status"]): {
  fill: string;
  text: string;
} {
  switch (status) {
    case "approved":
    case "collected":
      return { fill: COLORS.emeraldFill, text: COLORS.emeraldText };
    case "revision_requested":
      return { fill: COLORS.roseFill, text: COLORS.roseText };
    case "submitted":
    case "under_review":
      return { fill: COLORS.amberFill, text: COLORS.amberText };
    default:
      return { fill: COLORS.surfaceMuted, text: COLORS.slate600 };
  }
}

function formatProductionLineLabel(report: OperationsReport): string {
  if (report.tapiocaProduction) return "Tepung Tapioka";
  if (!report.productionTypeId) return "—";
  return report.productionTypeId
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function applyRangeBorder(
  worksheet: ExcelJS.Worksheet,
  rowIdx: number,
  startCol: number,
  endCol: number,
  border: Partial<ExcelJS.Borders>,
) {
  for (let col = startCol; col <= endCol; col++) {
    worksheet.getCell(rowIdx, col).border = border;
  }
}

function applyRangeFill(
  worksheet: ExcelJS.Worksheet,
  rowIdx: number,
  startCol: number,
  endCol: number,
  argb: string,
) {
  for (let col = startCol; col <= endCol; col++) {
    worksheet.getCell(rowIdx, col).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb },
    };
  }
}

interface SubTableColumn {
  header: string;
  align?: "left" | "right" | "center";
  numFmt?: string;
  highlightEmerald?: boolean;
  span?: number;
}

interface SubTableRow {
  cells: Array<string | number | null | undefined>;
  isTotal?: boolean;
  isEmeraldRow?: boolean;
}

function computeColSpanWidths(
  colWidths: number[],
  startCol: number,
  span: number,
): number {
  let total = 0;
  for (let i = 0; i < span; i++) {
    total += colWidths[startCol - 1 + i] ?? 14;
  }
  return total;
}

function determineGridLayout(reports: OperationsReport[]): {
  gridCols: number;
  colWidths: number[];
} {
  const hasRawMaterialMatrix = reports.some((r) =>
    Boolean(r.productionMaterialUsage),
  );
  if (hasRawMaterialMatrix) {
    // 15 cols: Keterangan | M1..M13 | Total
    return {
      gridCols: 15,
      colWidths: [24, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 13],
    };
  }

  let maxHandoverCols = 0;
  for (const r of reports) {
    if (r.productionHandover) {
      const cols = 1 + r.productionHandover.quantityColumnCount + 2; // Produk + Sesi..N + Total + Keterangan
      if (cols > maxHandoverCols) maxHandoverCols = cols;
    }
  }
  const hasThreadUsage = reports.some((r) => Boolean(r.machineUsage?.length));
  const hasBagUsage = reports.some((r) => Boolean(r.bagUsage?.length));
  const minNeededCols = Math.max(
    maxHandoverCols,
    hasThreadUsage ? 8 : 0,
    hasBagUsage ? 7 : 0,
  );
  if (minNeededCols > 6) {
    if (maxHandoverCols >= minNeededCols) {
      const widths: number[] = [24];
      for (let i = 1; i < maxHandoverCols - 2; i++) widths.push(19);
      widths.push(14, 24);
      return { gridCols: maxHandoverCols, colWidths: widths };
    }
    if (hasThreadUsage) {
      // 8 cols: Mesin | Warna | Stok Awal | Tambahan | Kurang | Lebih | Sisa | Terpakai
      return {
        gridCols: 8,
        colWidths: [18, 13, 13, 13, 11, 11, 13, 14],
      };
    }
    // 7 cols: Mesin | Stok Awal | Tambahan | Kurang | Lebih | Sisa | Terpakai
    return {
      gridCols: 7,
      colWidths: [18, 14, 14, 12, 12, 14, 14],
    };
  }

  return {
    gridCols: 6,
    colWidths: [26, 22, 16, 16, 16, 22],
  };
}

/**
 * Renders a print-ready "Detail Laporan" worksheet mirroring ReportDetail.tsx
 * for all 10 PGA report types.
 */
export function renderDetailLaporanSheet(
  workbook: ExcelJS.Workbook,
  payload: ExportWorkbookPayload,
  usedSheetNames: Set<string>,
): ExcelJS.Worksheet | null {
  const allReports = payload.detailReports ?? [];
  if (allReports.length === 0) return null;

  const reports = allReports.slice(0, MAX_DETAIL_REPORTS_IN_SHEET);
  const { gridCols, colWidths } = determineGridLayout(reports);

  const sheetName = sanitizeWorksheetName("Detail Laporan", usedSheetNames);
  const worksheet = workbook.addWorksheet(sheetName, {
    views: [{ showGridLines: true }],
  });

  colWidths.forEach((width, index) => {
    worksheet.getColumn(index + 1).width = width;
  });

  const exportedAtText = formatIdDateTime(payload.exportedAt);
  let cursor = 1;

  // Top Company Corporate Banner
  worksheet.mergeCells(cursor, 1, cursor, gridCols);
  const companyCell = worksheet.getCell(cursor, 1);
  companyCell.value = EXPORT_COMPANY_NAME.toUpperCase();
  companyCell.font = {
    name: "Calibri",
    size: 13.5,
    bold: true,
    color: { argb: COLORS.white },
  };
  companyCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  applyRangeFill(worksheet, cursor, 1, gridCols, COLORS.navy);
  worksheet.getRow(cursor).height = 28;
  cursor++;

  worksheet.mergeCells(cursor, 1, cursor, gridCols);
  const subtitleCell = worksheet.getCell(cursor, 1);
  subtitleCell.value =
    reports.length === 1
      ? `DETAIL LAPORAN — ${reports[0].reportName.toUpperCase()}`
      : `DETAIL LAPORAN — ${payload.title.toUpperCase()} (${reports.length} Laporan)`;
  subtitleCell.font = {
    name: "Calibri",
    size: 11,
    bold: true,
    color: { argb: COLORS.navy },
  };
  subtitleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  applyRangeFill(worksheet, cursor, 1, gridCols, COLORS.surfaceTint);
  worksheet.getRow(cursor).height = 22;
  cursor++;

  worksheet.mergeCells(cursor, 1, cursor, gridCols);
  const infoCell = worksheet.getCell(cursor, 1);
  infoCell.value = `Periode: ${payload.periodLabel}  |  Diekspor pada: ${exportedAtText}  |  Oleh: ${payload.exportedByLabel}`;
  infoCell.font = {
    name: "Calibri",
    size: 9.5,
    italic: true,
    color: { argb: COLORS.slate600 },
  };
  infoCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  applyRangeFill(worksheet, cursor, 1, gridCols, COLORS.surfaceSubtle);
  applyRangeBorder(worksheet, cursor, 1, gridCols, {
    bottom: { style: "medium", color: { argb: COLORS.navy } },
  });
  worksheet.getRow(cursor).height = 19;
  cursor++;

  if (allReports.length > MAX_DETAIL_REPORTS_IN_SHEET) {
    worksheet.mergeCells(cursor, 1, cursor, gridCols);
    const truncCell = worksheet.getCell(cursor, 1);
    truncCell.value = `Catatan: Menampilkan ${MAX_DETAIL_REPORTS_IN_SHEET} laporan terbaru dari total ${allReports.length} laporan dalam format Detail Laporan. Gunakan filter tanggal atau ekspor langsung dari Detail Laporan untuk laporan tertentu.`;
    truncCell.font = {
      name: "Calibri",
      size: 9.5,
      italic: true,
      color: { argb: COLORS.amberText },
    };
    truncCell.alignment = {
      vertical: "middle",
      horizontal: "left",
      wrapText: true,
      indent: 1,
    };
    applyRangeFill(worksheet, cursor, 1, gridCols, COLORS.amberFill);
    worksheet.getRow(cursor).height = 24;
    cursor++;
  }

  // Blank spacer
  worksheet.getRow(cursor).height = 10;
  cursor++;

  // Helper: Section Subheading
  const addSectionTitle = (title: string) => {
    worksheet.mergeCells(cursor, 1, cursor, gridCols);
    const cell = worksheet.getCell(cursor, 1);
    cell.value = title;
    cell.font = {
      name: "Calibri",
      size: 10.5,
      bold: true,
      color: { argb: COLORS.navy },
    };
    cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    applyRangeFill(worksheet, cursor, 1, gridCols, COLORS.surfaceTint);
    applyRangeBorder(worksheet, cursor, 1, gridCols, {
      top: { style: "thin", color: { argb: COLORS.borderMed } },
      bottom: { style: "thin", color: { argb: COLORS.navySub } },
      left: { style: "medium", color: { argb: COLORS.navy } },
      right: { style: "thin", color: { argb: COLORS.borderMed } },
    });
    worksheet.getRow(cursor).height = 22;
    cursor++;
  };

  // Helper: 2-pair Key-Value Grid (matches ReportDetail <dl> cards)
  const addKeyValueRows = (
    pairs: Array<{
      label: string;
      value: string | number;
      numFmt?: string;
      highlight?: { fill: string; text: string };
      fullWidth?: boolean;
    }>,
  ) => {
    const leftLabelSpan = gridCols >= 12 ? 2 : 1;
    const midCol = Math.floor(gridCols / 2);
    const leftValStart = 1 + leftLabelSpan;
    const leftValEnd = midCol;
    const rightLabelStart = midCol + 1;
    const rightLabelSpan = gridCols >= 12 ? 2 : 1;
    const rightLabelEnd = rightLabelStart + rightLabelSpan - 1;
    const rightValStart = rightLabelEnd + 1;
    const rightValEnd = gridCols;

    let i = 0;
    while (i < pairs.length) {
      const left = pairs[i];
      if (left.fullWidth || i === pairs.length - 1) {
        if (leftLabelSpan > 1) {
          worksheet.mergeCells(cursor, 1, cursor, leftLabelSpan);
        }
        const lbl = worksheet.getCell(cursor, 1);
        lbl.value = left.label;
        lbl.font = {
          name: "Calibri",
          size: 9.5,
          bold: true,
          color: { argb: COLORS.slate600 },
        };
        lbl.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
        applyRangeFill(worksheet, cursor, 1, leftLabelSpan, COLORS.surfaceSubtle);
        applyRangeBorder(worksheet, cursor, 1, leftLabelSpan, THIN_BORDER);

        if (gridCols > leftValStart) {
          worksheet.mergeCells(cursor, leftValStart, cursor, gridCols);
        }
        const valCell = worksheet.getCell(cursor, leftValStart);
        valCell.value =
          typeof left.value === "number" ? left.value : safeText(left.value);
        if (left.numFmt && typeof left.value === "number") {
          valCell.numFmt = left.numFmt;
        }
        valCell.font = {
          name: "Calibri",
          size: 10,
          bold: Boolean(left.highlight),
          color: { argb: left.highlight?.text ?? COLORS.slate900 },
        };
        valCell.alignment = {
          vertical: "middle",
          horizontal: "left",
          wrapText: true,
        };
        applyRangeFill(
          worksheet,
          cursor,
          leftValStart,
          gridCols,
          left.highlight?.fill ?? COLORS.white,
        );
        applyRangeBorder(worksheet, cursor, leftValStart, gridCols, THIN_BORDER);

        worksheet.getRow(cursor).height = estimateWrappedHeight(
          [
            {
              text: String(left.value ?? ""),
              widthChars: computeColSpanWidths(
                colWidths,
                leftValStart,
                gridCols - leftValStart + 1,
              ),
            },
          ],
          21,
        );
        cursor++;
        i += 1;
        continue;
      }

      const right = pairs[i + 1];
      if (right.fullWidth) {
        // Render left alone full width, then right on next iteration
        if (leftLabelSpan > 1) {
          worksheet.mergeCells(cursor, 1, cursor, leftLabelSpan);
        }
        const lbl = worksheet.getCell(cursor, 1);
        lbl.value = left.label;
        lbl.font = {
          name: "Calibri",
          size: 9.5,
          bold: true,
          color: { argb: COLORS.slate600 },
        };
        lbl.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
        applyRangeFill(worksheet, cursor, 1, leftLabelSpan, COLORS.surfaceSubtle);
        applyRangeBorder(worksheet, cursor, 1, leftLabelSpan, THIN_BORDER);

        if (gridCols > leftValStart) {
          worksheet.mergeCells(cursor, leftValStart, cursor, gridCols);
        }
        const valCell = worksheet.getCell(cursor, leftValStart);
        valCell.value =
          typeof left.value === "number" ? left.value : safeText(left.value);
        if (left.numFmt && typeof left.value === "number") {
          valCell.numFmt = left.numFmt;
        }
        valCell.font = {
          name: "Calibri",
          size: 10,
          bold: Boolean(left.highlight),
          color: { argb: left.highlight?.text ?? COLORS.slate900 },
        };
        valCell.alignment = {
          vertical: "middle",
          horizontal: "left",
          wrapText: true,
        };
        applyRangeFill(
          worksheet,
          cursor,
          leftValStart,
          gridCols,
          left.highlight?.fill ?? COLORS.white,
        );
        applyRangeBorder(worksheet, cursor, leftValStart, gridCols, THIN_BORDER);
        worksheet.getRow(cursor).height = estimateWrappedHeight(
          [
            {
              text: String(left.value ?? ""),
              widthChars: computeColSpanWidths(
                colWidths,
                leftValStart,
                gridCols - leftValStart + 1,
              ),
            },
          ],
          21,
        );
        cursor++;
        i += 1;
        continue;
      }

      // Render side-by-side left & right
      if (leftLabelSpan > 1) {
        worksheet.mergeCells(cursor, 1, cursor, leftLabelSpan);
      }
      const lLbl = worksheet.getCell(cursor, 1);
      lLbl.value = left.label;
      lLbl.font = {
        name: "Calibri",
        size: 9.5,
        bold: true,
        color: { argb: COLORS.slate600 },
      };
      lLbl.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
      applyRangeFill(worksheet, cursor, 1, leftLabelSpan, COLORS.surfaceSubtle);
      applyRangeBorder(worksheet, cursor, 1, leftLabelSpan, THIN_BORDER);

      if (leftValEnd > leftValStart) {
        worksheet.mergeCells(cursor, leftValStart, cursor, leftValEnd);
      }
      const lVal = worksheet.getCell(cursor, leftValStart);
      lVal.value =
        typeof left.value === "number" ? left.value : safeText(left.value);
      if (left.numFmt && typeof left.value === "number") {
        lVal.numFmt = left.numFmt;
      }
      lVal.font = {
        name: "Calibri",
        size: 10,
        bold: Boolean(left.highlight),
        color: { argb: left.highlight?.text ?? COLORS.slate900 },
      };
      lVal.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
      applyRangeFill(
        worksheet,
        cursor,
        leftValStart,
        leftValEnd,
        left.highlight?.fill ?? COLORS.white,
      );
      applyRangeBorder(worksheet, cursor, leftValStart, leftValEnd, THIN_BORDER);

      if (rightLabelEnd > rightLabelStart) {
        worksheet.mergeCells(cursor, rightLabelStart, cursor, rightLabelEnd);
      }
      const rLbl = worksheet.getCell(cursor, rightLabelStart);
      rLbl.value = right.label;
      rLbl.font = {
        name: "Calibri",
        size: 9.5,
        bold: true,
        color: { argb: COLORS.slate600 },
      };
      rLbl.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
      applyRangeFill(
        worksheet,
        cursor,
        rightLabelStart,
        rightLabelEnd,
        COLORS.surfaceSubtle,
      );
      applyRangeBorder(
        worksheet,
        cursor,
        rightLabelStart,
        rightLabelEnd,
        THIN_BORDER,
      );

      if (rightValEnd > rightValStart) {
        worksheet.mergeCells(cursor, rightValStart, cursor, rightValEnd);
      }
      const rVal = worksheet.getCell(cursor, rightValStart);
      rVal.value =
        typeof right.value === "number" ? right.value : safeText(right.value);
      if (right.numFmt && typeof right.value === "number") {
        rVal.numFmt = right.numFmt;
      }
      rVal.font = {
        name: "Calibri",
        size: 10,
        bold: Boolean(right.highlight),
        color: { argb: right.highlight?.text ?? COLORS.slate900 },
      };
      rVal.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
      applyRangeFill(
        worksheet,
        cursor,
        rightValStart,
        rightValEnd,
        right.highlight?.fill ?? COLORS.white,
      );
      applyRangeBorder(worksheet, cursor, rightValStart, rightValEnd, THIN_BORDER);

      worksheet.getRow(cursor).height = estimateWrappedHeight(
        [
          {
            text: String(left.value ?? ""),
            widthChars: computeColSpanWidths(
              colWidths,
              leftValStart,
              leftValEnd - leftValStart + 1,
            ),
          },
          {
            text: String(right.value ?? ""),
            widthChars: computeColSpanWidths(
              colWidths,
              rightValStart,
              rightValEnd - rightValStart + 1,
            ),
          },
        ],
        21,
      );
      cursor++;
      i += 2;
    }
  };

  // Helper: Styled Alert / Callout Row
  const addCalloutRow = (
    title: string,
    body: string,
    tone: "warning" | "danger" | "info",
  ) => {
    const palette =
      tone === "danger"
        ? {
            fill: COLORS.roseFill,
            text: COLORS.roseText,
            border: COLORS.roseBorder,
          }
        : tone === "info"
          ? {
              fill: COLORS.blueFill,
              text: COLORS.blueText,
              border: COLORS.blueBorder,
            }
          : {
              fill: COLORS.amberFill,
              text: COLORS.amberText,
              border: COLORS.amberBorder,
            };

    worksheet.mergeCells(cursor, 1, cursor, gridCols);
    const cell = worksheet.getCell(cursor, 1);
    const cleanBody = sanitizeSpreadsheetText(body.trim());
    cell.value = `${title}: ${cleanBody}`;
    cell.font = {
      name: "Calibri",
      size: 9.5,
      bold: true,
      color: { argb: palette.text },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: "left",
      wrapText: true,
      indent: 1,
    };
    applyRangeFill(worksheet, cursor, 1, gridCols, palette.fill);
    applyRangeBorder(worksheet, cursor, 1, gridCols, {
      top: { style: "thin", color: { argb: palette.border } },
      bottom: { style: "thin", color: { argb: palette.border } },
      left: { style: "medium", color: { argb: palette.text } },
      right: { style: "thin", color: { argb: palette.border } },
    });
    worksheet.getRow(cursor).height = estimateWrappedHeight(
      [
        {
          text: `${title}: ${cleanBody}`,
          widthChars: computeColSpanWidths(colWidths, 1, gridCols),
        },
      ],
      24,
    );
    cursor++;
  };

  // Helper: Styled Sub-table mapped cleanly across gridCols
  const addSubTable = (
    columns: SubTableColumn[],
    rows: SubTableRow[],
    options?: { mergeFirstColGroups?: Array<{ startRowOffset: number; count: number }> },
  ) => {
    // Compute column spans so the sub-table spans full width of gridCols neatly
    const totalExplicitSpan = columns.reduce((sum, c) => sum + (c.span ?? 1), 0);
    const spans = columns.map((c) => c.span ?? 1);
    if (totalExplicitSpan < gridCols) {
      // Distribute extra columns proportionally starting from first text column
      let remaining = gridCols - totalExplicitSpan;
      let idx = 0;
      while (remaining > 0) {
        spans[idx % spans.length] += 1;
        remaining -= 1;
        idx += 1;
      }
    }

    const colStarts: number[] = [];
    let colPos = 1;
    for (const span of spans) {
      colStarts.push(colPos);
      colPos += span;
    }

    // Header Row
    const headerTexts: Array<{ text: string; widthChars: number }> = [];
    columns.forEach((col, i) => {
      const start = colStarts[i];
      const end = start + spans[i] - 1;
      if (end > start) worksheet.mergeCells(cursor, start, cursor, end);
      const cell = worksheet.getCell(cursor, start);
      cell.value = col.header;
      cell.font = {
        name: "Calibri",
        size: 9.5,
        bold: true,
        color: { argb: COLORS.white },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: col.align ?? "left",
        wrapText: true,
      };
      applyRangeFill(worksheet, cursor, start, end, COLORS.navySub);
      applyRangeBorder(worksheet, cursor, start, end, {
        top: { style: "thin", color: { argb: COLORS.navy } },
        bottom: { style: "medium", color: { argb: COLORS.navy } },
        left: { style: "thin", color: { argb: COLORS.slate600 } },
        right: { style: "thin", color: { argb: COLORS.slate600 } },
      });
      headerTexts.push({
        text: col.header,
        widthChars: computeColSpanWidths(colWidths, start, spans[i]),
      });
    });
    worksheet.getRow(cursor).height = estimateWrappedHeight(headerTexts, 24, 14, 72);
    cursor++;

    const dataStartRow = cursor;

    if (rows.length === 0) {
      worksheet.mergeCells(cursor, 1, cursor, gridCols);
      const emptyCell = worksheet.getCell(cursor, 1);
      emptyCell.value = "Tidak ada rincian item.";
      emptyCell.font = {
        name: "Calibri",
        size: 9.5,
        italic: true,
        color: { argb: COLORS.slate500 },
      };
      emptyCell.alignment = { vertical: "middle", horizontal: "center" };
      applyRangeBorder(worksheet, cursor, 1, gridCols, THIN_BORDER);
      worksheet.getRow(cursor).height = 20;
      cursor++;
      return;
    }

    rows.forEach((row, rIdx) => {
      const isStriped = !row.isTotal && !row.isEmeraldRow && rIdx % 2 === 1;
      const rowTexts: Array<{ text: string; widthChars: number }> = [];

      columns.forEach((col, cIdx) => {
        const start = colStarts[cIdx];
        const end = start + spans[cIdx] - 1;
        if (end > start) worksheet.mergeCells(cursor, start, cursor, end);

        const cell = worksheet.getCell(cursor, start);
        const raw = row.cells[cIdx];

        if (raw === null || raw === undefined || raw === "") {
          cell.value = "—";
        } else if (typeof raw === "number") {
          cell.value = Number.isFinite(raw) ? raw : "—";
          if (col.numFmt && Number.isFinite(raw)) {
            cell.numFmt = col.numFmt;
          }
        } else {
          cell.value = sanitizeSpreadsheetText(raw);
        }

        const useEmerald = row.isEmeraldRow || Boolean(col.highlightEmerald);
        const bgColor = row.isEmeraldRow
          ? COLORS.emeraldFill
          : row.isTotal
            ? col.highlightEmerald
              ? COLORS.emeraldFill
              : COLORS.totalFill
            : isStriped
              ? COLORS.surfaceSubtle
              : COLORS.white;

        const textColor = useEmerald
          ? COLORS.emeraldText
          : row.isTotal
            ? COLORS.navy
            : COLORS.slate900;

        cell.font = {
          name: "Calibri",
          size: 9.5,
          bold: Boolean(row.isTotal || row.isEmeraldRow || col.highlightEmerald),
          color: { argb: textColor },
        };
        cell.alignment = {
          vertical: "middle",
          horizontal:
            typeof raw === "number"
              ? "right"
              : (col.align ?? "left"),
          wrapText: true,
        };
        applyRangeFill(worksheet, cursor, start, end, bgColor);
        applyRangeBorder(
          worksheet,
          cursor,
          start,
          end,
          row.isTotal ? TOTAL_BORDER : THIN_BORDER,
        );

        rowTexts.push({
          text: String(cell.value ?? ""),
          widthChars: computeColSpanWidths(colWidths, start, spans[cIdx]),
        });
      });

      worksheet.getRow(cursor).height = estimateWrappedHeight(
        rowTexts,
        row.isTotal ? 23 : 20,
      );
      cursor++;
    });

    // Optional vertical merges on column 1 (for Timbangan Hasil Produksi product grouping)
    if (options?.mergeFirstColGroups) {
      const col1End = spans[0];
      for (const grp of options.mergeFirstColGroups) {
        if (grp.count <= 1) continue;
        const topRow = dataStartRow + grp.startRowOffset;
        const bottomRow = topRow + grp.count - 1;
        // Unmerge horizontal cells inside the group first if span > 1
        if (col1End > 1) {
          for (let r = topRow; r <= bottomRow; r++) {
            worksheet.unMergeCells(r, 1, r, col1End);
          }
        }
        worksheet.mergeCells(topRow, 1, bottomRow, col1End);
        const topCell = worksheet.getCell(topRow, 1);
        topCell.alignment = {
          vertical: "middle",
          horizontal: "left",
          wrapText: true,
        };
        topCell.font = {
          name: "Calibri",
          size: 9.5,
          bold: true,
          color: { argb: COLORS.slate900 },
        };
      }
    }
  };

  const addRollSubTable = (
    sectionTitle: string,
    rollRows: Array<{
      rollType?: string | null;
      variant?: string | null;
      rollCount: number | null;
      kilograms: number | null;
    }>,
    fallbackTotalRolls?: number | null,
    fallbackTotalKg?: number | null,
  ) => {
    const hasLegacySummaryOnly =
      rollRows.length === 0 &&
      ((fallbackTotalRolls !== null && fallbackTotalRolls !== undefined) ||
        (fallbackTotalKg !== null && fallbackTotalKg !== undefined));
    if (rollRows.length === 0 && !hasLegacySummaryOnly) return;

    addSectionTitle(sectionTitle);

    const hasRollType = rollRows.some((row) => Boolean(row.rollType?.trim()));
    const hasVariant = rollRows.some((row) => Boolean(row.variant?.trim()));
    const hasRowWeights = rollRows.some(
      (row) => row.kilograms !== null && row.kilograms !== undefined,
    );
    const hasAnyWeight =
      hasRowWeights ||
      (fallbackTotalKg !== null && fallbackTotalKg !== undefined);

    if (hasLegacySummaryOnly) {
      const cols: SubTableColumn[] = [
        { header: "No", align: "center" },
        { header: "Keterangan", align: "left" },
        { header: "Qty (roll)", align: "right", numFmt: "#,##0" },
        ...(hasAnyWeight
          ? [{ header: "Berat (kg)", align: "right" as const, numFmt: "#,##0.##" }]
          : []),
      ];
      addSubTable(cols, [
        {
          cells: hasAnyWeight
            ? [1, "Total Pemakaian Roll", fallbackTotalRolls ?? null, fallbackTotalKg ?? null]
            : [1, "Total Pemakaian Roll", fallbackTotalRolls ?? null],
          isTotal: true,
        },
      ]);
      return;
    }

    const totalRolls = rollRows.reduce(
      (sum, row) => sum + (row.rollCount ?? 1),
      0,
    );
    const totalKg = hasRowWeights
      ? rollRows.reduce((sum, row) => sum + (row.kilograms ?? 0), 0)
      : (fallbackTotalKg ?? null);

    const cols: SubTableColumn[] = [
      { header: "No", align: "center" },
      ...(hasRollType ? [{ header: "Jenis Roll", align: "left" as const }] : []),
      ...(hasVariant ? [{ header: "Varian", align: "left" as const }] : []),
      { header: "Qty (roll)", align: "right", numFmt: "#,##0" },
      ...(hasAnyWeight
        ? [
            {
              header: "Berat (kg)",
              align: "right" as const,
              numFmt: "#,##0.##",
              highlightEmerald: true,
            },
          ]
        : []),
    ];

    const bodyRows: SubTableRow[] = rollRows.map((row, idx) => ({
      cells: [
        idx + 1,
        ...(hasRollType ? [row.rollType?.trim() || "—"] : []),
        ...(hasVariant ? [row.variant?.trim() || "—"] : []),
        row.rollCount ?? 1,
        ...(hasAnyWeight ? [row.kilograms] : []),
      ],
    }));

    const totalCells: Array<string | number | null> = [
      "TOTAL KESELURUHAN",
      ...(hasRollType ? [""] : []),
      ...(hasVariant ? [""] : []),
      totalRolls,
      ...(hasAnyWeight ? [totalKg] : []),
    ];

    addSubTable(cols, [...bodyRows, { cells: totalCells, isTotal: true }]);

    if (hasRollType || hasVariant) {
      const grouped = Array.from(
        rollRows
          .reduce(
            (map, row) => {
              const rollType = row.rollType?.trim() || "";
              const variant = row.variant?.trim() || "";
              const key = `${rollType}||${variant}`;
              const existing = map.get(key) ?? {
                rollType,
                variant,
                rollCount: 0,
                kilograms: 0,
                hasWeight: false,
              };
              existing.rollCount += row.rollCount ?? 1;
              if (row.kilograms !== null && row.kilograms !== undefined) {
                existing.kilograms += row.kilograms;
                existing.hasWeight = true;
              }
              map.set(key, existing);
              return map;
            },
            new Map<
              string,
              {
                rollType: string;
                variant: string;
                rollCount: number;
                kilograms: number;
                hasWeight: boolean;
              }
            >(),
          )
          .values(),
      );

      const combinedByVariant =
        hasRollType && hasVariant && grouped.length > 1
          ? (() => {
              const byVar = new Map<
                string,
                {
                  variant: string;
                  rollTypes: Set<string>;
                  rollCount: number;
                  kilograms: number;
                  hasWeight: boolean;
                }
              >();
              for (const g of grouped) {
                const v = g.variant || "Tanpa varian";
                const existing = byVar.get(v) ?? {
                  variant: v,
                  rollTypes: new Set<string>(),
                  rollCount: 0,
                  kilograms: 0,
                  hasWeight: false,
                };
                if (g.rollType) existing.rollTypes.add(g.rollType);
                existing.rollCount += g.rollCount;
                if (g.hasWeight) {
                  existing.kilograms += g.kilograms;
                  existing.hasWeight = true;
                }
                byVar.set(v, existing);
              }
              const list = Array.from(byVar.values());
              return list.some((i) => i.rollTypes.size > 1) ? list : [];
            })()
          : [];

      addSectionTitle("Ringkasan Total Roll per Varian");
      const summaryCols: SubTableColumn[] = [
        ...(hasRollType
          ? [{ header: "Jenis Roll", align: "left" as const }]
          : []),
        ...(hasVariant ? [{ header: "Varian", align: "left" as const }] : []),
        { header: "Total Roll", align: "right", numFmt: "#,##0" },
        ...(hasAnyWeight
          ? [
              {
                header: "Total Berat (kg)",
                align: "right" as const,
                numFmt: "#,##0.##",
                highlightEmerald: true,
              },
            ]
          : []),
      ];

      const summaryRows: SubTableRow[] = [
        ...grouped.map((g) => ({
          cells: [
            ...(hasRollType ? [g.rollType || "—"] : []),
            ...(hasVariant ? [g.variant || "—"] : []),
            g.rollCount,
            ...(hasAnyWeight ? [g.hasWeight ? g.kilograms : null] : []),
          ],
        })),
        ...combinedByVariant.map((item) => ({
          cells: [
            "Gabungan",
            item.variant,
            item.rollCount,
            ...(hasAnyWeight ? [item.hasWeight ? item.kilograms : null] : []),
          ],
        })),
        {
          cells: [
            "TOTAL KESELURUHAN",
            ...(hasRollType && hasVariant ? [""] : []),
            totalRolls,
            ...(hasAnyWeight ? [totalKg] : []),
          ],
          isTotal: true,
        },
      ];

      addSubTable(summaryCols, summaryRows);
    }
  };

  const addStockUsageVariantSummarySubTable = (
    machines: Array<{
      variant?: string | null;
      openingStock: number;
      added: number;
      shortage?: number | null;
      surplus?: number | null;
      remaining: number;
      used: number;
    }>,
    remainingHeader: string,
  ) => {
    if (!machines.some((m) => Boolean(m.variant?.trim()))) return;
    const grouped = Array.from(
      machines
        .reduce(
          (map, m) => {
            const variant = m.variant?.trim() || "Tanpa varian";
            const existing = map.get(variant) ?? {
              variant,
              count: 0,
              opening: 0,
              added: 0,
              shortage: 0,
              surplus: 0,
              remaining: 0,
              used: 0,
            };
            existing.count += 1;
            existing.opening += m.openingStock;
            existing.added += m.added;
            existing.shortage += m.shortage ?? 0;
            existing.surplus += m.surplus ?? 0;
            existing.remaining += m.remaining;
            existing.used += m.used;
            map.set(variant, existing);
            return map;
          },
          new Map<
            string,
            {
              variant: string;
              count: number;
              opening: number;
              added: number;
              shortage: number;
              surplus: number;
              remaining: number;
              used: number;
            }
          >(),
        )
        .values(),
    );

    const grand = grouped.reduce(
      (acc, r) => ({
        count: acc.count + r.count,
        opening: acc.opening + r.opening,
        added: acc.added + r.added,
        shortage: acc.shortage + r.shortage,
        surplus: acc.surplus + r.surplus,
        remaining: acc.remaining + r.remaining,
        used: acc.used + r.used,
      }),
      {
        count: 0,
        opening: 0,
        added: 0,
        shortage: 0,
        surplus: 0,
        remaining: 0,
        used: 0,
      },
    );

    addSectionTitle("Ringkasan Total per Varian");
    addSubTable(
      [
        { header: "Varian", align: "left" },
        { header: "Mesin", align: "right", numFmt: "#,##0" },
        { header: "Stok awal", align: "right", numFmt: "#,##0" },
        { header: "Tambahan", align: "right", numFmt: "#,##0" },
        { header: "Kurang", align: "right", numFmt: "#,##0" },
        { header: "Lebih", align: "right", numFmt: "#,##0" },
        { header: remainingHeader, align: "right", numFmt: "#,##0" },
        {
          header: "Terpakai",
          align: "right",
          numFmt: "#,##0",
          highlightEmerald: true,
        },
      ],
      [
        ...grouped.map((r) => ({
          cells: [
            r.variant,
            r.count,
            r.opening,
            r.added,
            r.shortage,
            r.surplus,
            r.remaining,
            r.used,
          ],
        })),
        {
          cells: [
            "TOTAL KESELURUHAN",
            grand.count,
            grand.opening,
            grand.added,
            grand.shortage,
            grand.surplus,
            grand.remaining,
            grand.used,
          ],
          isTotal: true,
        },
      ],
    );
  };

  const addMachineCounterSubTable = (
    sectionTitle: string,
    counterRows: Array<{
      machineNumber: number | null;
      counter: number | null;
      isError?: boolean;
    }>,
  ) => {
    if (counterRows.length === 0) return;
    addSectionTitle(sectionTitle);
    const totalCounter = counterRows.reduce(
      (sum, row) => sum + (row.counter ?? 0),
      0,
    );
    const hasAnyCounter = counterRows.some(
      (row) => row.counter !== null && row.counter !== undefined,
    );
    addSubTable(
      [
        { header: "No", align: "center" },
        { header: "Mesin", align: "left" },
        { header: "Counter", align: "right", numFmt: "#,##0" },
        { header: "Status", align: "left" },
      ],
      [
        ...counterRows.map((row, idx) => ({
          cells: [
            idx + 1,
            row.machineNumber === null ? "Belum dipilih" : `M${row.machineNumber}`,
            row.counter ?? (row.isError ? "Error" : null),
            row.isError ? "Error" : "Normal",
          ],
        })),
        ...(hasAnyCounter
          ? [{ cells: ["TOTAL", "", totalCounter, ""], isTotal: true }]
          : []),
      ],
    );
  };

  // Render each report card in exact ReportDetail.tsx structure
  reports.forEach((report, reportIdx) => {
    // Report Header Banner
    worksheet.mergeCells(cursor, 1, cursor, gridCols);
    const cardTitle = worksheet.getCell(cursor, 1);
    const prefix = reports.length > 1 ? `[${reportIdx + 1}/${reports.length}] ` : "";
    cardTitle.value = `${prefix}${report.reportName}  —  ${report.reportNumber}`;
    cardTitle.font = {
      name: "Calibri",
      size: 11.5,
      bold: true,
      color: { argb: COLORS.white },
    };
    cardTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    applyRangeFill(worksheet, cursor, 1, gridCols, COLORS.navy);
    worksheet.getRow(cursor).height = 25;
    cursor++;

    // Metadata Card (mirrors ReportDetail lines 194-225)
    const statusColors = resolveStatusColors(report.status);
    const metadataPairs: Array<{
      label: string;
      value: string;
      highlight?: { fill: string; text: string };
    }> = [
      { label: "Nomor Laporan", value: report.reportNumber },
      { label: "Departemen", value: report.department },
      { label: "Dibuat oleh", value: report.submittedBy },
      { label: "Tanggal Laporan", value: formatIdDate(report.reportDate) },
      {
        label: "Status",
        value: formatReportStatusLabel(report.status),
        highlight: statusColors,
      },
      {
        label: report.productionTypeId ? "Lini Produksi" : "Kategori Laporan",
        value: report.productionTypeId
          ? formatProductionLineLabel(report)
          : report.reportName,
      },
    ];
    addKeyValueRows(metadataPairs);

    if (report.notes && report.notes.trim()) {
      addCalloutRow(
        report.status === "revision_requested"
          ? "Catatan Revisi Penanggung Jawab"
          : "Catatan Laporan",
        report.notes,
        report.status === "revision_requested" ? "danger" : "warning",
      );
    }

    worksheet.getRow(cursor).height = 8;
    cursor++;

    // 1. Production Handover
    if (report.productionHandover) {
      const ho = report.productionHandover;
      if (!ho.recordings) {
        addKeyValueRows([
          { label: "Nama pemberi", value: ho.giver },
          { label: "Nama penerima", value: ho.receiver },
        ]);
      }
      addSectionTitle("Rincian Hasil Produksi");

      const recCount = ho.quantityColumnCount;
      const columns: SubTableColumn[] = [{ header: "Jenis produk", align: "left" }];
      for (let i = 0; i < recCount; i++) {
        const rec = ho.recordings?.[i];
        const titleLine = rec?.time ? `Jam ${rec.time}` : `Pencatatan ${i + 1}`;
        const giver = rec?.giver || (ho.recordings ? "—" : ho.giver);
        const receiver = rec?.receiver || (ho.recordings ? "—" : ho.receiver);
        columns.push({
          header: `${titleLine}\nPemberi: ${giver}\nPenerima: ${receiver}\nQty`,
          align: "right",
          numFmt: "#,##0.##",
        });
      }
      columns.push(
        { header: "Total", align: "right", numFmt: "#,##0.##", highlightEmerald: true },
        { header: "Keterangan", align: "left" },
      );

      const colTotals = Array.from({ length: recCount }, () => 0);
      let grandTotal = 0;

      const rows: SubTableRow[] = ho.items.map((item) => {
        const rowTotal = item.quantities.reduce<number>(
          (sum, q) => sum + (q ?? 0),
          0,
        );
        item.quantities.forEach((q, idx) => {
          if (idx < colTotals.length) colTotals[idx] += q ?? 0;
        });
        grandTotal += rowTotal;
        return {
          cells: [
            item.productType,
            ...Array.from({ length: recCount }, (_, idx) => item.quantities[idx] ?? null),
            rowTotal,
            item.notes || "—",
          ],
        };
      });

      rows.push({
        cells: ["TOTAL", ...colTotals, grandTotal, ""],
        isTotal: true,
      });

      addSubTable(columns, rows);
    }

    // 2. Kanji Rework Handover
    if (report.kanjiReworkHandover) {
      const kr = report.kanjiReworkHandover;
      addKeyValueRows([
        { label: "Diserahkan oleh Produksi", value: kr.giver },
        { label: "Diterima oleh Gudang Barang Jadi", value: kr.receiver },
        {
          label: "Konfirmasi penerimaan",
          value: kr.receiverConfirmed
            ? "Sudah dikonfirmasi"
            : "Belum dikonfirmasi",
          highlight: kr.receiverConfirmed
            ? { fill: COLORS.emeraldFill, text: COLORS.emeraldText }
            : { fill: COLORS.amberFill, text: COLORS.amberText },
          fullWidth: true,
        },
      ]);

      addSectionTitle("Rincian Kanji Perbaikan");
      const totalQty = kr.items.reduce((sum, item) => sum + item.quantity, 0);
      addSubTable(
        [
          { header: "Nama barang", align: "left" },
          { header: "Quantity", align: "right", numFmt: "#,##0.##" },
          { header: "Satuan", align: "left" },
          { header: "Keterangan", align: "left" },
        ],
        [
          ...kr.items.map((item) => ({
            cells: [
              item.itemName,
              item.quantity,
              item.quantityUnit,
              item.notes || "—",
            ],
          })),
          {
            cells: ["TOTAL", totalQty, `${kr.items.length} item`, ""],
            isTotal: true,
          },
        ],
      );

      if (kr.notes && kr.notes.trim()) {
        addCalloutRow("Keterangan serah terima", kr.notes, "info");
      }
    }

    // 2b. Laporan Ayakan
    if (report.siftingReport) {
      const sr = report.siftingReport;
      addKeyValueRows([
        {
          label: `Nama Staff Bagian Ayakan (${sr.staffNames.length})`,
          value: sr.staffNames.join(", "),
          fullWidth: true,
        },
      ]);

      addSectionTitle("Rincian Hasil Ayakan");
      const hasLegacyBrandOrKanji = sr.items.some(
        (item) => item.brand.trim() !== "" || item.kanjiSacks > 0,
      );
      const totalKanji = sr.items.reduce((sum, item) => sum + item.kanjiSacks, 0);
      const totalZak = sr.items
        .filter((i) => i.outputUnit === "zak")
        .reduce((sum, i) => sum + i.siftedOutput, 0);
      const totalDus = sr.items
        .filter((i) => i.outputUnit === "dus")
        .reduce((sum, i) => sum + i.siftedOutput, 0);
      const outputSummaryParts: string[] = [];
      if (totalZak > 0 || totalDus === 0) outputSummaryParts.push(`${totalZak} zak`);
      if (totalDus > 0) outputSummaryParts.push(`${totalDus} dus`);

      addSubTable(
        hasLegacyBrandOrKanji
          ? [
              { header: "Merek", align: "left" },
              { header: "Kanji / Zak", align: "right", numFmt: "#,##0.##" },
              { header: "Jenis", align: "left" },
              {
                header: "Hasil",
                align: "right",
                numFmt: "#,##0.##",
                highlightEmerald: true,
              },
              { header: "Satuan", align: "left" },
              { header: "Keterangan", align: "left" },
            ]
          : [
              { header: "Jenis", align: "left" },
              {
                header: "Hasil",
                align: "right",
                numFmt: "#,##0.##",
                highlightEmerald: true,
              },
              { header: "Satuan", align: "left" },
              { header: "Keterangan", align: "left" },
            ],
        [
          ...sr.items.map((item) => ({
            cells: hasLegacyBrandOrKanji
              ? [
                  item.brand || "—",
                  item.kanjiSacks,
                  item.outputBrand,
                  item.siftedOutput,
                  item.outputUnit,
                  item.notes || "—",
                ]
              : [
                  item.outputBrand,
                  item.siftedOutput,
                  item.outputUnit,
                  item.notes || "—",
                ],
          })),
          {
            cells: hasLegacyBrandOrKanji
              ? [
                  "TOTAL",
                  totalKanji,
                  `${sr.items.length} baris`,
                  outputSummaryParts.join(" · "),
                  "",
                  "",
                ]
              : [
                  `TOTAL (${sr.items.length} baris)`,
                  outputSummaryParts.join(" · "),
                  "",
                  "",
                ],
            isTotal: true,
          },
        ],
      );

      if (sr.notes && sr.notes.trim()) {
        addCalloutRow("Catatan ayakan", sr.notes, "info");
      }
    }

    // 3. Pemakaian Benang (machineUsage)
    if (report.machineUsage && report.machineUsage.length > 0) {
      addSectionTitle("Catatan Pemakaian Benang (roll/cone)");
      const totals = report.machineUsage.reduce(
        (acc, m) => ({
          opening: acc.opening + m.openingStock,
          added: acc.added + m.added,
          remaining: acc.remaining + m.remaining,
          used: acc.used + m.used,
          shortage: acc.shortage + (m.shortage ?? 0),
          surplus: acc.surplus + (m.surplus ?? 0),
        }),
        { opening: 0, added: 0, remaining: 0, used: 0, shortage: 0, surplus: 0 },
      );

      addSubTable(
        [
          { header: "Mesin", align: "left" },
          { header: "Warna benang", align: "left" },
          { header: "Stok awal", align: "right", numFmt: "#,##0" },
          { header: "Tambahan", align: "right", numFmt: "#,##0" },
          { header: "Kurang", align: "right", numFmt: "#,##0" },
          { header: "Lebih", align: "right", numFmt: "#,##0" },
          { header: "Sisa benang", align: "right", numFmt: "#,##0" },
          {
            header: "Terpakai",
            align: "right",
            numFmt: "#,##0",
            highlightEmerald: true,
          },
        ],
        [
          ...report.machineUsage.map((m) => ({
            cells: [
              m.variant ? `M${m.machine} (${m.variant})` : `M${m.machine}`,
              m.color ?? "—",
              m.openingStock,
              m.added,
              m.shortage ?? 0,
              m.surplus ?? 0,
              m.remaining,
              m.used,
            ],
          })),
          {
            cells: [
              "TOTAL",
              "",
              totals.opening,
              totals.added,
              totals.shortage,
              totals.surplus,
              totals.remaining,
              totals.used,
            ],
            isTotal: true,
          },
        ],
      );
      addStockUsageVariantSummarySubTable(report.machineUsage, "Sisa benang");
    }

    // 4. Pemakaian Karung (bagUsage)
    if (report.bagUsage && report.bagUsage.length > 0) {
      addSectionTitle("Catatan Pemakaian Karung (karung)");
      const totals = report.bagUsage.reduce(
        (acc, m) => ({
          opening: acc.opening + m.openingStock,
          added: acc.added + m.added,
          remaining: acc.remaining + m.remaining,
          used: acc.used + m.used,
          shortage: acc.shortage + (m.shortage ?? 0),
          surplus: acc.surplus + (m.surplus ?? 0),
        }),
        { opening: 0, added: 0, remaining: 0, used: 0, shortage: 0, surplus: 0 },
      );

      addSubTable(
        [
          { header: "Mesin", align: "left" },
          { header: "Stok awal", align: "right", numFmt: "#,##0" },
          { header: "Tambahan", align: "right", numFmt: "#,##0" },
          { header: "Kurang", align: "right", numFmt: "#,##0" },
          { header: "Lebih", align: "right", numFmt: "#,##0" },
          { header: "Sisa karung", align: "right", numFmt: "#,##0" },
          {
            header: "Terpakai",
            align: "right",
            numFmt: "#,##0",
            highlightEmerald: true,
          },
        ],
        [
          ...report.bagUsage.map((m) => ({
            cells: [
              m.variant ? `M${m.machine} (${m.variant})` : `M${m.machine}`,
              m.openingStock,
              m.added,
              m.shortage ?? 0,
              m.surplus ?? 0,
              m.remaining,
              m.used,
            ],
          })),
          {
            cells: [
              "TOTAL",
              totals.opening,
              totals.added,
              totals.shortage,
              totals.surplus,
              totals.remaining,
              totals.used,
            ],
            isTotal: true,
          },
        ],
      );
      addStockUsageVariantSummarySubTable(report.bagUsage, "Sisa karung");
    }

    // 5. Maizena RK Production
    if (report.maizenaProduction) {
      const mz = report.maizenaProduction;
      addSectionTitle("Data Produksi Maizena RK");

      const staffText = mz.productionStaffNames?.length
        ? mz.productionStaffNames.join(", ")
        : mz.productionStaffName || "—";

      const rollSummary =
        mz.maizenaRoll !== null && mz.maizenaRoll !== undefined
          ? mz.maizenaRollKilograms !== null &&
            mz.maizenaRollKilograms !== undefined
            ? `${mz.maizenaRoll.toLocaleString("id-ID")} roll · ${mz.maizenaRollKilograms.toLocaleString("id-ID")} kg`
            : `${mz.maizenaRoll.toLocaleString("id-ID")} roll`
          : "—";

      addKeyValueRows([
        ...(mz.selectedProductTypes?.length
          ? [
              {
                label: "Varian produksi",
                value: mz.selectedProductTypes.join(", "),
                fullWidth: true,
              },
            ]
          : []),
        { label: "Operator mesin", value: mz.operatorName || "—" },
        ...(mz.technicianName
          ? [{ label: "Teknisi", value: mz.technicianName }]
          : []),
        { label: "Total Roll Maizena", value: rollSummary },
        { label: "Staf produksi", value: staffText, fullWidth: true },
      ]);

      addRollSubTable(
        "Pencatatan Roll Maizena",
        (mz.rollEntries ?? []).map((entry) => ({
          variant: entry.variant ?? null,
          rollCount: entry.rollCount ?? 1,
          kilograms: entry.kilograms ?? null,
        })),
        mz.maizenaRoll,
        mz.maizenaRollKilograms ?? null,
      );

      addMachineCounterSubTable(
        "Counter Mesin Terpakai",
        mz.machineCounters?.length
          ? mz.machineCounters
          : mz.machineCounter !== null && mz.machineCounter !== undefined
            ? [{ machineNumber: null, counter: mz.machineCounter }]
            : [],
      );

      addSectionTitle("Hasil Produksi");
      const visibleMzProducts =
        mz.selectedProductTypes && mz.selectedProductTypes.length > 0
          ? mz.products.filter((p) =>
              mz.selectedProductTypes!.includes(p.productType),
            )
          : mz.products;
      const hasLegacyProdKg = visibleMzProducts.some(
        (p) => p.kilograms !== null && p.kilograms !== undefined,
      );
      const totalProdKg = visibleMzProducts.reduce((s, p) => s + (p.kilograms ?? 0), 0);
      const totalProdDus = visibleMzProducts.reduce((s, p) => s + (p.dus ?? 0), 0);
      addSubTable(
        hasLegacyProdKg
          ? [
              { header: "Jenis produk", align: "left" },
              { header: "Qty (kg)", align: "right", numFmt: "#,##0.##" },
              { header: "Qty (dus)", align: "right", numFmt: "#,##0" },
            ]
          : [
              { header: "Jenis produk", align: "left" },
              { header: "Qty (dus)", align: "right", numFmt: "#,##0" },
            ],
        [
          ...visibleMzProducts.map((p) => ({
            cells: hasLegacyProdKg
              ? [p.productType, p.kilograms, p.dus]
              : [p.productType, p.dus],
          })),
          {
            cells: hasLegacyProdKg
              ? ["TOTAL", totalProdKg, totalProdDus]
              : ["TOTAL", totalProdDus],
            isTotal: true,
          },
        ],
      );

      addSectionTitle("Bahan Baku Terpakai");
      const totalMatKg = mz.rawMaterials.reduce((s, m) => s + (m.kilograms ?? 0), 0);
      const totalMatSacks = mz.rawMaterials.reduce((s, m) => s + (m.sacks ?? 0), 0);
      addSubTable(
        [
          { header: "Bahan baku", align: "left" },
          { header: "Qty (kg)", align: "right", numFmt: "#,##0.##" },
          { header: "Qty (karung)", align: "right", numFmt: "#,##0" },
        ],
        [
          ...mz.rawMaterials.map((m) => ({
            cells: [m.materialType, m.kilograms, m.sacks],
          })),
          {
            cells: ["TOTAL", totalMatKg, totalMatSacks],
            isTotal: true,
          },
        ],
      );
    }

    // 6. Sagu Production
    if (report.saguProduction) {
      const sg = report.saguProduction;
      addSectionTitle("Data Produksi Tepung Sagu");

      const rollTotal = sg.rollCounts.reduce((s, c) => s + c, 0);
      const rollWeightTotal = (sg.rollWeightsKg ?? []).reduce<number>(
        (s, w) => s + (w ?? 0),
        0,
      );
      const hasRollWeights = Boolean(
        sg.rollWeightsKg?.some((w) => w !== null && w !== undefined),
      );
      const rollSummary =
        sg.rollEntries?.length || sg.rollCounts.length
          ? `${rollTotal.toLocaleString("id-ID")} roll${hasRollWeights ? ` · ${rollWeightTotal.toLocaleString("id-ID", { maximumFractionDigits: 2 })} kg` : ""}`
          : "—";

      addKeyValueRows([
        { label: "Operator mesin", value: sg.operatorNames.join(", ") || "—" },
        ...(sg.technicianNames.length > 0
          ? [{ label: "Teknisi", value: sg.technicianNames.join(", ") }]
          : []),
        {
          label: "Staf produksi",
          value: sg.productionStaffNames.join(", ") || "—",
        },
        { label: "Penanggung jawab", value: sg.responsibleName || "—" },
        { label: "Total roll tepung sagu", value: rollSummary },
      ]);

      addRollSubTable(
        "Pencatatan Roll Tepung Sagu",
        sg.rollEntries?.length
          ? sg.rollEntries.map((entry) => ({
              variant: entry.variant
                ? entry.variant.replace(/^Sagu Merpati /, "")
                : null,
              rollCount: entry.rollCount ?? 1,
              kilograms: entry.kilograms ?? null,
            }))
          : sg.rollCounts.map((count, index) => ({
              rollCount: count,
              kilograms: sg.rollWeightsKg?.[index] ?? null,
            })),
      );

      addMachineCounterSubTable("Counter Mesin Terpakai", sg.machineCounters);

      addSectionTitle("Hasil Produksi");
      const totalDus = sg.products.reduce((s, p) => s + (p.dus ?? 0), 0);
      addSubTable(
        [
          { header: "Jenis produk", align: "left" },
          { header: "Qty (dus)", align: "right", numFmt: "#,##0" },
        ],
        [
          ...sg.products.map((p) => ({
            cells: [p.productType, p.dus],
          })),
          { cells: ["TOTAL", totalDus], isTotal: true },
        ],
      );

      addSectionTitle("Bahan Baku Terpakai");
      const totalMatKg = sg.rawMaterials.reduce((s, m) => s + (m.kilograms ?? 0), 0);
      const totalMatSacks = sg.rawMaterials.reduce((s, m) => s + (m.sacks ?? 0), 0);
      addSubTable(
        [
          { header: "Bahan baku", align: "left" },
          { header: "Qty (kg)", align: "right", numFmt: "#,##0.##" },
          { header: "Qty (karung)", align: "right", numFmt: "#,##0" },
        ],
        [
          ...sg.rawMaterials.map((m) => ({
            cells: [m.materialType, m.kilograms, m.sacks],
          })),
          { cells: ["TOTAL", totalMatKg, totalMatSacks], isTotal: true },
        ],
      );
    }

    // 6b. Cinnamon Production
    if (report.cinnamonProduction) {
      const cm = report.cinnamonProduction;
      addSectionTitle("Data Produksi Kayu Manis");

      const rollTotal = cm.rollCounts.reduce((s, c) => s + c, 0);
      const rollWeightTotal = (cm.rollWeightsKg ?? []).reduce<number>(
        (s, w) => s + (w ?? 0),
        0,
      );
      const hasRollWeights = Boolean(
        cm.rollWeightsKg?.some((w) => w !== null && w !== undefined),
      );
      const rollSummary = cm.rollCounts.length
        ? `${rollTotal.toLocaleString("id-ID")} roll${hasRollWeights ? ` · ${rollWeightTotal.toLocaleString("id-ID", { maximumFractionDigits: 2 })} kg` : ""}`
        : "—";

      addKeyValueRows([
        { label: "Operator mesin", value: cm.operatorNames.join(", ") || "—" },
        ...(cm.technicianNames.length > 0
          ? [{ label: "Teknisi", value: cm.technicianNames.join(", ") }]
          : []),
        {
          label: "Staf produksi",
          value: cm.productionStaffNames.join(", ") || "—",
        },
        ...(cm.responsibleName
          ? [{ label: "Penanggung jawab", value: cm.responsibleName }]
          : []),
        { label: "Total roll kayu manis", value: rollSummary },
      ]);

      addRollSubTable(
        "Pencatatan Roll Kayu Manis",
        cm.rollCounts.map((count, index) => ({
          rollCount: count,
          kilograms: cm.rollWeightsKg?.[index] ?? null,
        })),
      );

      addMachineCounterSubTable("Counter Mesin Terpakai", cm.machineCounters);

      addSectionTitle("Hasil Produksi");
      const totalDus = cm.products.reduce((s, p) => s + (p.dus ?? 0), 0);
      addSubTable(
        [
          { header: "Merk / Jenis produk", align: "left" },
          { header: "Qty (dus)", align: "right", numFmt: "#,##0" },
        ],
        [
          ...cm.products.map((p) => ({
            cells: [p.productType, p.dus],
          })),
          { cells: ["TOTAL", totalDus], isTotal: true },
        ],
      );

      addSectionTitle("Bahan Baku Terpakai");
      const totalMatKg = cm.rawMaterials.reduce((s, m) => s + (m.kilograms ?? 0), 0);
      addSubTable(
        [
          { header: "Bahan baku", align: "left" },
          { header: "Qty (kg)", align: "right", numFmt: "#,##0.##" },
        ],
        [
          ...cm.rawMaterials.map((m) => ({
            cells: [m.materialType, m.kilograms],
          })),
          { cells: ["TOTAL", totalMatKg], isTotal: true },
        ],
      );
    }

    // 7. Tapioca Production
    if (report.tapiocaProduction) {
      const tp = report.tapiocaProduction;
      addSectionTitle("Data Produksi Tepung Tapioka");
      const rollSummary =
        tp.plasticRollKilograms !== null &&
        tp.plasticRollKilograms !== undefined
          ? tp.plasticRollCount !== null &&
            tp.plasticRollCount !== undefined
            ? `${tp.plasticRollCount.toLocaleString("id-ID")} roll · ${tp.plasticRollKilograms.toLocaleString("id-ID")} kg`
            : `${tp.plasticRollKilograms.toLocaleString("id-ID")} kg`
          : tp.plasticRollCount !== null && tp.plasticRollCount !== undefined
            ? `${tp.plasticRollCount.toLocaleString("id-ID")} roll`
            : "—";
      addKeyValueRows([
        ...(tp.selectedProductTypes?.length
          ? [
              {
                label: "Varian produksi",
                value: tp.selectedProductTypes.join(", "),
                fullWidth: true,
              },
            ]
          : []),
        { label: "Operator mesin", value: tp.operatorNames.join(", ") || "—" },
        ...(tp.technicianNames.length > 0
          ? [{ label: "Teknisi", value: tp.technicianNames.join(", ") }]
          : []),
        { label: "Total plastik roll", value: rollSummary },
        ...(tp.conveyorCounter !== null && tp.conveyorCounter !== undefined
          ? [
              {
                label: "Counter conveyor",
                value:
                  tp.conveyorCounterEntries &&
                  tp.conveyorCounterEntries.length > 1
                    ? `${tp.conveyorCounter.toLocaleString("id-ID")} (${tp.conveyorCounterEntries.map((e, i) => `#${i + 1}: ${e.counter?.toLocaleString("id-ID") ?? "—"}`).join(" · ")})`
                    : tp.conveyorCounter,
                numFmt:
                  tp.conveyorCounterEntries &&
                  tp.conveyorCounterEntries.length > 1
                    ? undefined
                    : "#,##0",
              },
            ]
          : []),
        ...(tp.counterDifference !== null && tp.counterDifference !== undefined
          ? [
              {
                label: "Selisih counter",
                value: tp.counterDifference,
                numFmt: "#,##0",
              },
            ]
          : []),
      ]);

      addRollSubTable(
        "Pencatatan Plastik Roll",
        (tp.plasticRollEntries ?? []).map((entry) => ({
          rollType: entry.rollType ?? null,
          variant: entry.variant ?? null,
          rollCount: entry.rollCount ?? 1,
          kilograms: entry.kilograms ?? null,
        })),
        tp.plasticRollCount ?? null,
        tp.plasticRollKilograms ?? null,
      );

      addSectionTitle("Counter Mesin per Varian");
      const totalCounter = tp.machineCounters.reduce(
        (s, row) => s + (row.counter ?? 0),
        0,
      );
      addSubTable(
        [
          { header: "Varian", align: "left" },
          { header: "Mesin", align: "left" },
          { header: "Counter", align: "right", numFmt: "#,##0" },
          { header: "Status", align: "left" },
        ],
        [
          ...tp.machineCounters.map((row) => ({
            cells: [
              row.productType,
              row.machineNumber === null ? "—" : `M${row.machineNumber}`,
              row.counter ?? (row.isError ? "Error" : null),
              row.isError ? "Error" : "Normal",
            ],
          })),
          ...(tp.machineCounters.length > 0
            ? [{ cells: ["TOTAL KESELURUHAN", "", totalCounter, ""], isTotal: true }]
            : []),
        ],
      );

      if (tp.machineCounters.length > 0) {
        const byVariant = Array.from(
          tp.machineCounters
            .reduce(
              (map, row) => {
                const variant = row.productType || "Tanpa varian";
                const existing = map.get(variant) ?? {
                  variant,
                  machines: 0,
                  errors: 0,
                  counter: 0,
                };
                existing.machines += 1;
                if (row.isError) existing.errors += 1;
                existing.counter += row.counter ?? 0;
                map.set(variant, existing);
                return map;
              },
              new Map<
                string,
                {
                  variant: string;
                  machines: number;
                  errors: number;
                  counter: number;
                }
              >(),
            )
            .values(),
        );
        addSectionTitle("Ringkasan Counter per Varian");
        addSubTable(
          [
            { header: "Varian", align: "left" },
            { header: "Mesin", align: "right", numFmt: "#,##0" },
            { header: "Error", align: "right", numFmt: "#,##0" },
            { header: "Total Counter", align: "right", numFmt: "#,##0" },
          ],
          [
            ...byVariant.map((item) => ({
              cells: [item.variant, item.machines, item.errors, item.counter],
            })),
            {
              cells: [
                "TOTAL KESELURUHAN",
                tp.machineCounters.length,
                tp.machineCounters.filter((r) => r.isError).length,
                totalCounter,
              ],
              isTotal: true,
            },
          ],
        );
      }

      addSectionTitle("Staf Produksi dan Tugas");
      addSubTable(
        [
          { header: "Nama", align: "left" },
          { header: "Tugas", align: "left" },
          { header: "Mesin", align: "left" },
          { header: "Warna", align: "left" },
        ],
        tp.staffAssignments.map((row) => ({
          cells: [
            row.name || "—",
            tapiocaTaskLabelMap.get(row.task) ?? row.task,
            row.task === "packing"
              ? row.sewingMachineNumber === null
                ? "—"
                : `MJ${row.sewingMachineNumber}`
              : row.task === "tumpah" && row.machineNumber !== null
                ? `M${row.machineNumber}`
                : "—",
            row.color || "—",
          ],
        })),
      );

      addSectionTitle("Waste Daun Bekas dan PE per Mesin");
      const totalLeaves = tp.wasteRecords.reduce(
        (s, r) => s + (r.usedLeavesKg ?? 0),
        0,
      );
      const totalPe = tp.wasteRecords.reduce((s, r) => s + (r.peSheets ?? 0), 0);
      addSubTable(
        [
          { header: "Mesin", align: "left" },
          { header: "Daun bekas (kg)", align: "right", numFmt: "#,##0.##" },
          { header: "Waste PE (lbr)", align: "right", numFmt: "#,##0" },
        ],
        [
          ...tp.wasteRecords.map((row) => ({
            cells: [
              row.machineNumber === null ? "—" : `M${row.machineNumber}`,
              row.usedLeavesKg,
              row.peSheets,
            ],
          })),
          ...(tp.wasteRecords.length > 0
            ? [{ cells: ["TOTAL", totalLeaves, totalPe], isTotal: true }]
            : []),
        ],
      );

      addSectionTitle("Total Waste Laporan");
      addKeyValueRows([
        {
          label: "Reject (lembar)",
          value: tp.wasteTotals.rejectSheets ?? "—",
          numFmt: "#,##0",
        },
        {
          label: "Waste PE (kg)",
          value: tp.wasteTotals.wastePeKg ?? "—",
          numFmt: "#,##0.##",
        },
        {
          label: "Waste cover roll (kg)",
          value: tp.wasteTotals.wasteCoverRollKg ?? "—",
          numFmt: "#,##0.##",
        },
        {
          label: "Waste kardus roll (kg)",
          value: tp.wasteTotals.wasteCardboardRollKg ?? "—",
          numFmt: "#,##0.##",
        },
        {
          label: "Total daun bekas (kg)",
          value: tp.wasteRecords.some(
            (row) =>
              row.usedLeavesKg !== null && row.usedLeavesKg !== undefined,
          )
            ? tp.wasteRecords.reduce((sum, row) => sum + (row.usedLeavesKg ?? 0), 0)
            : "—",
          numFmt: "#,##0.##",
        },
      ]);

      addSectionTitle("Hasil Produksi");
      const totalSacks = tp.products.reduce((s, r) => s + (r.sacks ?? 0), 0);
      addSubTable(
        [
          { header: "Varian produk", align: "left" },
          { header: "Qty (zak)", align: "right", numFmt: "#,##0" },
        ],
        [
          ...tp.products.map((row) => ({
            cells: [row.productType, row.sacks],
          })),
          { cells: ["TOTAL", totalSacks], isTotal: true },
        ],
      );

      if (
        tp.kanjiReworkProducts?.some(
          (row) => row.totalResult !== null && row.totalResult !== undefined,
        )
      ) {
        addSectionTitle("Total Hasil Kanji Perbaikan");
        const totalRework = tp.kanjiReworkProducts.reduce(
          (sum, row) => sum + (row.totalResult ?? 0),
          0,
        );
        addSubTable(
          [
            { header: "Varian produk", align: "left" },
            { header: "Total hasil (zak)", align: "right", numFmt: "#,##0.##" },
          ],
          [
            ...tp.kanjiReworkProducts.map((row) => ({
              cells: [row.productType, row.totalResult],
            })),
            { cells: ["TOTAL", totalRework], isTotal: true },
          ],
        );
      }

      addSectionTitle("Bahan Baku Terpakai");
      const totalMatKg = tp.rawMaterials.reduce((s, r) => s + (r.kilograms ?? 0), 0);
      const totalMatSacks = tp.rawMaterials.reduce((s, r) => s + (r.sacks ?? 0), 0);
      if (tp.rawMaterialsByVariant?.length) {
        addSubTable(
          [
            { header: "Varian", align: "left" },
            { header: "Bahan baku", align: "left" },
            { header: "Qty (kg)", align: "right", numFmt: "#,##0.##" },
            { header: "Qty (karung)", align: "right", numFmt: "#,##0" },
          ],
          [
            ...tp.rawMaterialsByVariant.flatMap((entry) =>
              entry.materials
                .filter((m) => m.kilograms !== null || m.sacks !== null)
                .map((row) => ({
                  cells: [
                    entry.productType.replace("Tepung Tapioka ", "Tapioka "),
                    row.materialType,
                    row.kilograms,
                    row.sacks,
                  ],
                })),
            ),
            { cells: ["TOTAL", "Semua Bahan", totalMatKg, totalMatSacks], isTotal: true },
          ],
        );
      } else {
        addSubTable(
          [
            { header: "Bahan baku", align: "left" },
            { header: "Qty (kg)", align: "right", numFmt: "#,##0.##" },
            { header: "Qty (karung)", align: "right", numFmt: "#,##0" },
          ],
          [
            ...tp.rawMaterials.map((row) => ({
              cells: [row.materialType, row.kilograms, row.sacks],
            })),
            { cells: ["TOTAL", totalMatKg, totalMatSacks], isTotal: true },
          ],
        );
      }
    }

    // 8. Production Material Usage (13-machine matrix per material)
    if (report.productionMaterialUsage) {
      addSectionTitle("Catatan Pemakaian Bahan Baku Produksi (zak)");
      for (const material of report.productionMaterialUsage.materials) {
        // Material sub-header
        worksheet.mergeCells(cursor, 1, cursor, gridCols);
        const matTitle = worksheet.getCell(cursor, 1);
        matTitle.value = material.materialType.toUpperCase();
        matTitle.font = {
          name: "Calibri",
          size: 10,
          bold: true,
          color: { argb: COLORS.slate700 },
        };
        matTitle.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
        applyRangeFill(worksheet, cursor, 1, gridCols, COLORS.surfaceMuted);
        applyRangeBorder(worksheet, cursor, 1, gridCols, THIN_BORDER);
        worksheet.getRow(cursor).height = 20;
        cursor++;

        const columns: SubTableColumn[] = [
          { header: "Keterangan", align: "left" },
          ...material.machines.map((m) => ({
            header: `M${m.machineNumber}`,
            align: "right" as const,
            numFmt: "#,##0",
          })),
          { header: "Total", align: "right", numFmt: "#,##0" },
        ];

        // Determine active pallet rows up to last non-zero pallet (min 1) so Excel stays crisp & printable
        let lastActivePalletIdx = 0;
        for (let p = 0; p < 20; p++) {
          if (material.machines.some((m) => (m.palletQuantities[p] ?? 0) > 0)) {
            lastActivePalletIdx = p;
          }
        }

        const sumRow = (vals: number[]) => vals.reduce((s, v) => s + v, 0);
        const openingVals = material.machines.map((m) => m.openingStock);
        const usedVals = material.machines.map((m) => m.used);
        const remVals = material.machines.map((m) => m.remaining);

        const hasVariantRow = material.machines.some((m) =>
          Boolean(m.productVariant),
        );
        const matrixRows: SubTableRow[] = [
          ...(hasVariantRow
            ? [
                {
                  cells: [
                    "Varian",
                    ...material.machines.map((m) => m.productVariant ?? "—"),
                    "—",
                  ],
                },
              ]
            : []),
          { cells: ["Stok awal", ...openingVals, sumRow(openingVals)] },
        ];

        for (let p = 0; p <= lastActivePalletIdx; p++) {
          const pVals = material.machines.map((m) => m.palletQuantities[p] ?? 0);
          matrixRows.push({
            cells: [`Palet ${p + 1}`, ...pVals, sumRow(pVals)],
          });
        }

        matrixRows.push(
          { cells: ["Terpakai", ...usedVals, sumRow(usedVals)] },
          {
            cells: ["Sisa", ...remVals, sumRow(remVals)],
            isEmeraldRow: true,
          },
        );

        addSubTable(columns, matrixRows);

        worksheet.getRow(cursor).height = 6;
        cursor++;
      }

      if (report.productionMaterialUsage.variantEntries?.length) {
        addSectionTitle("Total Bahan Baku Terpakai per Varian (zak)");
        const materialCols = report.productionMaterialUsage.materials.map(
          (m) => m.materialType,
        );
        const grandByMat = materialCols.map(() => 0);
        let grandTotal = 0;

        const variantRows: SubTableRow[] =
          report.productionMaterialUsage.variantEntries.map((entry) => {
            const perMat = materialCols.map((mt, idx) => {
              const mat = entry.materials.find((m) => m.materialType === mt);
              const sum = mat
                ? mat.machines.reduce((s, m) => s + m.used, 0)
                : 0;
              grandByMat[idx] += sum;
              return sum;
            });
            const rowTotal = perMat.reduce((s, v) => s + v, 0);
            grandTotal += rowTotal;
            return {
              cells: [entry.variant, ...perMat, rowTotal],
            };
          });

        addSubTable(
          [
            { header: "Varian", align: "left" },
            ...materialCols.map((mt) => ({
              header: mt,
              align: "right" as const,
              numFmt: "#,##0",
            })),
            { header: "Total (zak)", align: "right", numFmt: "#,##0" },
          ],
          [
            ...variantRows,
            {
              cells: ["TOTAL KESELURUHAN", ...grandByMat, grandTotal],
              isTotal: true,
            },
          ],
        );
      }
    }

    // 9. Production Weighing (grouped with vertical product merges like ReportDetail)
    if (report.productionWeighing) {
      addSectionTitle("Timbangan Hasil Produksi (zak per palet)");
      const rows: SubTableRow[] = [];
      const mergeGroups: Array<{ startRowOffset: number; count: number }> = [];
      let grandTotalZak = 0;

      for (const product of report.productionWeighing.products) {
        if (product.palletRecords.length > 0) {
          const startOffset = rows.length;
          for (const rec of product.palletRecords) {
            grandTotalZak += rec.quantityZak;
            rows.push({
              cells: [product.productType, rec.palletLabel, rec.quantityZak],
            });
          }
          if (product.palletRecords.length > 1) {
            mergeGroups.push({
              startRowOffset: startOffset,
              count: product.palletRecords.length,
            });
          }
        } else {
          rows.push({
            cells: [product.productType, "—", "—"],
          });
        }
      }

      rows.push({
        cells: ["TOTAL KESELURUHAN", "", grandTotalZak],
        isTotal: true,
      });

      addSubTable(
        [
          { header: "Nama produk", align: "left" },
          { header: "Palet", align: "left" },
          {
            header: "Timbangan (zak)",
            align: "right",
            numFmt: "#,##0",
            highlightEmerald: true,
          },
        ],
        rows,
        { mergeFirstColGroups: mergeGroups },
      );

      if (report.productionWeighing.products.length > 0) {
        const totalPallets = report.productionWeighing.products.reduce(
          (sum, product) => sum + product.palletRecords.length,
          0,
        );
        addSectionTitle("Ringkasan Timbangan per Produk");
        addSubTable(
          [
            { header: "Nama produk", align: "left" },
            { header: "Jumlah Palet", align: "right", numFmt: "#,##0" },
            {
              header: "Total Timbangan (zak)",
              align: "right",
              numFmt: "#,##0",
              highlightEmerald: true,
            },
          ],
          [
            ...report.productionWeighing.products.map((product) => ({
              cells: [
                product.productType,
                product.palletRecords.length,
                product.palletRecords.reduce(
                  (sum, rec) => sum + rec.quantityZak,
                  0,
                ),
              ],
            })),
            {
              cells: ["TOTAL KESELURUHAN", totalPallets, grandTotalZak],
              isTotal: true,
            },
          ],
        );
      }
    }

    // 10. Waste Materials
    if (report.materials && report.materials.length > 0) {
      addSectionTitle("Daftar Plastik/Kardus Bekas");
      const totalsByUnit = new Map<string, number>();
      for (const mat of report.materials) {
        totalsByUnit.set(
          mat.quantityUnit,
          (totalsByUnit.get(mat.quantityUnit) ?? 0) + mat.quantity,
        );
      }

      const wasteRows: SubTableRow[] = report.materials.map((mat) => ({
        cells: [mat.itemName, mat.quantity, mat.quantityUnit],
      }));

      for (const [unit, total] of totalsByUnit.entries()) {
        wasteRows.push({
          cells: [`TOTAL (${unit})`, total, unit],
          isTotal: true,
        });
      }

      addSubTable(
        [
          { header: "Jenis Barang", align: "left" },
          { header: "Jumlah", align: "right", numFmt: "#,##0.##" },
          { header: "Satuan", align: "left" },
        ],
        wasteRows,
      );
    }

    // Visual spacing between reports
    worksheet.getRow(cursor).height = 16;
    cursor++;
  });

  // Print-ready A4 Page Setup (fit all columns cleanly onto 1 page wide)
  worksheet.pageSetup = {
    paperSize: 9, // A4
    orientation: gridCols > 6 ? "landscape" : "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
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

  return worksheet;
}
