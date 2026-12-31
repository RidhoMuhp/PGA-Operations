import "server-only";

import { divisionName, isTapiocaProductionTypeId, productionTypes } from "@/data/mockOperations";
import {
  buildDailyEmployeeAttendanceSummaries,
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendanceRemarkInfo,
  getAttendanceUnitShortCode,
  getOperationalTerminalLabel,
  isAttendancePresent,
  isContinuationAttendanceNote,
} from "@/lib/attendance";
import {
  exportModuleRegistry,
  MAX_EXPORT_ROWS,
  type ExportCellValue,
  type ExportSheetDefinition,
  type ExportWorkbookPayload,
} from "@/lib/export/export-config";
import {
  formatIdClock,
  formatIdDate,
  formatIdDateTime,
  formatPeriodLabel,
  formatReportStatusLabel,
  type ParsedExportParams,
} from "@/lib/export/export-utils";
import {
  mapAttendanceRow,
  mapEmployeeRow,
  mapOperationsReportRow,
} from "@/lib/operationsMappers";
import { query } from "@/lib/postgres/db";
import type {
  AttendanceRow,
  EmployeeRow,
  OperationsReportRow,
} from "@/lib/postgres/database.types";
import { listWasteReports } from "@/lib/wasteReports";
import {
  attendanceRoleOptions,
  type AttendanceRecord,
  type Employee,
  type OperationsReport,
} from "@/types/operations";
import { tapiocaStaffTaskOptions } from "@/types/tapiocaProduction";

export class ExportLimitExceededError extends Error {
  constructor(limit: number) {
    super(
      `Jumlah data melebihi batas maksimum ${limit.toLocaleString("id-ID")} baris per ekspor. Persempit rentang tanggal atau filter terlebih dahulu.`,
    );
    this.name = "ExportLimitExceededError";
  }
}

const productionTypeLabelMap = new Map(
  productionTypes.map((type) => [type.id, type.name]),
);
const attendanceRoleLabelMap = new Map(
  attendanceRoleOptions.map((option) => [option.value, option.label]),
);
const tapiocaTaskLabelMap = new Map(
  tapiocaStaffTaskOptions.map((option) => [option.value, option.label]),
);

function buildFilterSummary(params: ParsedExportParams): string {
  const parts: string[] = [];
  if (params.division) parts.push(`Divisi: ${divisionName[params.division]}`);
  if (params.productionType) {
    parts.push(
      `Lini: ${productionTypeLabelMap.get(params.productionType) ?? params.productionType}`,
    );
  }
  if (params.status) parts.push(`Status: ${formatReportStatusLabel(params.status)}`);
  if (params.approvalTab) parts.push(`Approval: ${params.approvalTab}`);
  if (params.attendanceStatus) {
    parts.push(
      `Kehadiran: ${params.attendanceStatus === "present" ? "Hadir" : "Tidak Hadir"}`,
    );
  }
  if (params.itemType) parts.push(`Item: ${params.itemType}`);
  if (params.search) parts.push(`Pencarian: "${params.search}"`);
  return parts.length > 0 ? parts.join(" · ") : "Semua data";
}

function sumNullable(values: Array<number | null | undefined>): number {
  return values.reduce<number>((sum, val) => sum + (val ?? 0), 0);
}

function buildTotalsRow(
  rows: Record<string, ExportCellValue>[],
  labelKey: string,
  numericKeys: string[],
  labelText = "TOTAL",
): Record<string, ExportCellValue> | undefined {
  if (rows.length === 0) return undefined;
  const totals: Record<string, ExportCellValue> = {
    [labelKey]: labelText,
  };
  for (const key of numericKeys) {
    totals[key] = rows.reduce<number>((sum, row) => {
      const val = row[key];
      return sum + (typeof val === "number" && Number.isFinite(val) ? val : 0);
    }, 0);
  }
  return totals;
}

