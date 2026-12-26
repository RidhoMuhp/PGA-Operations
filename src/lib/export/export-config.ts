import {
  ALL_STAFF_ROLES,
  OPERATIONAL_ROLES,
  REVIEW_ARCHIVE_ROLES,
  type AuthRole,
} from "@/lib/authRoles";
import type { OperationsReport } from "@/types/operations";

export const EXPORT_COMPANY_NAME = "PT Pancaran Gemilang Abadi";
export const MAX_EXPORT_ROWS = 10_000;

export type ExportFormat = "xlsx" | "csv";

export type ExportModuleId =
  | "all-reports"
  | "approvals"
  | "production-sagu"
  | "production-maizena"
  | "production-tapioka"
  | "production-kayu-manis"
  | "raw-material-usage"
  | "production-weighing"
  | "sifting-report"
  | "thread-usage"
  | "sack-usage"
  | "production-handover"
  | "kanji-rework"
  | "waste-materials"
  | "attendance";

export interface ExportModuleConfig {
  id: ExportModuleId;
  title: string;
  moduleName: string;
  filePrefix: string;
  allowedRoles: readonly AuthRole[];
}

export const exportModuleRegistry: Record<ExportModuleId, ExportModuleConfig> = {
  "all-reports": {
    id: "all-reports",
    title: "Rekap Laporan Operasional",
    moduleName: "Semua Laporan & Riwayat",
    filePrefix: "pga-laporan-operasional",
    allowedRoles: ALL_STAFF_ROLES,
  },
  approvals: {
    id: "approvals",
    title: "Laporan Antrean & Status Approval",
    moduleName: "Review & Approval",
    filePrefix: "pga-approval-laporan",
    allowedRoles: REVIEW_ARCHIVE_ROLES,
  },
  "production-sagu": {
    id: "production-sagu",
    title: "Laporan Produksi Harian Sagu",
    moduleName: "Produksi Sagu",
    filePrefix: "pga-produksi-sagu",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "production-maizena": {
    id: "production-maizena",
    title: "Laporan Produksi Harian Maizena RK",
    moduleName: "Produksi Maizena RK",
    filePrefix: "pga-produksi-maizena-rk",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "production-tapioka": {
    id: "production-tapioka",
    title: "Laporan Produksi Harian Tepung Tapioka",
    moduleName: "Produksi Tepung Tapioka",
    filePrefix: "pga-produksi-tapioka",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "production-kayu-manis": {
    id: "production-kayu-manis",
    title: "Laporan Produksi Harian Kayu Manis",
    moduleName: "Produksi Kayu Manis",
    filePrefix: "pga-produksi-kayu-manis",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "raw-material-usage": {
    id: "raw-material-usage",
    title: "Laporan Pemakaian Bahan Baku Produksi",
    moduleName: "Pemakaian Bahan Baku Produksi",
    filePrefix: "pga-pemakaian-bahan-baku",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "production-weighing": {
    id: "production-weighing",
    title: "Laporan Timbangan Hasil Produksi",
    moduleName: "Timbangan Hasil Produksi",
    filePrefix: "pga-timbangan-hasil-produksi",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "sifting-report": {
    id: "sifting-report",
    title: "Laporan Ayakan Harian",
    moduleName: "Produksi — Laporan Ayakan",
    filePrefix: "pga-laporan-ayakan",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "thread-usage": {
    id: "thread-usage",
    title: "Laporan Pemakaian Benang",
    moduleName: "Gudang — Pemakaian Benang",
    filePrefix: "pga-pemakaian-benang",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "sack-usage": {
    id: "sack-usage",
    title: "Laporan Pemakaian Karung",
    moduleName: "Gudang — Pemakaian Karung",
    filePrefix: "pga-pemakaian-karung",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "production-handover": {
    id: "production-handover",
    title: "Laporan Serah Terima Hasil Produksi",
    moduleName: "Gudang — Serah Terima Produksi",
    filePrefix: "pga-serah-terima-produksi",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "kanji-rework": {
    id: "kanji-rework",
    title: "Laporan Serah Terima Kanji Perbaikan",
    moduleName: "Gudang — Kanji Perbaikan",
    filePrefix: "pga-kanji-perbaikan",
    allowedRoles: OPERATIONAL_ROLES,
  },
  "waste-materials": {
    id: "waste-materials",
    title: "Laporan Harian Plastik & Kardus Bekas",
    moduleName: "Operasional — Barang Bekas",
    filePrefix: "pga-plastik-kardus-bekas",
    allowedRoles: OPERATIONAL_ROLES,
  },
  attendance: {
    id: "attendance",
    title: "Laporan Rekap & Rincian Absensi Pegawai",
    moduleName: "Absensi Pegawai & Produksi",
    filePrefix: "pga-absensi-pegawai",
    allowedRoles: ALL_STAFF_ROLES,
  },
};

export const EXPORT_MODULE_IDS = Object.keys(
  exportModuleRegistry,
) as ExportModuleId[];

export function isExportModuleId(value: unknown): value is ExportModuleId {
  return (
    typeof value === "string" &&
    Object.prototype.hasOwnProperty.call(exportModuleRegistry, value)
  );
}

export function isExportFormat(value: unknown): value is ExportFormat {
  return value === "xlsx" || value === "csv";
}

export function resolveExportModuleFromProductionType(
  productionTypeId: string,
): ExportModuleId {
  if (productionTypeId === "sagu") return "production-sagu";
  if (productionTypeId === "kayu-manis") return "production-kayu-manis";
  if (productionTypeId === "maizena-rk" || productionTypeId === "maizena") {
    return "production-maizena";
  }
  if (productionTypeId.startsWith("tapioka-")) return "production-tapioka";
  return "all-reports";
}

export function resolveExportModuleFromSlug(slug: string): ExportModuleId {
  switch (slug) {
    case "pemakaian-bahan-baku-produksi":
      return "raw-material-usage";
    case "timbangan-hasil-produksi":
      return "production-weighing";
    case "laporan-ayakan":
      return "sifting-report";
    case "pemakaian-benang":
      return "thread-usage";
    case "pemakaian-karung":
      return "sack-usage";
    case "serah-terima-hasil-produksi":
      return "production-handover";
    case "perbaikan-kanji":
      return "kanji-rework";
    case "laporan-plastik-kardus-bekas":
      return "waste-materials";
    case "laporan-produksi-sagu":
      return "production-sagu";
    case "kayu-manis":
    case "produksi-kayu-manis":
    case "laporan-produksi-kayu-manis":
      return "production-kayu-manis";
    case "laporan-produksi-maizena":
    case "laporan-produksi-maizena-rk":
      return "production-maizena";
    case "produksi-tapioka-1kg":
    case "produksi-tapioka-200gr":
    case "produksi-tapioka-500gr":
    case "produksi-tapioka-2kg":
      return "production-tapioka";
    default:
      return "all-reports";
  }
}

export type ExportCellValue = string | number | boolean | null | undefined;
export type ExportColumnType =
  | "text"
  | "integer"
  | "decimal"
  | "number"
  | "date"
  | "datetime";

export interface ExportColumnDefinition {
  key: string;
  header: string;
  type?: ExportColumnType;
  width?: number;
}

export interface ExportSheetDefinition {
  name: string;
  columns: ExportColumnDefinition[];
  rows: Record<string, ExportCellValue>[];
  totalsRow?: Record<string, ExportCellValue>;
}

export interface ExportWorkbookPayload {
  title: string;
  moduleName: string;
  periodLabel: string;
  filterSummary: string;
  exportedAt: Date;
  exportedByLabel: string;
  sheets: ExportSheetDefinition[];
  csvSheetIndex?: number;
  detailReports?: OperationsReport[];
  detailFirst?: boolean;
  filenameHint?: string;
}
