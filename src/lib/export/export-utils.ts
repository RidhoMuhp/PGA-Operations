import {
  isExportFormat,
  isExportModuleId,
  type ExportCellValue,
  type ExportFormat,
  type ExportModuleId,
} from "@/lib/export/export-config";
import { isValidDate } from "@/lib/operationsValidation";
import type { DivisionId, ProductionTypeId } from "@/types/operations";
import type { ReportStatus } from "@/types/report";

const validDivisions = new Set<DivisionId>([
  "production",
  "warehouse",
  "operations",
  "cleaning",
]);

const validProductionTypes = new Set<ProductionTypeId>([
  "sagu",
  "tapioka-1kg",
  "tapioka-200gr",
  "tapioka-500gr",
  "tapioka-2kg",
  "maizena",
  "maizena-rk",
  "kayu-manis",
]);

const validReportStatuses = new Set<ReportStatus>([
  "draft",
  "submitted",
  "under_review",
  "revision_requested",
  "approved",
  "collected",
]);

export type ApprovalFilterTab = "all" | "pending" | "approved" | "revision_requested";
export type AttendancePresenceFilter = "all" | "present" | "absent";

export interface ParsedExportParams {
  module: ExportModuleId;
  format: ExportFormat;
  dateFrom?: string;
  dateTo?: string;
  division?: DivisionId;
  productionType?: ProductionTypeId;
  status?: ReportStatus;
  approvalTab?: ApprovalFilterTab;
  attendanceStatus?: AttendancePresenceFilter;
  search?: string;
  itemType?: string;
  slug?: string;
  reportId?: string;
}

export type ParseExportParamsResult =
  | { ok: true; params: ParsedExportParams }
  | { ok: false; error: string };

export function parseExportQueryParams(
  searchParams: URLSearchParams,
): ParseExportParamsResult {
  const rawModule = searchParams.get("module");
  if (!isExportModuleId(rawModule)) {
    return { ok: false, error: "Parameter modul export tidak valid." };
  }

  const rawFormat = searchParams.get("format") ?? "xlsx";
  if (!isExportFormat(rawFormat)) {
    return { ok: false, error: "Format export harus xlsx atau csv." };
  }

  const rawDate = searchParams.get("date")?.trim() || "";
  const rawDateFrom = searchParams.get("dateFrom")?.trim() || rawDate;
  const rawDateTo = searchParams.get("dateTo")?.trim() || rawDate;

  if (rawDateFrom && !isValidDate(rawDateFrom)) {
    return { ok: false, error: "Tanggal awal (dateFrom) tidak valid." };
  }
  if (rawDateTo && !isValidDate(rawDateTo)) {
    return { ok: false, error: "Tanggal akhir (dateTo) tidak valid." };
  }
  if (rawDateFrom && rawDateTo && rawDateFrom > rawDateTo) {
    return {
      ok: false,
      error: "Tanggal awal tidak boleh lebih besar dari tanggal akhir.",
    };
  }

  const rawDivision = searchParams.get("division")?.trim() || "";
  let division: DivisionId | undefined;
  if (rawDivision && rawDivision !== "all") {
    if (!validDivisions.has(rawDivision as DivisionId)) {
      return { ok: false, error: "Filter divisi tidak valid." };
    }
    division = rawDivision as DivisionId;
  }

  const rawProductionType = searchParams.get("productionType")?.trim() || "";
  let productionType: ProductionTypeId | undefined;
  if (rawProductionType && rawProductionType !== "all") {
    if (!validProductionTypes.has(rawProductionType as ProductionTypeId)) {
      return { ok: false, error: "Filter lini produksi tidak valid." };
    }
    productionType = rawProductionType as ProductionTypeId;
  }

  const rawStatus = searchParams.get("status")?.trim() || "";
  let status: ReportStatus | undefined;
  if (rawStatus && rawStatus !== "all") {
    if (!validReportStatuses.has(rawStatus as ReportStatus)) {
      return { ok: false, error: "Filter status laporan tidak valid." };
    }
    status = rawStatus as ReportStatus;
  }

  const rawApprovalTab = searchParams.get("approvalTab")?.trim() || "";
  let approvalTab: ApprovalFilterTab | undefined;
  if (rawApprovalTab && rawApprovalTab !== "all") {
    if (
      rawApprovalTab !== "pending" &&
      rawApprovalTab !== "approved" &&
      rawApprovalTab !== "revision_requested"
    ) {
      return { ok: false, error: "Filter tab approval tidak valid." };
    }
    approvalTab = rawApprovalTab;
  }

  const rawAttendanceStatus =
    searchParams.get("attendanceStatus")?.trim() || "";
  let attendanceStatus: AttendancePresenceFilter | undefined;
  if (rawAttendanceStatus && rawAttendanceStatus !== "all") {
    if (rawAttendanceStatus !== "present" && rawAttendanceStatus !== "absent") {
      return { ok: false, error: "Filter status kehadiran tidak valid." };
    }
    attendanceStatus = rawAttendanceStatus;
  }

  const rawSearch = searchParams.get("search")?.trim() || "";
  if (rawSearch.length > 120) {
    return { ok: false, error: "Kata kunci pencarian maksimal 120 karakter." };
  }

  const rawItemType = searchParams.get("itemType")?.trim() || "";
  if (rawItemType.length > 100) {
    return { ok: false, error: "Filter jenis item maksimal 100 karakter." };
  }

  const rawSlug = searchParams.get("slug")?.trim() || "";
  if (rawSlug && !/^[a-z0-9-]+$/.test(rawSlug)) {
    return { ok: false, error: "Parameter kategori laporan tidak valid." };
  }

  const rawReportId = searchParams.get("reportId")?.trim() || "";
  if (rawReportId && !/^[a-zA-Z0-9_-]{1,80}$/.test(rawReportId)) {
    return { ok: false, error: "Parameter ID laporan tidak valid." };
  }

  return {
    ok: true,
    params: {
      module: rawModule,
      format: rawFormat,
      ...(rawDateFrom ? { dateFrom: rawDateFrom } : {}),
      ...(rawDateTo ? { dateTo: rawDateTo } : {}),
      ...(division ? { division } : {}),
      ...(productionType ? { productionType } : {}),
      ...(status ? { status } : {}),
      ...(approvalTab ? { approvalTab } : {}),
      ...(attendanceStatus ? { attendanceStatus } : {}),
      ...(rawSearch ? { search: rawSearch } : {}),
      ...(rawItemType && rawItemType !== "all" ? { itemType: rawItemType } : {}),
      ...(rawSlug ? { slug: rawSlug } : {}),
      ...(rawReportId ? { reportId: rawReportId } : {}),
    },
  };
}