async function fetchOperationsReports(
  params: ParsedExportParams,
  options?: {
    productionTypeIds?: string[];
    reportTypeSlug?: string;
    includeLegacyWaste?: boolean;
  },
): Promise<OperationsReport[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];
  const pushParam = (val: unknown) => {
    values.push(val);
    return `$${values.length}`;
  };

  const isLegacyWasteId = Boolean(params.reportId?.startsWith("legacy-waste-"));
  const mapped: OperationsReport[] = [];

  if (!isLegacyWasteId) {
    if (params.reportId) {
      conditions.push(`id::text = ${pushParam(params.reportId)}`);
    }
    if (params.dateFrom) {
      conditions.push(`report_date >= ${pushParam(params.dateFrom)}::date`);
    }
    if (params.dateTo) {
      conditions.push(`report_date <= ${pushParam(params.dateTo)}::date`);
    }
    if (params.division) {
      conditions.push(`division_id = ${pushParam(params.division)}`);
    }
    if (params.status) {
      conditions.push(`status = ${pushParam(params.status)}`);
    }
    if (options?.productionTypeIds && options.productionTypeIds.length > 0) {
      conditions.push(
        `production_type_id = any(${pushParam(options.productionTypeIds)}::text[])`,
      );
    } else if (params.productionType) {
      if (isTapiocaProductionTypeId(params.productionType)) {
        conditions.push(
          `production_type_id = any(${pushParam(["tapioka-1kg", "tapioka-200gr", "tapioka-500gr", "tapioka-2kg"])}::text[])`,
        );
      } else {
        conditions.push(`production_type_id = ${pushParam(params.productionType)}`);
      }
    }
    if (options?.reportTypeSlug) {
      conditions.push(`report_type_slug = ${pushParam(options.reportTypeSlug)}`);
    } else if (params.slug) {
      conditions.push(`report_type_slug = ${pushParam(params.slug)}`);
    }

    const whereClause =
      conditions.length > 0 ? `where ${conditions.join(" and ")}` : "";
    const limitParam = pushParam(MAX_EXPORT_ROWS + 1);

    const { rows } = await query<OperationsReportRow>(
      `select * from public.operations_reports
       ${whereClause}
       order by report_date desc, created_at desc
       limit ${limitParam}`,
      values,
    );

    for (const row of rows) {
      try {
        mapped.push(mapOperationsReportRow(row));
      } catch (error) {
        console.error("Skipping invalid report row during export", {
          id: row.id,
          reportNumber: row.report_number,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }

  if (options?.includeLegacyWaste) {
    const wasteResult = await listWasteReports();
    if (wasteResult.error || !wasteResult.reports) {
      throw new Error("Data laporan barang bekas gagal dimuat dari PostgreSQL.");
    }
    for (const report of wasteResult.reports) {
      if (params.reportId && report.id !== params.reportId) continue;
      if (params.dateFrom && report.reportDate < params.dateFrom) continue;
      if (params.dateTo && report.reportDate > params.dateTo) continue;
      if (params.division && report.divisionId !== params.division) continue;
      if (params.status && report.status !== params.status) continue;
      if (params.slug && report.reportTypeSlug !== params.slug) continue;
      mapped.push(report);
    }
  }

  const queryText = params.search?.toLocaleLowerCase() ?? "";
  const filtered = mapped
    .filter((report) => {
      if (params.module === "approvals") {
        if (
          !["submitted", "under_review", "approved", "revision_requested"].includes(
            report.status,
          )
        ) {
          return false;
        }
        if (params.approvalTab === "pending") {
          if (report.status !== "submitted" && report.status !== "under_review") {
            return false;
          }
        } else if (
          params.approvalTab === "approved" &&
          report.status !== "approved"
        ) {
          return false;
        } else if (
          params.approvalTab === "revision_requested" &&
          report.status !== "revision_requested"
        ) {
          return false;
        }
      }

      if (params.itemType && report.materials) {
        if (!report.materials.some((item) => item.itemName === params.itemType)) {
          return false;
        }
      }

      if (!queryText) return true;
      return (
        report.reportName.toLocaleLowerCase().includes(queryText) ||
        report.reportNumber.toLocaleLowerCase().includes(queryText) ||
        report.submittedBy.toLocaleLowerCase().includes(queryText) ||
        report.department.toLocaleLowerCase().includes(queryText) ||
        (report.notes?.toLocaleLowerCase().includes(queryText) ?? false)
      );
    })
    .sort((a, b) => {
      const dateCmp = b.reportDate.localeCompare(a.reportDate);
      return dateCmp !== 0 ? dateCmp : b.createdAt.localeCompare(a.createdAt);
    });

  if (filtered.length > MAX_EXPORT_ROWS) {
    throw new ExportLimitExceededError(MAX_EXPORT_ROWS);
  }

  return filtered;
}

function buildGenericReportSummarySheet(
  name: string,
  reports: OperationsReport[],
): ExportSheetDefinition {
  return {
    name,
    columns: [
      { key: "reportNumber", header: "No. Laporan", width: 24 },
      { key: "reportDate", header: "Tanggal Laporan", type: "date", width: 16 },
      { key: "reportName", header: "Nama Laporan", width: 32 },
      { key: "division", header: "Divisi", width: 15 },
      { key: "department", header: "Bagian", width: 15 },
      { key: "submittedBy", header: "Pegawai Pelapor", width: 22 },
      { key: "status", header: "Status", width: 16 },
      { key: "createdAt", header: "Waktu Dibuat", type: "datetime", width: 20 },
      { key: "notes", header: "Catatan", width: 32 },
    ],
    rows: reports.map((report) => ({
      reportNumber: report.reportNumber,
      reportDate: formatIdDate(report.reportDate),
      reportName: report.reportName,
      division: divisionName[report.divisionId] ?? report.divisionId,
      department: report.department,
      submittedBy: report.submittedBy,
      status: formatReportStatusLabel(report.status),
      createdAt: formatIdDateTime(report.createdAt),
      notes: report.notes ?? "",
    })),
  };
}

function buildSaguSheets(reports: OperationsReport[]): ExportSheetDefinition[] {
  const summaryRows: Record<string, ExportCellValue>[] = [];
  const itemRows: Record<string, ExportCellValue>[] = [];
  const counterRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const sagu = report.saguProduction;
    const totalRoll = sagu
      ? sagu.rollEntries?.length
        ? sumNullable(sagu.rollEntries.map((e) => e.rollCount))
        : sumNullable(sagu.rollCounts)
      : 0;
    const totalRollKg = sagu
      ? sagu.rollEntries?.length
        ? sumNullable(sagu.rollEntries.map((e) => e.kilograms))
        : sumNullable(sagu.rollWeightsKg ?? [])
      : 0;
    const totalDus = sagu ? sumNullable(sagu.products.map((p) => p.dus)) : 0;
    const totalMaterialKg = sagu
      ? sumNullable(sagu.rawMaterials.map((m) => m.kilograms))
      : 0;
    const totalMaterialSacks = sagu
      ? sumNullable(sagu.rawMaterials.map((m) => m.sacks))
      : 0;

    summaryRows.push({
      reportNumber: report.reportNumber,
      reportDate: formatIdDate(report.reportDate),
      submittedBy: report.submittedBy,
      responsibleName: sagu?.responsibleName ?? "",
      operators: sagu?.operatorNames.join(", ") ?? "",
      technicians: sagu?.technicianNames.join(", ") ?? "",
      staff: sagu?.productionStaffNames.join(", ") ?? "",
      totalRoll,
      totalRollKg,
      totalDus,
      totalMaterialKg,
      totalMaterialSacks,
      status: formatReportStatusLabel(report.status),
      notes: report.notes ?? "",
    });

    if (sagu) {
      for (const product of sagu.products) {
        if (product.dus === null) continue;
        itemRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          category: "Hasil Produksi",
          itemName: product.productType,
          dus: product.dus,
          kilograms: null,
          sacks: null,
        });
      }
      for (const material of sagu.rawMaterials) {
        if (material.kilograms === null && material.sacks === null) continue;
        itemRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          category: "Bahan Baku",
          itemName: material.materialType,
          dus: null,
          kilograms: material.kilograms,
          sacks: material.sacks,
        });
      }
      for (const counter of sagu.machineCounters) {
        counterRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          machine: counter.machineNumber ? `M${counter.machineNumber}` : "—",
          counter: counter.counter,
          machineStatus: counter.isError ? "Error" : "Normal",
        });
      }
    }
  }

  return [
    {
      name: "Ringkasan Sagu",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "responsibleName", header: "Penanggung Jawab", width: 20 },
        { key: "operators", header: "Operator Mesin", width: 24 },
        { key: "technicians", header: "Teknisi", width: 22 },
        { key: "staff", header: "Staf Produksi", width: 28 },
        { key: "totalRoll", header: "Total Roll", type: "integer", width: 13 },
        { key: "totalRollKg", header: "Berat Roll (Kg)", type: "decimal", width: 15 },
        { key: "totalDus", header: "Total Hasil (Dus)", type: "integer", width: 16 },
        { key: "totalMaterialKg", header: "Bahan Baku (Kg)", type: "decimal", width: 16 },
        { key: "totalMaterialSacks", header: "Bahan Baku (Karung)", type: "integer", width: 18 },
        { key: "status", header: "Status", width: 15 },
        { key: "notes", header: "Catatan", width: 28 },
      ],
      rows: summaryRows,
      totalsRow: buildTotalsRow(summaryRows, "reportNumber", [
        "totalRoll",
        "totalRollKg",
        "totalDus",
        "totalMaterialKg",
        "totalMaterialSacks",
      ]),
    },
    {
      name: "Produk & Bahan Baku",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "category", header: "Kategori", width: 16 },
        { key: "itemName", header: "Nama Produk / Bahan", width: 28 },
        { key: "dus", header: "Qty (Dus)", type: "integer", width: 13 },
        { key: "kilograms", header: "Qty (Kg)", type: "decimal", width: 13 },
        { key: "sacks", header: "Qty (Karung)", type: "integer", width: 14 },
      ],
      rows: itemRows,
    },
    {
      name: "Counter Mesin",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "machine", header: "Mesin", width: 12 },
        { key: "counter", header: "Nilai Counter", type: "integer", width: 16 },
        { key: "machineStatus", header: "Status Mesin", width: 14 },
      ],
      rows: counterRows,
    },
  ];
}

function buildCinnamonSheets(reports: OperationsReport[]): ExportSheetDefinition[] {
  const summaryRows: Record<string, ExportCellValue>[] = [];
  const itemRows: Record<string, ExportCellValue>[] = [];
  const counterRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const cm = report.cinnamonProduction;
    const totalRoll = cm ? sumNullable(cm.rollCounts) : 0;
    const totalRollKg = cm ? sumNullable(cm.rollWeightsKg ?? []) : 0;
    const totalDus = cm ? sumNullable(cm.products.map((p) => p.dus)) : 0;
    const totalMaterialKg = cm
      ? sumNullable(cm.rawMaterials.map((m) => m.kilograms))
      : 0;

    summaryRows.push({
      reportNumber: report.reportNumber,
      reportDate: formatIdDate(report.reportDate),
      submittedBy: report.submittedBy,
      operators: cm?.operatorNames.join(", ") ?? "",
      technicians: cm?.technicianNames.join(", ") ?? "",
      staff: cm?.productionStaffNames.join(", ") ?? "",
      totalRoll,
      totalRollKg,
      totalDus,
      totalMaterialKg,
      status: formatReportStatusLabel(report.status),
      notes: report.notes ?? "",
    });

    if (cm) {
      for (const product of cm.products) {
        if (product.dus === null) continue;
        itemRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          category: "Hasil Produksi",
          itemName: product.productType,
          dus: product.dus,
          kilograms: null,
        });
      }
      for (const material of cm.rawMaterials) {
        if (material.kilograms === null) continue;
        itemRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          category: "Bahan Baku",
          itemName: material.materialType,
          dus: null,
          kilograms: material.kilograms,
        });
      }
      for (const counter of cm.machineCounters) {
        counterRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          machine: counter.machineNumber ? `M${counter.machineNumber}` : "—",
          counter: counter.counter,
          machineStatus: counter.isError ? "Error" : "Normal",
        });
      }
    }
  }

  return [
    {
      name: "Ringkasan Kayu Manis",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "operators", header: "Operator Mesin", width: 24 },
        { key: "technicians", header: "Teknisi", width: 22 },
        { key: "staff", header: "Staf Produksi", width: 28 },
        { key: "totalRoll", header: "Total Roll", type: "integer", width: 13 },
        { key: "totalRollKg", header: "Berat Roll (Kg)", type: "decimal", width: 16 },
        { key: "totalDus", header: "Total Hasil (Dus)", type: "integer", width: 16 },
        { key: "totalMaterialKg", header: "Bahan Baku (Kg)", type: "decimal", width: 16 },
        { key: "status", header: "Status", width: 15 },
        { key: "notes", header: "Catatan", width: 28 },
      ],
      rows: summaryRows,
      totalsRow: buildTotalsRow(summaryRows, "reportNumber", [
        "totalRoll",
        "totalRollKg",
        "totalDus",
        "totalMaterialKg",
      ]),
    },
    {
      name: "Produk & Bahan Baku",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "category", header: "Kategori", width: 16 },
        { key: "itemName", header: "Nama Produk / Bahan", width: 28 },
        { key: "dus", header: "Qty (Dus)", type: "integer", width: 13 },
        { key: "kilograms", header: "Qty (Kg)", type: "decimal", width: 13 },
      ],
      rows: itemRows,
    },
    {
      name: "Counter Mesin",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "machine", header: "Mesin", width: 12 },
        { key: "counter", header: "Nilai Counter", type: "integer", width: 16 },
        { key: "machineStatus", header: "Status Mesin", width: 14 },
      ],
      rows: counterRows,
    },
  ];
}

function buildMaizenaSheets(reports: OperationsReport[]): ExportSheetDefinition[] {
  const summaryRows: Record<string, ExportCellValue>[] = [];
  const itemRows: Record<string, ExportCellValue>[] = [];
  const counterRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const mz = report.maizenaProduction;
    const activeMzProducts =
      mz?.selectedProductTypes && mz.selectedProductTypes.length > 0
        ? mz.products.filter((p) =>
            mz.selectedProductTypes!.includes(p.productType),
          )
        : (mz?.products ?? []);
    const totalKg = sumNullable(activeMzProducts.map((p) => p.kilograms));
    const totalDus = sumNullable(activeMzProducts.map((p) => p.dus));
    const totalMatKg = mz ? sumNullable(mz.rawMaterials.map((m) => m.kilograms)) : 0;
    const totalMatSacks = mz ? sumNullable(mz.rawMaterials.map((m) => m.sacks)) : 0;
    const maizenaRollKg = mz
      ? mz.rollEntries?.length
        ? sumNullable(mz.rollEntries.map((e) => e.kilograms))
        : (mz.maizenaRollKilograms ?? null)
      : null;

    summaryRows.push({
      reportNumber: report.reportNumber,
      reportDate: formatIdDate(report.reportDate),
      submittedBy: report.submittedBy,
      variants: mz?.selectedProductTypes?.join(", ") ?? "",
      operatorName: mz?.operatorName ?? "",
      technicianName: mz?.technicianName ?? "",
      staff: mz?.productionStaffNames.join(", ") ?? "",
      maizenaRoll: mz?.maizenaRoll ?? null,
      maizenaRollKg,
      totalKg,
      totalDus,
      totalMatKg,
      totalMatSacks,
      status: formatReportStatusLabel(report.status),
      notes: report.notes ?? "",
    });

    if (mz) {
      for (const product of activeMzProducts) {
        if (product.kilograms === null && product.dus === null) continue;
        itemRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          category: "Hasil Produksi",
          itemName: product.productType,
          kilograms: product.kilograms,
          dus: product.dus,
          sacks: null,
        });
      }
      for (const material of mz.rawMaterials) {
        if (material.kilograms === null && material.sacks === null) continue;
        itemRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          category: "Bahan Baku",
          itemName: material.materialType,
          kilograms: material.kilograms,
          dus: null,
          sacks: material.sacks,
        });
      }
      for (const counter of mz.machineCounters) {
        counterRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          machine: counter.machineNumber ? `M${counter.machineNumber}` : "—",
          counter: counter.counter,
          machineStatus: counter.isError ? "Error" : "Normal",
        });
      }
    }
  }

  return [
    {
      name: "Ringkasan Maizena RK",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "variants", header: "Varian", width: 28 },
        { key: "operatorName", header: "Operator Mesin", width: 22 },
        { key: "technicianName", header: "Teknisi", width: 22 },
        { key: "staff", header: "Staf Produksi", width: 28 },
        { key: "maizenaRoll", header: "Jumlah Roll", type: "integer", width: 14 },
        { key: "maizenaRollKg", header: "Berat Roll (Kg)", type: "decimal", width: 15 },
        { key: "totalKg", header: "Total Hasil (Kg)", type: "decimal", width: 16 },
        { key: "totalDus", header: "Total Hasil (Dus)", type: "integer", width: 16 },
        { key: "totalMatKg", header: "Bahan Baku (Kg)", type: "decimal", width: 16 },
        { key: "totalMatSacks", header: "Bahan Baku (Karung)", type: "integer", width: 18 },
        { key: "status", header: "Status", width: 15 },
        { key: "notes", header: "Catatan", width: 28 },
      ],
      rows: summaryRows,
      totalsRow: buildTotalsRow(summaryRows, "reportNumber", [
        "maizenaRoll",
        "maizenaRollKg",
        "totalKg",
        "totalDus",
        "totalMatKg",
        "totalMatSacks",
      ]),
    },
    {
      name: "Produk & Bahan Baku",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "category", header: "Kategori", width: 16 },
        { key: "itemName", header: "Nama Produk / Bahan", width: 30 },
        { key: "kilograms", header: "Qty (Kg)", type: "decimal", width: 14 },
        { key: "dus", header: "Qty (Dus)", type: "integer", width: 13 },
        { key: "sacks", header: "Qty (Karung)", type: "integer", width: 14 },
      ],
      rows: itemRows,
    },
    {
      name: "Counter Mesin",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "machine", header: "Mesin", width: 12 },
        { key: "counter", header: "Nilai Counter", type: "integer", width: 16 },
        { key: "machineStatus", header: "Status Mesin", width: 14 },
      ],
      rows: counterRows,
    },
  ];
}