export function formatReportStatusLabel(status: ReportStatus): string {
  switch (status) {
    case "draft":
      return "Draft";
    case "submitted":
      return "Disubmit";
    case "under_review":
      return "Dalam Tinjauan";
    case "revision_requested":
      return "Perlu Revisi";
    case "approved":
      return "Disetujui";
    case "collected":
      return "Diterima";
    default:
      return status;
  }
}

export function formatIdDate(dateStr: string): string {
  const dateOnly = dateStr.slice(0, 10);
  const parsed = new Date(`${dateOnly}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export function formatIdDateTime(value: string | Date): string {
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function formatIdClock(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function formatPeriodLabel(dateFrom?: string, dateTo?: string): string {
  if (dateFrom && dateTo) {
    if (dateFrom === dateTo) return formatIdDate(dateFrom);
    return `${formatIdDate(dateFrom)} s.d. ${formatIdDate(dateTo)}`;
  }
  if (dateFrom) return `Mulai ${formatIdDate(dateFrom)}`;
  if (dateTo) return `Sampai ${formatIdDate(dateTo)}`;
  return "Semua Tanggal";
}

export function buildExportFilename(
  filePrefix: string,
  format: ExportFormat,
  dateFrom?: string,
  dateTo?: string,
  now = new Date(),
): string {
  const safePrefix = filePrefix.replace(/[^a-zA-Z0-9-_]/g, "-");
  const datePart =
    dateFrom && dateTo
      ? dateFrom === dateTo
        ? dateFrom
        : `${dateFrom}_sd_${dateTo}`
      : dateFrom
        ? `mulai-${dateFrom}`
        : dateTo
          ? `sampai-${dateTo}`
          : now.toISOString().slice(0, 10);
  return `${safePrefix}_${datePart}.${format}`;
}

/**
 * Neutralizes spreadsheet formula injection for string cells starting with
 * =, +, -, @, tab, or CR, while preserving plain negative/positive numbers.
 */
export function sanitizeSpreadsheetText(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

export function escapeCsvCell(value: ExportCellValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") {
    return value ? "Ya" : "Tidak";
  }

  const safeText = sanitizeSpreadsheetText(value);
  if (/[",\r\n]/.test(safeText)) {
    return `"${safeText.replaceAll('"', '""')}"`;
  }
  return safeText;
}

export function sanitizeWorksheetName(name: string, usedNames: Set<string>): string {
  const cleaned = name
    .replace(/[\\/*?:[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 31) || "Sheet";

  if (!usedNames.has(cleaned)) {
    usedNames.add(cleaned);
    return cleaned;
  }

  for (let suffix = 2; suffix < 100; suffix++) {
    const candidate = `${cleaned.slice(0, 31 - String(suffix).length - 1)} ${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  return `${cleaned.slice(0, 27)}_${Date.now().toString().slice(-3)}`;
}