function buildTapiokaSheets(reports: OperationsReport[]): ExportSheetDefinition[] {
  const summaryRows: Record<string, ExportCellValue>[] = [];
  const itemRows: Record<string, ExportCellValue>[] = [];
  const counterRows: Record<string, ExportCellValue>[] = [];
  const staffRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const tp = report.tapiocaProduction;
    const totalSacks = tp ? sumNullable(tp.products.map((p) => p.sacks)) : 0;
    const totalKanjiRework = tp?.kanjiReworkProducts?.length
      ? sumNullable(tp.kanjiReworkProducts.map((p) => p.totalResult))
      : 0;
    const totalMatKg = tp ? sumNullable(tp.rawMaterials.map((m) => m.kilograms)) : 0;
    const totalMatSacks = tp ? sumNullable(tp.rawMaterials.map((m) => m.sacks)) : 0;
    const plasticRollCount = tp
      ? tp.plasticRollEntries?.length
        ? sumNullable(tp.plasticRollEntries.map((e) => e.rollCount))
        : (tp.plasticRollCount ?? null)
      : null;

    summaryRows.push({
      reportNumber: report.reportNumber,
      reportDate: formatIdDate(report.reportDate),
      submittedBy: report.submittedBy,
      variants: tp?.selectedProductTypes.join(", ") ?? "",
      operators: tp?.operatorNames.join(", ") ?? "",
      technicians: tp?.technicianNames.join(", ") ?? "",
      totalSacks,
      totalKanjiRework,
      totalMatKg,
      totalMatSacks,
      plasticRollCount,
      plasticRollKilograms: tp?.plasticRollKilograms ?? null,
      rejectSheets: tp?.wasteTotals.rejectSheets ?? null,
      wastePeKg: tp?.wasteTotals.wastePeKg ?? null,
      wasteCoverRollKg: tp?.wasteTotals.wasteCoverRollKg ?? null,
      wasteCardboardRollKg: tp?.wasteTotals.wasteCardboardRollKg ?? null,
      status: formatReportStatusLabel(report.status),
      notes: report.notes ?? "",
    });

    if (tp) {
      for (const product of tp.products) {
        if (product.sacks === null) continue;
        itemRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          category: "Hasil Produksi",
          itemName: product.productType,
          sacks: product.sacks,
          kilograms: null,
        });
      }
      if (tp.kanjiReworkProducts?.length) {
        for (const rework of tp.kanjiReworkProducts) {
          if (rework.totalResult === null) continue;
          itemRows.push({
            reportNumber: report.reportNumber,
            reportDate: formatIdDate(report.reportDate),
            category: "Kanji Perbaikan",
            itemName: rework.productType,
            sacks: rework.totalResult,
            kilograms: null,
          });
        }
      }
      for (const material of tp.rawMaterials) {
        if (material.kilograms === null && material.sacks === null) continue;
        itemRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          category: "Bahan Baku",
          itemName: material.materialType,
          sacks: material.sacks,
          kilograms: material.kilograms,
        });
      }
      for (const counter of tp.machineCounters) {
        counterRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          productType: counter.productType,
          machine: counter.machineNumber ? `M${counter.machineNumber}` : "—",
          counter: counter.counter,
          machineStatus: counter.isError ? "Error" : "Normal",
        });
      }
      for (const assignment of tp.staffAssignments) {
        staffRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          name: assignment.name,
          task: tapiocaTaskLabelMap.get(assignment.task) ?? assignment.task,
          machine: assignment.machineNumber ? `M${assignment.machineNumber}` : "—",
          sewingMachine: assignment.sewingMachineNumber
            ? `MJ${assignment.sewingMachineNumber}`
            : "—",
          color: assignment.color ?? "—",
        });
      }
    }
  }

  return [
    {
      name: "Ringkasan Tapioka",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "variants", header: "Varian Kemasan", width: 32 },
        { key: "operators", header: "Operator", width: 22 },
        { key: "technicians", header: "Teknisi", width: 22 },
        { key: "totalSacks", header: "Hasil (Karung)", type: "integer", width: 15 },
        { key: "totalKanjiRework", header: "Kanji Perbaikan", type: "decimal", width: 16 },
        { key: "totalMatKg", header: "Bahan Baku (Kg)", type: "decimal", width: 16 },
        { key: "totalMatSacks", header: "Bahan Baku (Karung)", type: "integer", width: 18 },
        { key: "plasticRollCount", header: "Jumlah Roll", type: "integer", width: 13 },
        { key: "plasticRollKilograms", header: "Plastik Roll (Kg)", type: "decimal", width: 16 },
        { key: "rejectSheets", header: "Reject (Lembar)", type: "integer", width: 15 },
        { key: "wastePeKg", header: "Waste PE (Kg)", type: "decimal", width: 15 },
        { key: "wasteCoverRollKg", header: "Bungkus Roll (Kg)", type: "decimal", width: 16 },
        { key: "wasteCardboardRollKg", header: "Kones / Kardus (Kg)", type: "decimal", width: 18 },
        { key: "status", header: "Status", width: 15 },
        { key: "notes", header: "Catatan", width: 28 },
      ],
      rows: summaryRows,
      totalsRow: buildTotalsRow(summaryRows, "reportNumber", [
        "totalSacks",
        "totalKanjiRework",
        "totalMatKg",
        "totalMatSacks",
        "plasticRollCount",
        "plasticRollKilograms",
        "rejectSheets",
        "wastePeKg",
        "wasteCoverRollKg",
        "wasteCardboardRollKg",
      ]),
    },
    {
      name: "Produk & Bahan Baku",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "category", header: "Kategori", width: 16 },
        { key: "itemName", header: "Nama Produk / Bahan", width: 28 },
        { key: "sacks", header: "Qty (Karung)", type: "integer", width: 14 },
        { key: "kilograms", header: "Qty (Kg)", type: "decimal", width: 14 },
      ],
      rows: itemRows,
    },
    {
      name: "Counter Mesin",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "productType", header: "Varian", width: 24 },
        { key: "machine", header: "Mesin", width: 12 },
        { key: "counter", header: "Nilai Counter", type: "integer", width: 15 },
        { key: "machineStatus", header: "Status Mesin", width: 14 },
      ],
      rows: counterRows,
    },
    {
      name: "Penugasan Staf",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "name", header: "Nama Staf", width: 22 },
        { key: "task", header: "Tugas", width: 16 },
        { key: "machine", header: "Mesin", width: 12 },
        { key: "sewingMachine", header: "Mesin Jahit", width: 14 },
        { key: "color", header: "Warna", width: 14 },
      ],
      rows: staffRows,
    },
  ];
}

function buildRawMaterialUsageSheets(
  reports: OperationsReport[],
): ExportSheetDefinition[] {
  const detailRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const usage = report.productionMaterialUsage;
    if (!usage) continue;
    const entries =
      usage.variantEntries && usage.variantEntries.length > 0
        ? usage.variantEntries.map((entry) => ({
            variantLabel: entry.variant,
            materials: entry.materials,
          }))
        : [{ variantLabel: "Semua / Legacy", materials: usage.materials }];

    for (const { variantLabel, materials } of entries) {
      for (const mat of materials) {
        for (const machine of mat.machines) {
          const palletTotal = sumNullable(machine.palletQuantities);
          if (
            machine.openingStock === 0 &&
            palletTotal === 0 &&
            machine.used === 0 &&
            machine.remaining === 0
          ) {
            continue;
          }
          detailRows.push({
            reportNumber: report.reportNumber,
            reportDate: formatIdDate(report.reportDate),
            submittedBy: report.submittedBy,
            variant: machine.productVariant ?? variantLabel,
            materialType: mat.materialType,
            machine: `M${machine.machineNumber}`,
            openingStock: machine.openingStock,
            palletTotal,
            used: machine.used,
            remaining: machine.remaining,
            status: formatReportStatusLabel(report.status),
          });
        }
      }
    }
  }

  return [
    buildGenericReportSummarySheet("Ringkasan Laporan", reports),
    {
      name: "Rincian Mesin M1-M13",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "variant", header: "Varian", width: 16 },
        { key: "materialType", header: "Bahan Baku", width: 18 },
        { key: "machine", header: "Mesin", width: 10 },
        { key: "openingStock", header: "Stok Awal", type: "integer", width: 13 },
        { key: "palletTotal", header: "Total Palet", type: "integer", width: 13 },
        { key: "used", header: "Terpakai", type: "integer", width: 13 },
        { key: "remaining", header: "Sisa", type: "integer", width: 13 },
        { key: "status", header: "Status", width: 15 },
      ],
      rows: detailRows,
      totalsRow: buildTotalsRow(detailRows, "reportNumber", [
        "openingStock",
        "palletTotal",
        "used",
        "remaining",
      ]),
    },
  ];
}

function buildWeighingSheets(
  reports: OperationsReport[],
): ExportSheetDefinition[] {
  const detailRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const weighing = report.productionWeighing;
    if (!weighing) continue;
    for (const product of weighing.products) {
      for (const pallet of product.palletRecords) {
        detailRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          submittedBy: report.submittedBy,
          productType: product.productType,
          palletLabel: pallet.palletLabel,
          quantityZak: pallet.quantityZak,
          status: formatReportStatusLabel(report.status),
        });
      }
    }
  }

  return [
    buildGenericReportSummarySheet("Ringkasan Timbangan", reports),
    {
      name: "Rincian Palet",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "productType", header: "Varian Produk", width: 28 },
        { key: "palletLabel", header: "Label Palet", width: 18 },
        { key: "quantityZak", header: "Jumlah (Zak)", type: "integer", width: 14 },
        { key: "status", header: "Status", width: 15 },
      ],
      rows: detailRows,
      totalsRow: buildTotalsRow(detailRows, "reportNumber", ["quantityZak"]),
    },
  ];
}

function buildMachineStockSheets(
  reports: OperationsReport[],
  mode: "thread" | "sack",
): ExportSheetDefinition[] {
  const detailRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const rows = mode === "thread" ? report.machineUsage : report.bagUsage;
    if (!rows) continue;
    for (const row of rows) {
      detailRows.push({
        reportNumber: report.reportNumber,
        reportDate: formatIdDate(report.reportDate),
        submittedBy: report.submittedBy,
        machine: row.variant
          ? `Mesin ${row.machine} (${row.variant})`
          : `Mesin ${row.machine}`,
        ...(mode === "thread"
          ? {
              color:
                "color" in row && typeof row.color === "string"
                  ? row.color
                  : "—",
            }
          : {}),
        openingStock: row.openingStock,
        added: row.added,
        remaining: row.remaining,
        used: row.used,
        shortage: row.shortage ?? 0,
        surplus: row.surplus ?? 0,
        status: formatReportStatusLabel(report.status),
      });
    }
  }

  return [
    buildGenericReportSummarySheet("Ringkasan Laporan", reports),
    {
      name: "Rincian Mesin 1-11",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "machine", header: "Mesin", width: 12 },
        ...(mode === "thread"
          ? [{ key: "color", header: "Warna Benang", width: 15 }]
          : []),
        { key: "openingStock", header: "Stok Awal", type: "integer" as const, width: 13 },
        { key: "added", header: "Tambahan", type: "integer" as const, width: 13 },
        { key: "shortage", header: "Kurang", type: "integer" as const, width: 13 },
        { key: "surplus", header: "Lebih", type: "integer" as const, width: 13 },
        { key: "remaining", header: "Sisa", type: "integer" as const, width: 13 },
        { key: "used", header: "Terpakai", type: "integer" as const, width: 13 },
        { key: "status", header: "Status", width: 15 },
      ],
      rows: detailRows,
      totalsRow: buildTotalsRow(detailRows, "reportNumber", [
        "openingStock",
        "added",
        "shortage",
        "surplus",
        "remaining",
        "used",
      ]),
    },
  ];
}

function buildHandoverSheets(
  reports: OperationsReport[],
): ExportSheetDefinition[] {
  const summaryRows: Record<string, ExportCellValue>[] = [];
  const detailRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const ho = report.productionHandover;
    summaryRows.push({
      reportNumber: report.reportNumber,
      reportDate: formatIdDate(report.reportDate),
      submittedBy: report.submittedBy,
      giver: ho?.giver ?? "",
      receiver: ho?.receiver ?? "",
      columnCount: ho?.quantityColumnCount ?? 0,
      status: formatReportStatusLabel(report.status),
      notes: report.notes ?? "",
    });

    if (ho) {
      for (const item of ho.items) {
        const totalQty = sumNullable(item.quantities);
        if (totalQty === 0 && !item.notes.trim()) continue;
        detailRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          giver: ho.giver,
          receiver: ho.receiver,
          productType: item.productType,
          quantities: item.quantities
            .map((q, idx) => (q !== null ? `K${idx + 1}: ${q}` : null))
            .filter(Boolean)
            .join(", "),
          totalQty,
          notes: item.notes,
        });
      }
    }
  }

  return [
    {
      name: "Ringkasan Serah Terima",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "giver", header: "Pemberi", width: 20 },
        { key: "receiver", header: "Penerima", width: 20 },
        { key: "columnCount", header: "Jumlah Sesi", type: "integer", width: 14 },
        { key: "status", header: "Status", width: 15 },
        { key: "notes", header: "Catatan", width: 28 },
      ],
      rows: summaryRows,
    },
    {
      name: "Rincian Item",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "giver", header: "Pemberi", width: 18 },
        { key: "receiver", header: "Penerima", width: 18 },
        { key: "productType", header: "Jenis Produk", width: 22 },
        { key: "quantities", header: "Rincian per Sesi", width: 26 },
        { key: "totalQty", header: "Total Qty", type: "number", width: 14 },
        { key: "notes", header: "Keterangan", width: 26 },
      ],
      rows: detailRows,
      totalsRow: buildTotalsRow(detailRows, "reportNumber", ["totalQty"]),
    },
  ];
}

function buildKanjiReworkSheets(
  reports: OperationsReport[],
): ExportSheetDefinition[] {
  const summaryRows: Record<string, ExportCellValue>[] = [];
  const detailRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const kr = report.kanjiReworkHandover;
    summaryRows.push({
      reportNumber: report.reportNumber,
      reportDate: formatIdDate(report.reportDate),
      submittedBy: report.submittedBy,
      giver: kr?.giver ?? "",
      receiver: kr?.receiver ?? "",
      confirmed: kr?.receiverConfirmed ?? false,
      itemCount: kr?.items.length ?? 0,
      status: formatReportStatusLabel(report.status),
      notes: kr?.notes ?? report.notes ?? "",
    });

    if (kr) {
      for (const item of kr.items) {
        detailRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          giver: kr.giver,
          receiver: kr.receiver,
          itemName: item.itemName,
          quantity: item.quantity,
          quantityUnit: item.quantityUnit,
          notes: item.notes,
        });
      }
    }
  }

  return [
    {
      name: "Ringkasan Kanji",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "giver", header: "Pemberi", width: 20 },
        { key: "receiver", header: "Penerima", width: 20 },
        { key: "confirmed", header: "Konfirmasi Penerima", width: 20 },
        { key: "itemCount", header: "Jumlah Item", type: "integer", width: 14 },
        { key: "status", header: "Status", width: 15 },
        { key: "notes", header: "Catatan", width: 28 },
      ],
      rows: summaryRows,
    },
    {
      name: "Rincian Item Kanji",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "giver", header: "Pemberi", width: 18 },
        { key: "receiver", header: "Penerima", width: 18 },
        { key: "itemName", header: "Nama Item", width: 26 },
        { key: "quantity", header: "Jumlah", type: "number", width: 13 },
        { key: "quantityUnit", header: "Satuan", width: 12 },
        { key: "notes", header: "Catatan", width: 26 },
      ],
      rows: detailRows,
    },
  ];
}

function buildSiftingSheets(
  reports: OperationsReport[],
): ExportSheetDefinition[] {
  const summaryRows: Record<string, ExportCellValue>[] = [];
  const detailRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    const sifting = report.siftingReport;
    const totalKanjiSacks = sifting
      ? sifting.items.reduce((sum, item) => sum + item.kanjiSacks, 0)
      : 0;
    const totalOutputZak = sifting
      ? sifting.items
          .filter((item) => item.outputUnit === "zak")
          .reduce((sum, item) => sum + item.siftedOutput, 0)
      : 0;
    const totalOutputDus = sifting
      ? sifting.items
          .filter((item) => item.outputUnit === "dus")
          .reduce((sum, item) => sum + item.siftedOutput, 0)
      : 0;

    summaryRows.push({
      reportNumber: report.reportNumber,
      reportDate: formatIdDate(report.reportDate),
      submittedBy: report.submittedBy,
      staffNames: sifting?.staffNames.join(", ") ?? "—",
      itemCount: sifting?.items.length ?? 0,
      totalKanjiSacks,
      totalOutputZak,
      totalOutputDus,
      status: formatReportStatusLabel(report.status),
      notes: sifting?.notes ?? report.notes ?? "",
    });

    if (sifting) {
      for (const item of sifting.items) {
        detailRows.push({
          reportNumber: report.reportNumber,
          reportDate: formatIdDate(report.reportDate),
          staffNames: sifting.staffNames.join(", "),
          brand: item.brand,
          kanjiSacks: item.kanjiSacks,
          outputBrand: item.outputBrand,
          siftedOutput: item.siftedOutput,
          outputUnit: item.outputUnit,
          notes: item.notes,
        });
      }
    }
  }

  const hasLegacyBrandOrKanji = reports.some((report) =>
    report.siftingReport?.items.some(
      (item) => item.brand.trim() !== "" || item.kanjiSacks > 0,
    ),
  );

  return [
    {
      name: "Ringkasan Ayakan",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "submittedBy", header: "Pelapor", width: 20 },
        { key: "staffNames", header: "Staff Bagian Ayakan", width: 30 },
        { key: "itemCount", header: "Jumlah Baris", type: "integer", width: 14 },
        ...(hasLegacyBrandOrKanji
          ? [
              {
                key: "totalKanjiSacks",
                header: "Total Kanji (Zak)",
                type: "number" as const,
                width: 18,
              },
            ]
          : []),
        { key: "totalOutputZak", header: "Hasil Ayakan (Zak)", type: "number", width: 18 },
        { key: "totalOutputDus", header: "Hasil Ayakan (Dus)", type: "number", width: 18 },
        { key: "status", header: "Status", width: 15 },
        { key: "notes", header: "Catatan", width: 28 },
      ],
      rows: summaryRows,
      totalsRow: buildTotalsRow(summaryRows, "reportNumber", [
        "itemCount",
        ...(hasLegacyBrandOrKanji ? ["totalKanjiSacks"] : []),
        "totalOutputZak",
        "totalOutputDus",
      ]),
    },
    {
      name: "Rincian Hasil Ayakan",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "staffNames", header: "Staff Bagian Ayakan", width: 28 },
        ...(hasLegacyBrandOrKanji
          ? [
              { key: "brand", header: "Merek", width: 20 },
              {
                key: "kanjiSacks",
                header: "Kanji / Zak",
                type: "number" as const,
                width: 14,
              },
            ]
          : []),
        { key: "outputBrand", header: "Jenis", width: 18 },
        { key: "siftedOutput", header: "Hasil", type: "number", width: 15 },
        { key: "outputUnit", header: "Satuan", width: 10 },
        { key: "notes", header: "Keterangan", width: 26 },
      ],
      rows: detailRows,
      totalsRow: buildTotalsRow(
        detailRows,
        hasLegacyBrandOrKanji ? "brand" : "outputBrand",
        [...(hasLegacyBrandOrKanji ? ["kanjiSacks"] : []), "siftedOutput"],
      ),
    },
  ];
}

function buildWasteMaterialSheets(
  reports: OperationsReport[],
  itemTypeFilter?: string,
): ExportSheetDefinition[] {
  const detailRows: Record<string, ExportCellValue>[] = [];

  for (const report of reports) {
    for (const item of report.materials ?? []) {
      if (itemTypeFilter && item.itemName !== itemTypeFilter) continue;
      detailRows.push({
        reportNumber: report.reportNumber,
        reportDate: formatIdDate(report.reportDate),
        department: report.department,
        submittedBy: report.submittedBy,
        itemName: item.itemName,
        quantity: item.quantity,
        quantityUnit: item.quantityUnit,
        weightKg: item.weightKg ?? null,
        status: formatReportStatusLabel(report.status),
        notes: report.notes ?? "",
      });
    }
  }

  return [
    {
      name: "Rincian Barang Bekas",
      columns: [
        { key: "reportNumber", header: "No. Laporan", width: 24 },
        { key: "reportDate", header: "Tanggal", type: "date", width: 15 },
        { key: "department", header: "Bagian", width: 15 },
        { key: "submittedBy", header: "Petugas", width: 20 },
        { key: "itemName", header: "Jenis Barang Bekas", width: 24 },
        { key: "quantity", header: "Jumlah", type: "decimal", width: 13 },
        { key: "quantityUnit", header: "Satuan", width: 11 },
        { key: "weightKg", header: "Berat (Kg)", type: "decimal", width: 13 },
        { key: "status", header: "Status", width: 15 },
        { key: "notes", header: "Catatan", width: 28 },
      ],
      rows: detailRows,
      totalsRow: buildTotalsRow(detailRows, "reportNumber", [
        "quantity",
        "weightKg",
      ]),
    },
    buildGenericReportSummarySheet("Ringkasan Laporan", reports),
  ];
}

async function buildAttendanceSheets(
  params: ParsedExportParams,
): Promise<ExportSheetDefinition[]> {
  const conditions: string[] = [];
  const values: unknown[] = [];
  const pushParam = (val: unknown) => {
    values.push(val);
    return `$${values.length}`;
  };

  if (params.dateFrom) {
    conditions.push(`work_date >= ${pushParam(params.dateFrom)}::date`);
  }
  if (params.dateTo) {
    conditions.push(`work_date <= ${pushParam(params.dateTo)}::date`);
  }
  if (params.division) {
    conditions.push(`division_id = ${pushParam(params.division)}`);
  }
  if (params.productionType) {
    conditions.push(`production_type_id = ${pushParam(params.productionType)}`);
  }

  const whereClause =
    conditions.length > 0 ? `where ${conditions.join(" and ")}` : "";
  const limitParam = pushParam(MAX_EXPORT_ROWS + 1);

  const [attendanceRes, employeeRes] = await Promise.all([
    query<AttendanceRow>(
      `select * from public.operations_attendance_records
       ${whereClause}
       order by work_date desc, scanned_at desc
       limit ${limitParam}`,
      values,
    ),
    query<EmployeeRow>("select * from public.operations_employees"),
  ]);

  const employeeMap = new Map<string, Employee>(
    employeeRes.rows.map((row) => {
      const emp = mapEmployeeRow(row);
      return [emp.id, emp];
    }),
  );

  const queryText = params.search?.toLocaleLowerCase() ?? "";
  const records: AttendanceRecord[] = attendanceRes.rows
    .map(mapAttendanceRow)
    .filter((record) => {
      const present = isAttendancePresent(record);
      if (params.attendanceStatus === "present" && !present) return false;
      if (params.attendanceStatus === "absent" && present) return false;

      if (!queryText) return true;
      const emp = employeeMap.get(record.employeeId);
      const divLabel = divisionName[record.divisionId] ?? record.divisionId;
      const lineCode = getAttendanceUnitShortCode(record);
      const lineLabel = record.productionTypeId
        ? (productionTypeLabelMap.get(record.productionTypeId) ?? "")
        : (getOperationalTerminalLabel(record.terminalId) ?? "");
      const roleLabel = record.attendanceRole
        ? (attendanceRoleLabelMap.get(record.attendanceRole) ?? "")
        : "";
      const remark = getAttendanceRemarkInfo(record);

      const haystack = [
        emp?.name ?? "",
        record.employeeId,
        divLabel,
        lineCode,
        lineLabel,
        roleLabel,
        record.terminalId ?? "",
        present ? "hadir" : "tidak hadir",
        remark.label,
        remark.detail ?? "",
      ]
        .join(" ")
        .toLocaleLowerCase();

      return haystack.includes(queryText);
    });

  if (records.length > MAX_EXPORT_ROWS) {
    throw new ExportLimitExceededError(MAX_EXPORT_ROWS);
  }

  const divisionSummary = new Map<
    string,
    { division: string; total: number; present: number; absent: number; incomplete: number }
  >();

  const isDivisionOrLineFiltered = Boolean(
    params.division || params.productionType,
  );
  let morningContextRecords: AttendanceRecord[] | undefined;
  if (isDivisionOrLineFiltered && records.length > 0) {
    const morningConditions: string[] = [
      "division_id = 'operations'",
      "method = 'barcode'",
    ];
    const morningValues: unknown[] = [];
    if (params.dateFrom) {
      morningValues.push(params.dateFrom);
      morningConditions.push(`work_date >= $${morningValues.length}::date`);
    }
    if (params.dateTo) {
      morningValues.push(params.dateTo);
      morningConditions.push(`work_date <= $${morningValues.length}::date`);
    }
    const morningRes = await query<AttendanceRow>(
      `select * from public.operations_attendance_records
       where ${morningConditions.join(" and ")}
       order by work_date desc, scanned_at asc`,
      morningValues,
    );
    morningContextRecords = [...records, ...morningRes.rows.map(mapAttendanceRow)];
  }

  const dailySummaries = buildDailyEmployeeAttendanceSummaries(
    records,
    morningContextRecords,
  );
  const dailySummaryByKey = new Map(
    dailySummaries.map((item) => [item.key, item]),
  );

  const detailRows: Record<string, ExportCellValue>[] = records.map((record) => {
    const emp = employeeMap.get(record.employeeId);
    const divLabel = divisionName[record.divisionId] ?? record.divisionId;
    const lineCode = getAttendanceUnitShortCode(record);
    const lineLabel = record.productionTypeId
      ? (productionTypeLabelMap.get(record.productionTypeId) ?? record.productionTypeId)
      : (getOperationalTerminalLabel(record.terminalId) ?? "—");
    const roleLabel = record.attendanceRole
      ? (attendanceRoleLabelMap.get(record.attendanceRole) ?? record.attendanceRole)
      : "—";
    const present = isAttendancePresent(record);
    const remark = getAttendanceRemarkInfo(record);
    const checkInAt = getAttendanceCheckInAt(record);
    const durationMinutes = present ? getAttendanceDurationMinutes(record) : null;
    const daily = dailySummaryByKey.get(`${record.employeeId}::${record.workDate}`);
    const isContinuation = isContinuationAttendanceNote(record.notes);
    const isFirstSession =
      !isContinuation && daily?.segments[0]?.record.id === record.id;
    const punctualityText = !present
      ? "—"
      : isContinuation
        ? "Lanjutan / Dari Absensi Awal"
        : isFirstSession && daily?.punctuality
          ? daily.punctuality.label
          : "Pindah Lini / Lanjutan";

    const bucket = divisionSummary.get(record.divisionId) ?? {
      division: divLabel,
      total: 0,
      present: 0,
      absent: 0,
      incomplete: 0,
    };
    bucket.total += 1;
    if (present) {
      bucket.present += 1;
      if (
        (record.divisionId === "production" ||
          record.divisionId === "operations") &&
        !record.checkOutAt
      ) {
        bucket.incomplete += 1;
      }
    } else {
      bucket.absent += 1;
    }
    divisionSummary.set(record.divisionId, bucket);

    return {
      workDate: formatIdDate(record.workDate),
      employeeId: record.employeeId,
      employeeName: emp?.name ?? "Pegawai tidak dikenal",
      division: divLabel,
      lineCode,
      productionLine: lineLabel,
      terminalId: record.terminalId ?? "—",
      category: roleLabel,
      checkIn: present ? formatIdClock(checkInAt) : "—",
      checkOut: present && record.checkOutAt ? formatIdClock(record.checkOutAt) : "—",
      durationMinutes: durationMinutes ?? null,
      durationText: durationMinutes !== null ? formatWorkDuration(durationMinutes) : "—",
      punctuality: punctualityText,
      presenceStatus: present ? "Hadir" : "Tidak Hadir",
      remark: remark.label,
      notes: remark.detail ?? "",
      method: record.method === "manual" ? "Manual" : "Barcode",
    };
  });

  const routeRows: Record<string, ExportCellValue>[] = dailySummaries.map(
    (summary) => {
      const emp = employeeMap.get(summary.employeeId);
      return {
        workDate: formatIdDate(summary.workDate),
        employeeId: summary.employeeId,
        employeeName: emp?.name ?? "Pegawai tidak dikenal",
        routeShort: summary.routeShort,
        routeDetailed: summary.routeDetailed,
        transferCount: summary.transferCount,
        firstCheckIn: summary.present ? formatIdClock(summary.firstCheckInAt) : "—",
        lastCheckOut:
          summary.present && summary.lastCheckOutAt
            ? formatIdClock(summary.lastCheckOutAt)
            : summary.hasOpenProductionSession
              ? "Belum Pulang"
              : "—",
        totalDurationText:
          summary.totalDurationMinutes !== null
            ? formatWorkDuration(summary.totalDurationMinutes)
            : "—",
        punctuality: summary.punctuality?.label ?? "—",
        checkOutTiming: summary.checkOutTiming?.label ?? (summary.hasOpenProductionSession ? "Aktif" : "—"),
      };
    },
  );

  return [
    {
      name: "Rincian Absensi",
      columns: [
        { key: "workDate", header: "Tanggal Kerja", type: "date", width: 15 },
        { key: "employeeId", header: "ID Pegawai", width: 14 },
        { key: "employeeName", header: "Nama Pegawai", width: 24 },
        { key: "division", header: "Divisi", width: 14 },
        { key: "lineCode", header: "Kode", width: 10 },
        { key: "productionLine", header: "Lini / Unit Kerja", width: 22 },
        { key: "terminalId", header: "Terminal", width: 20 },
        { key: "category", header: "Kategori Pekerjaan", width: 18 },
        { key: "checkIn", header: "Jam Masuk", width: 12 },
        { key: "checkOut", header: "Jam Pulang", width: 12 },
        { key: "durationMinutes", header: "Durasi (Menit)", type: "integer", width: 14 },
        { key: "durationText", header: "Durasi Kerja", width: 18 },
        { key: "punctuality", header: "Ketepatan (08:15)", width: 22 },
        { key: "presenceStatus", header: "Status", width: 14 },
        { key: "remark", header: "Keterangan", width: 16 },
        { key: "notes", header: "Catatan", width: 28 },
        { key: "method", header: "Metode", width: 12 },
      ],
      rows: detailRows,
    },
    {
      name: "Alur Perpindahan Harian",
      columns: [
        { key: "workDate", header: "Tanggal Kerja", type: "date", width: 15 },
        { key: "employeeId", header: "ID Pegawai", width: 14 },
        { key: "employeeName", header: "Nama Pegawai", width: 24 },
        { key: "routeShort", header: "Kode Alur", width: 22 },
        { key: "routeDetailed", header: "Alur & Jam Perpindahan", width: 46 },
        { key: "transferCount", header: "Jumlah Pindah", type: "integer", width: 14 },
        { key: "firstCheckIn", header: "Masuk Pertama", width: 14 },
        { key: "lastCheckOut", header: "Pulang Terakhir", width: 15 },
        { key: "totalDurationText", header: "Total Durasi", width: 18 },
        { key: "punctuality", header: "Ketepatan Masuk", width: 22 },
        { key: "checkOutTiming", header: "Status Pulang (17:00)", width: 22 },
      ],
      rows: routeRows,
    },
    {
      name: "Rekap per Divisi",
      columns: [
        { key: "division", header: "Divisi", width: 20 },
        { key: "total", header: "Total Catatan", type: "integer", width: 15 },
        { key: "present", header: "Hadir", type: "integer", width: 13 },
        { key: "absent", header: "Tidak Hadir", type: "integer", width: 14 },
        { key: "incomplete", header: "Belum Pulang", type: "integer", width: 16 },
      ],
      rows: Array.from(divisionSummary.values()),
      totalsRow: buildTotalsRow(
        Array.from(divisionSummary.values()),
        "division",
        ["total", "present", "absent", "incomplete"],
      ),
    },
  ];
}

export async function buildExportWorkbookPayload(
  params: ParsedExportParams,
  exportedByLabel: string,
  now = new Date(),
): Promise<ExportWorkbookPayload> {
  const config = exportModuleRegistry[params.module];
  let sheets: ExportSheetDefinition[];
  let detailReports: OperationsReport[] = [];

  switch (params.module) {
    case "attendance":
      sheets = await buildAttendanceSheets(params);
      break;
    case "production-sagu": {
      const reports = await fetchOperationsReports(params, {
        productionTypeIds: ["sagu"],
      });
      detailReports = reports;
      sheets = buildSaguSheets(reports);
      break;
    }
    case "production-kayu-manis": {
      const reports = await fetchOperationsReports(params, {
        productionTypeIds: ["kayu-manis"],
      });
      detailReports = reports;
      sheets = buildCinnamonSheets(reports);
      break;
    }
    case "production-maizena": {
      const reports = await fetchOperationsReports(params, {
        productionTypeIds: ["maizena-rk", "maizena"],
      });
      detailReports = reports;
      sheets = buildMaizenaSheets(reports);
      break;
    }
    case "production-tapioka": {
      const reports = await fetchOperationsReports(params, {
        productionTypeIds: [
          "tapioka-1kg",
          "tapioka-200gr",
          "tapioka-500gr",
          "tapioka-2kg",
        ],
      });
      detailReports = reports;
      sheets = buildTapiokaSheets(reports);
      break;
    }
    case "raw-material-usage": {
      const reports = await fetchOperationsReports(params, {
        reportTypeSlug: "pemakaian-bahan-baku-produksi",
      });
      detailReports = reports;
      sheets = buildRawMaterialUsageSheets(reports);
      break;
    }
    case "production-weighing": {
      const reports = await fetchOperationsReports(params, {
        reportTypeSlug: "timbangan-hasil-produksi",
      });
      detailReports = reports;
      sheets = buildWeighingSheets(reports);
      break;
    }
    case "sifting-report": {
      const reports = await fetchOperationsReports(params, {
        reportTypeSlug: "laporan-ayakan",
      });
      detailReports = reports;
      sheets = buildSiftingSheets(reports);
      break;
    }
    case "thread-usage": {
      const reports = await fetchOperationsReports(params, {
        reportTypeSlug: "pemakaian-benang",
      });
      detailReports = reports;
      sheets = buildMachineStockSheets(reports, "thread");
      break;
    }
    case "sack-usage": {
      const reports = await fetchOperationsReports(params, {
        reportTypeSlug: "pemakaian-karung",
      });
      detailReports = reports;
      sheets = buildMachineStockSheets(reports, "sack");
      break;
    }
    case "production-handover": {
      const reports = await fetchOperationsReports(params, {
        reportTypeSlug: "serah-terima-hasil-produksi",
      });
      detailReports = reports;
      sheets = buildHandoverSheets(reports);
      break;
    }
    case "kanji-rework": {
      const reports = await fetchOperationsReports(params, {
        reportTypeSlug: "perbaikan-kanji",
      });
      detailReports = reports;
      sheets = buildKanjiReworkSheets(reports);
      break;
    }
    case "waste-materials": {
      const reports = await fetchOperationsReports(params, {
        reportTypeSlug: "laporan-plastik-kardus-bekas",
        includeLegacyWaste: true,
      });
      detailReports = reports;
      sheets = buildWasteMaterialSheets(reports, params.itemType);
      break;
    }
    case "approvals":
    case "all-reports":
    default: {
      const reports = await fetchOperationsReports(params, {
        includeLegacyWaste: true,
      });
      detailReports = reports;
      sheets = [
        buildGenericReportSummarySheet(
          params.module === "approvals" ? "Approval Laporan" : "Rekap Laporan",
          reports,
        ),
      ];
      break;
    }
  }

  const singleReport =
    params.reportId && detailReports.length === 1 ? detailReports[0] : null;

  const detailFirstCsvModules = new Set([
    "raw-material-usage",
    "production-weighing",
    "thread-usage",
    "sack-usage",
  ]);
  const csvSheetIndex =
    detailFirstCsvModules.has(params.module) && sheets.length > 1 ? 1 : 0;

  return {
    title: singleReport ? singleReport.reportName : config.title,
    moduleName: singleReport ? singleReport.reportNumber : config.moduleName,
    periodLabel: singleReport
      ? formatIdDate(singleReport.reportDate)
      : formatPeriodLabel(params.dateFrom, params.dateTo),
    filterSummary: singleReport
      ? `Detail Laporan · ${singleReport.department}`
      : buildFilterSummary(params),
    exportedAt: now,
    exportedByLabel,
    sheets,
    csvSheetIndex,
    ...(detailReports.length > 0 ? { detailReports } : {}),
    ...(singleReport
      ? {
          detailFirst: true,
          filenameHint: `pga-detail-${singleReport.reportNumber}`,
        }
      : {}),
  };
}
