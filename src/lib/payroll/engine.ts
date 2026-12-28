import { CLEANING_WORK_UNIT_TERMINAL_ID } from "@/data/mockOperations";
import {
  getOperationalTerminalLabel,
} from "@/lib/attendance";
import {
  resolvePieceworkAllocationStrategy,
} from "@/lib/payroll/allocation";
import {
  multiplyQuantityByRate,
  roundRupiah,
  sumHighPrecisionMoney,
  sumMoney,
} from "@/lib/payroll/money";
import {
  TAPIOCA_PRODUCT_TO_KANJI_VARIANT,
  type PayrollActivityRule,
  type PayrollCalculationWarning,
  type PayrollDailyScheme,
  type PayrollPieceworkAllocationStatus,
  type PayrollPieceworkScheme,
  type PayrollRateCategory,
  type PayrollRateConfig,
  type PayrollScheme,
  type PayrollValidationStatus,
} from "@/types/payroll";
import type {
  AttendanceRecord,
  AttendanceRole,
  DivisionId,
  Employee,
  OperationsReport,
  ProductionTypeId,
} from "@/types/operations";

export interface ManualPieceworkBatchInput {
  id: string;
  workDate: string;
  payrollScheme: PayrollPieceworkScheme;
  productVariant: string;
  productLabel: string;
  outputQuantity: number;
  outputUnit: "zak" | "dus";
  participantEmployeeIds: string[];
  createdBy: string;
}

export interface CalculatedDailyEntry {
  employeeId: string;
  workDate: string;
  attendanceRecordId: string;
  divisionId: DivisionId;
  terminalId: string | null;
  productionTypeId: ProductionTypeId | null;
  attendanceRole: AttendanceRole | null;
  activityLabel: string;
  payrollScheme: PayrollDailyScheme;
  checkInAt: string | null;
  checkOutAt: string | null;
  workDurationMinutes: number | null;
  rateConfigId: string | null;
  rateSnapshot: number | null;
  quantityDays: number;
  grossAmount: number;
  validationStatus: PayrollValidationStatus;
  validationNote: string | null;
  isOngoingEstimate?: boolean;
}

export interface CalculatedPieceworkParticipant {
  employeeId: string;
  attendanceRecordId: string | null;
  workRole: string | null;
  workDurationMinutes: number | null;
  weightFactor: number | null;
  allocatedAmount: number | null;
  status: "pending_validation" | "allocated";
}

export interface CalculatedPieceworkBatch {
  existingManualBatchId?: string;
  workDate: string;
  payrollScheme: PayrollPieceworkScheme;
  sourceType: "operations_report" | "manual_verified";
  sourceReportId: string | null;
  productVariant: string;
  productLabel: string;
  outputQuantity: number;
  outputUnit: "zak" | "dus";
  rateConfigId: string | null;
  rateSnapshot: number | null;
  totalProductionValue: number;
  allocationStatus: PayrollPieceworkAllocationStatus;
  allocationRuleCode: string | null;
  validationNote: string | null;
  createdBy: string;
  participants: CalculatedPieceworkParticipant[];
}

export interface CalculatedEmployeeSummary {
  employeeId: string;
  dailyStandardDays: number;
  dailyStandardAmount: number;
  dailyMachineDays: number;
  dailyMachineAmount: number;
  pieceworkBatchCount: number;
  pieceworkAllocatedAmount: number;
  adjustmentAmount: number;
  totalConfirmedPay: number;
  pendingValidationCount: number;
  status: "ready" | "pending_validation";
}

export interface PayrollCalculationInput {
  startDate: string;
  endDate: string;
  employees: readonly Employee[];
  attendanceRecords: readonly AttendanceRecord[];
  operationsReports: readonly OperationsReport[];
  manualPieceworkBatches?: readonly ManualPieceworkBatchInput[];
  rateConfigs: readonly PayrollRateConfig[];
  activityRules: readonly PayrollActivityRule[];
  approvedAdjustmentsByEmployee?: ReadonlyMap<string, number>;
  calculatedBy: string;
  /**
   * Used ONLY for live estimation preview (never for official period persistence).
   * Counts ongoing barcode shifts (checked in, not yet checked out) as 1 estimated working day.
   */
  includeOngoingAttendanceEstimate?: boolean;
}

export interface PayrollCalculationOutput {
  dailyEntries: CalculatedDailyEntry[];
  pieceworkBatches: CalculatedPieceworkBatch[];
  employeeSummaries: CalculatedEmployeeSummary[];
  warnings: PayrollCalculationWarning[];
}

const ATTENDANCE_ROLE_LABELS: Record<AttendanceRole, string> = {
  machine_operator: "Operator Mesin",
  technician: "Teknisi",
  packing: "Packing",
  tumpah: "Tumpah",
  pallet_output: "Pallet Hasil",
  pallet_material: "Pallet Bahan Baku",
  production_staff: "Staf Produksi",
};

const PRODUCTION_LINE_LABELS: Record<ProductionTypeId, string> = {
  sagu: "Produksi Sagu",
  "tapioka-1kg": "Tapioka 1 kg",
  "tapioka-500gr": "Tapioka 500 gr",
  "tapioka-200gr": "Tapioka 200 gr",
  "tapioka-2kg": "Tapioka 2 kg",
  maizena: "Produksi Maizena",
  "maizena-rk": "Produksi Maizena RK",
  "kayu-manis": "Produksi Kayu Manis",
};

const DIVISION_LABELS: Record<DivisionId, string> = {
  production: "Produksi",
  warehouse: "Gudang",
  operations: "Operasional",
  cleaning: "Kebersihan",
};

export function describeAttendanceActivity(record: AttendanceRecord): string {
  const terminalLabel = getOperationalTerminalLabel(record.terminalId);
  if (terminalLabel) return terminalLabel;

  if (record.productionTypeId) {
    const lineLabel =
      PRODUCTION_LINE_LABELS[record.productionTypeId] ?? record.productionTypeId;
    if (record.attendanceRole) {
      return `${lineLabel} — ${ATTENDANCE_ROLE_LABELS[record.attendanceRole]}`;
    }
    return lineLabel;
  }

  return DIVISION_LABELS[record.divisionId] ?? record.divisionId;
}

export function isCleaningAttendanceRecord(record: AttendanceRecord): boolean {
  return (
    record.divisionId === "cleaning" ||
    record.terminalId === CLEANING_WORK_UNIT_TERMINAL_ID ||
    record.terminalId === "TERM-CLEANING-01"
  );
}

/**
 * Matches an attendance record against active payroll_activity_rules sorted by priority ASC.
 * Every non-null criterion on a rule must match the attendance record.
 */
export function resolveActivityPayrollScheme(
  record: AttendanceRecord,
  activityRules: readonly PayrollActivityRule[],
): { scheme: PayrollScheme | "unmapped"; matchedRule: PayrollActivityRule | null } {
  const activeRules = activityRules
    .filter((rule) => rule.isActive)
    .slice()
    .sort((a, b) => a.priority - b.priority);

  for (const rule of activeRules) {
    if (rule.terminalId !== null && rule.terminalId !== (record.terminalId ?? null)) {
      continue;
    }
    if (rule.divisionId !== null && rule.divisionId !== record.divisionId) {
      continue;
    }
    if (
      rule.productionTypeId !== null &&
      rule.productionTypeId !== (record.productionTypeId ?? null)
    ) {
      continue;
    }
    if (
      rule.attendanceRole !== null &&
      rule.attendanceRole !== (record.attendanceRole ?? null)
    ) {
      continue;
    }
    return { scheme: rule.payrollScheme, matchedRule: rule };
  }

  return { scheme: "unmapped", matchedRule: null };
}

/**
 * Resolves the effective active rate for a given date without ever reading future rates.
 * Picks the latest effectiveFrom <= workDate where effectiveTo is null or >= workDate.
 */
export function resolveEffectiveRate(
  rateConfigs: readonly PayrollRateConfig[],
  params: {
    rateCategory: PayrollRateCategory;
    workDate: string;
    employeeId?: string | null;
    productVariant?: string | null;
  },
): PayrollRateConfig | null {
  const candidates = rateConfigs.filter((config) => {
    if (!config.isActive) return false;
    if (config.rateCategory !== params.rateCategory) return false;
    if (params.rateCategory === "daily_machine") {
      if (config.employeeId !== (params.employeeId ?? null)) return false;
    } else if (config.employeeId !== null) {
      return false;
    }
    if (
      params.rateCategory === "daily_standard" ||
      params.rateCategory === "piecework_kanji" ||
      params.rateCategory === "piecework_cinnamon"
    ) {
      if (config.productVariant !== (params.productVariant ?? null)) return false;
    }
    if (config.effectiveFrom > params.workDate) return false;
    if (config.effectiveTo && config.effectiveTo < params.workDate) return false;
    return true;
  });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const byEffective = b.effectiveFrom.localeCompare(a.effectiveFrom);
    if (byEffective !== 0) return byEffective;
    return b.updatedAt.localeCompare(a.updatedAt);
  });

  return candidates[0];
}

function isPresentAttendance(record: AttendanceRecord): boolean {
  if (!record.attendanceStatus) return true;
  return record.attendanceStatus === "present";
}

function isAttendanceComplete(record: AttendanceRecord): boolean {
  if (record.method === "manual") {
    return isPresentAttendance(record);
  }
  return Boolean(record.checkOutAt);
}

function normalizeNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Pure server-side Payroll Calculation Engine.
 * - Filters out test employees (isTestRecord === true)
 * - Uses actual work activities from Absensi Produksi (no permanent employee payroll category)
 * - Calculates Harian Biasa & Harian Mesin with effective-date rate snapshots
 * - Calculates Borongan Kanji & Kayu Manis production values separately from individual allocation
 * - Flags incomplete attendance, missing rates, unmapped activities, and cross-scheme transfers
 */
export function calculatePayrollPeriod(
  input: PayrollCalculationInput,
): PayrollCalculationOutput {
  const warnings: PayrollCalculationWarning[] = [];

  const activeEmployees = input.employees.filter((emp) => !emp.isTestRecord);
  const employeeById = new Map<string, Employee>(
    activeEmployees.map((emp) => [emp.id, emp]),
  );

  // Filter attendance within period for real employees and present status
  const periodAttendance = input.attendanceRecords.filter((record) => {
    if (!employeeById.has(record.employeeId)) return false;
    if (record.workDate < input.startDate || record.workDate > input.endDate) {
      return false;
    }
    return isPresentAttendance(record);
  });

  // Group classified non-excluded attendance by employeeId + workDate
  interface ClassifiedAttendance {
    record: AttendanceRecord;
    scheme: Exclude<PayrollScheme, "excluded"> | "unmapped";
    activityLabel: string;
  }

  const groupedByEmployeeDate = new Map<string, ClassifiedAttendance[]>();
  const pieceworkAttendanceByDateScheme = new Map<
    string,
    ClassifiedAttendance[]
  >();

  for (const record of periodAttendance) {
    const { scheme } = resolveActivityPayrollScheme(record, input.activityRules);
    if (scheme === "excluded") continue;

    // Kebijakan perusahaan: karyawan berjenis kelamin Laki-laki yang bertugas di posisi
    // Kebersihan / Cleaning tidak dihitung upahnya (dikecualikan dari perhitungan gaji).
    const employee = employeeById.get(record.employeeId);
    if (
      employee?.gender === "Laki-laki" &&
      isCleaningAttendanceRecord(record)
    ) {
      warnings.push({
        code: "male_cleaning_excluded",
        severity: "info",
        workDate: record.workDate,
        employeeId: record.employeeId,
        message: `${employee.name} (${employee.id}) berjenis kelamin Laki-laki pada posisi Kebersihan (${record.workDate}) — gaji tidak dihitung.`,
      });
      continue;
    }

    const item: ClassifiedAttendance = {
      record,
      scheme,
      activityLabel: describeAttendanceActivity(record),
    };

    const empDateKey = `${record.employeeId}::${record.workDate}`;
    const list = groupedByEmployeeDate.get(empDateKey) ?? [];
    list.push(item);
    groupedByEmployeeDate.set(empDateKey, list);

    if (scheme === "piecework_kanji" || scheme === "piecework_cinnamon") {
      const dateSchemeKey = `${record.workDate}::${scheme}`;
      const pwList = pieceworkAttendanceByDateScheme.get(dateSchemeKey) ?? [];
      pwList.push(item);
      pieceworkAttendanceByDateScheme.set(dateSchemeKey, pwList);
    }
  }

  const dailyEntries: CalculatedDailyEntry[] = [];

  // Process each employee-day group
  for (const [, items] of groupedByEmployeeDate.entries()) {
    items.sort((a, b) =>
      (a.record.checkInAt ?? a.record.scannedAt).localeCompare(
        b.record.checkInAt ?? b.record.scannedAt,
      ),
    );

    const distinctSchemes = new Set(items.map((item) => item.scheme));
    const hasMixedSchemes = distinctSchemes.size > 1;

    if (hasMixedSchemes) {
      const schemeSummary = [...distinctSchemes].join(", ");
      for (const item of items) {
        // Piecework segments remain linked to piecework batches; daily/unmapped segments are flagged for HRD review
        if (
          item.scheme === "piecework_kanji" ||
          item.scheme === "piecework_cinnamon"
        ) {
          continue;
        }
        dailyEntries.push({
          employeeId: item.record.employeeId,
          workDate: item.record.workDate,
          attendanceRecordId: item.record.id,
          divisionId: item.record.divisionId,
          terminalId: item.record.terminalId ?? null,
          productionTypeId: item.record.productionTypeId ?? null,
          attendanceRole: item.record.attendanceRole ?? null,
          activityLabel: item.activityLabel,
          payrollScheme: item.scheme,
          checkInAt: item.record.checkInAt ?? item.record.scannedAt,
          checkOutAt: item.record.checkOutAt ?? null,
          workDurationMinutes: item.record.workDurationMinutes ?? null,
          rateConfigId: null,
          rateSnapshot: null,
          quantityDays: 0,
          grossAmount: 0,
          validationStatus: "multi_activity_review",
          validationNote: `Karyawan berpindah lintas skema dalam 1 hari (${schemeSummary}). Menunggu validasi HRD agar tidak terjadi perhitungan ganda atau asumsi.`,
        });
      }
      continue;
    }

    const singleScheme = items[0].scheme;

    // Pure piecework day is tracked via payroll_piecework_batches / participants
    if (
      singleScheme === "piecework_kanji" ||
      singleScheme === "piecework_cinnamon"
    ) {
      continue;
    }

    if (singleScheme === "unmapped") {
      for (const item of items) {
        dailyEntries.push({
          employeeId: item.record.employeeId,
          workDate: item.record.workDate,
          attendanceRecordId: item.record.id,
          divisionId: item.record.divisionId,
          terminalId: item.record.terminalId ?? null,
          productionTypeId: item.record.productionTypeId ?? null,
          attendanceRole: item.record.attendanceRole ?? null,
          activityLabel: item.activityLabel,
          payrollScheme: "unmapped",
          checkInAt: item.record.checkInAt ?? item.record.scannedAt,
          checkOutAt: item.record.checkOutAt ?? null,
          workDurationMinutes: item.record.workDurationMinutes ?? null,
          rateConfigId: null,
          rateSnapshot: null,
          quantityDays: 0,
          grossAmount: 0,
          validationStatus: "pending_validation",
          validationNote:
            "Aktivitas ini belum dipetakan ke skema gaji pada Aturan Aktivitas. Menunggu validasi HRD.",
        });
      }
      continue;
    }

    // Pure daily_standard or daily_machine on this date
    const primaryItem = items[0];
    const workDate = primaryItem.record.workDate;
    const employeeId = primaryItem.record.employeeId;

    // Day is considered complete if ALL barcode segments on that day are checked out
    // (or manual present attendance).
    const anyIncomplete = items.some((item) => !isAttendanceComplete(item.record));

    const dailyStandardVariant =
      singleScheme === "daily_standard" &&
      items.some((item) => item.record.terminalId === "TERM-CHECKER-01")
        ? "checker"
        : null;

    const effectiveRate = resolveEffectiveRate(input.rateConfigs, {
      rateCategory: singleScheme,
      workDate,
      employeeId: singleScheme === "daily_machine" ? employeeId : null,
      productVariant: dailyStandardVariant,
    });

    items.forEach((item, index) => {
      if (index > 0) {
        // Secondary same-day transfer in the SAME daily scheme: preserve full audit trail, 0 extra days
        dailyEntries.push({
          employeeId,
          workDate,
          attendanceRecordId: item.record.id,
          divisionId: item.record.divisionId,
          terminalId: item.record.terminalId ?? null,
          productionTypeId: item.record.productionTypeId ?? null,
          attendanceRole: item.record.attendanceRole ?? null,
          activityLabel: item.activityLabel,
          payrollScheme: singleScheme,
          checkInAt: item.record.checkInAt ?? item.record.scannedAt,
          checkOutAt: item.record.checkOutAt ?? null,
          workDurationMinutes: item.record.workDurationMinutes ?? null,
          rateConfigId: effectiveRate?.id ?? null,
          rateSnapshot: effectiveRate?.rateAmount ?? null,
          quantityDays: 0,
          grossAmount: 0,
          validationStatus: "same_day_secondary_segment",
          validationNote:
            "Perpindahan pekerjaan pada hari & skema harian yang sama (sudah tercakup dalam 1 hari kerja di segmen utama).",
        });
        return;
      }

      if (!effectiveRate) {
        const emp = employeeById.get(employeeId);
        const missingMsg =
          singleScheme === "daily_machine"
            ? `Tarif Harian Mesin untuk ${emp?.name ?? employeeId} (${employeeId}) belum diatur di Master Tarif pada tanggal ${workDate}.`
            : dailyStandardVariant === "checker"
              ? `Tarif Harian Checker (HARIAN-CHECKER) aktif tidak ditemukan pada tanggal ${workDate}.`
              : `Tarif Harian Biasa aktif tidak ditemukan pada tanggal ${workDate}.`;

        dailyEntries.push({
          employeeId,
          workDate,
          attendanceRecordId: item.record.id,
          divisionId: item.record.divisionId,
          terminalId: item.record.terminalId ?? null,
          productionTypeId: item.record.productionTypeId ?? null,
          attendanceRole: item.record.attendanceRole ?? null,
          activityLabel: item.activityLabel,
          payrollScheme: singleScheme,
          checkInAt: item.record.checkInAt ?? item.record.scannedAt,
          checkOutAt: item.record.checkOutAt ?? null,
          workDurationMinutes: item.record.workDurationMinutes ?? null,
          rateConfigId: null,
          rateSnapshot: null,
          quantityDays: 0,
          grossAmount: 0,
          validationStatus: "missing_rate",
          validationNote: missingMsg,
        });
        return;
      }

      if (anyIncomplete) {
        if (input.includeOngoingAttendanceEstimate) {
          const estimatedGross = multiplyQuantityByRate(1, effectiveRate.rateAmount);
          dailyEntries.push({
            employeeId,
            workDate,
            attendanceRecordId: item.record.id,
            divisionId: item.record.divisionId,
            terminalId: item.record.terminalId ?? null,
            productionTypeId: item.record.productionTypeId ?? null,
            attendanceRole: item.record.attendanceRole ?? null,
            activityLabel: item.activityLabel,
            payrollScheme: singleScheme,
            checkInAt: item.record.checkInAt ?? item.record.scannedAt,
            checkOutAt: item.record.checkOutAt ?? null,
            workDurationMinutes: item.record.workDurationMinutes ?? null,
            rateConfigId: effectiveRate.id,
            rateSnapshot: effectiveRate.rateAmount,
            quantityDays: 1,
            grossAmount: estimatedGross,
            validationStatus: "valid",
            validationNote: "Estimasi shift berjalan (belum absen pulang).",
            isOngoingEstimate: true,
          });
          return;
        }

        dailyEntries.push({
          employeeId,
          workDate,
          attendanceRecordId: item.record.id,
          divisionId: item.record.divisionId,
          terminalId: item.record.terminalId ?? null,
          productionTypeId: item.record.productionTypeId ?? null,
          attendanceRole: item.record.attendanceRole ?? null,
          activityLabel: item.activityLabel,
          payrollScheme: singleScheme,
          checkInAt: item.record.checkInAt ?? item.record.scannedAt,
          checkOutAt: item.record.checkOutAt ?? null,
          workDurationMinutes: item.record.workDurationMinutes ?? null,
          rateConfigId: effectiveRate.id,
          rateSnapshot: effectiveRate.rateAmount,
          quantityDays: 0,
          grossAmount: 0,
          validationStatus: "incomplete_attendance",
          validationNote:
            "Absensi pulang (check-out) belum tercatat. Lengkapi absensi terlebih dahulu sebelum dihitung ke upah final.",
        });
        return;
      }

      const grossAmount = multiplyQuantityByRate(1, effectiveRate.rateAmount);
      dailyEntries.push({
        employeeId,
        workDate,
        attendanceRecordId: item.record.id,
        divisionId: item.record.divisionId,
        terminalId: item.record.terminalId ?? null,
        productionTypeId: item.record.productionTypeId ?? null,
        attendanceRole: item.record.attendanceRole ?? null,
        activityLabel: item.activityLabel,
        payrollScheme: singleScheme,
        checkInAt: item.record.checkInAt ?? item.record.scannedAt,
        checkOutAt: item.record.checkOutAt ?? null,
        workDurationMinutes: item.record.workDurationMinutes ?? null,
        rateConfigId: effectiveRate.id,
        rateSnapshot: effectiveRate.rateAmount,
        quantityDays: 1,
        grossAmount,
        validationStatus: "valid",
        validationNote: null,
      });
    });
  }

  // ---------------------------------------------------------------------------
  // Piecework Calculation (Borongan Kanji from approved/collected Tapioca reports
  // + Manual Verified batches e.g. Kayu Manis)
  // ---------------------------------------------------------------------------
  const allocationStrategy = resolvePieceworkAllocationStrategy();
  const pieceworkBatches: CalculatedPieceworkBatch[] = [];
  const matchedPieceworkDateSchemes = new Set<string>();

  const buildParticipantsFromAttendance = (
    workDate: string,
    scheme: PayrollPieceworkScheme,
  ) => {
    const key = `${workDate}::${scheme}`;
    matchedPieceworkDateSchemes.add(key);
    const items = pieceworkAttendanceByDateScheme.get(key) ?? [];

    // Deduplicate by employeeId while summing durations across same-day piecework segments
    const byEmp = new Map<
      string,
      {
        employeeId: string;
        attendanceRecordId: string | null;
        workRole: string | null;
        workDurationMinutes: number | null;
      }
    >();

    for (const item of items) {
      const existing = byEmp.get(item.record.employeeId);
      if (!existing) {
        byEmp.set(item.record.employeeId, {
          employeeId: item.record.employeeId,
          attendanceRecordId: item.record.id,
          workRole: item.activityLabel,
          workDurationMinutes: item.record.workDurationMinutes ?? null,
        });
      } else {
        existing.workDurationMinutes =
          (existing.workDurationMinutes ?? 0) +
          (item.record.workDurationMinutes ?? 0);
      }
    }

    return [...byEmp.values()];
  };

  // 1. Tapioka / Kanji reports in period
  const tapiocaReports = input.operationsReports.filter(
    (report) =>
      report.reportDate >= input.startDate &&
      report.reportDate <= input.endDate &&
      Boolean(report.tapiocaProduction),
  );

  for (const report of tapiocaReports) {
    if (report.status !== "approved" && report.status !== "collected") {
      warnings.push({
        code: "unapproved_tapioca_report",
        severity: "warning",
        workDate: report.reportDate,
        reportNumber: report.reportNumber,
        message: `Laporan Produksi Tapioka ${report.reportNumber} (${report.reportDate}) masih berstatus '${report.status}' sehingga belum dihitung ke Borongan Kanji.`,
      });
      continue;
    }

    const tapioca = report.tapiocaProduction!;
    const participants = buildParticipantsFromAttendance(
      report.reportDate,
      "piecework_kanji",
    );

    // Cross-check report staff names against attendance participants for HRD visibility
    const attendingNames = new Set(
      participants
        .map((p) => employeeById.get(p.employeeId)?.name)
        .filter((name): name is string => Boolean(name))
        .map(normalizeNameKey),
    );
    const reportStaffNames = tapioca.staffAssignments
      .map((row) => row.name.trim())
      .filter(Boolean);
    const missingFromAttendance = reportStaffNames.filter(
      (name) => !attendingNames.has(normalizeNameKey(name)),
    );
    if (missingFromAttendance.length > 0) {
      warnings.push({
        code: "piecework_staff_not_in_attendance",
        severity: "warning",
        workDate: report.reportDate,
        reportNumber: report.reportNumber,
        message: `Laporan ${report.reportNumber} mencatat staf (${missingFromAttendance.join(", ")}) yang tidak tercatat pada Absensi Produksi Borongan Kanji tanggal ${report.reportDate}.`,
      });
    }

    for (const product of tapioca.products) {
      const sacks = product.sacks ?? 0;
      if (sacks <= 0) continue;

      const mappedVariant = TAPIOCA_PRODUCT_TO_KANJI_VARIANT[product.productType] ?? {
        variant: product.productType
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, ""),
        label: product.productType,
      };

      const rate = resolveEffectiveRate(input.rateConfigs, {
        rateCategory: "piecework_kanji",
        workDate: report.reportDate,
        productVariant: mappedVariant.variant,
      });

      const totalProductionValue = rate
        ? multiplyQuantityByRate(sacks, rate.rateAmount)
        : 0;

      const allocation = allocationStrategy.allocate({
        totalProductionValue,
        hasValidRate: Boolean(rate),
        participants,
      });

      pieceworkBatches.push({
        workDate: report.reportDate,
        payrollScheme: "piecework_kanji",
        sourceType: "operations_report",
        sourceReportId: report.id,
        productVariant: mappedVariant.variant,
        productLabel: mappedVariant.label,
        outputQuantity: sacks,
        outputUnit: "zak",
        rateConfigId: rate?.id ?? null,
        rateSnapshot: rate?.rateAmount ?? null,
        totalProductionValue,
        allocationStatus: allocation.allocationStatus,
        allocationRuleCode: allocation.allocationRuleCode,
        validationNote: allocation.validationNote,
        createdBy: input.calculatedBy,
        participants: allocation.participants,
      });
    }
  }

  // 1b. Kayu Manis reports in period (auto-feed Borongan Kayu Manis from approved/collected reports)
  const cinnamonReports = input.operationsReports.filter(
    (report) =>
      report.reportDate >= input.startDate &&
      report.reportDate <= input.endDate &&
      Boolean(report.cinnamonProduction),
  );

  for (const report of cinnamonReports) {
    if (report.status !== "approved" && report.status !== "collected") {
      warnings.push({
        code: "unapproved_cinnamon_report",
        severity: "warning",
        workDate: report.reportDate,
        reportNumber: report.reportNumber,
        message: `Laporan Produksi Kayu Manis ${report.reportNumber} (${report.reportDate}) masih berstatus '${report.status}' sehingga belum dihitung ke Borongan Kayu Manis.`,
      });
      continue;
    }

    const cinnamon = report.cinnamonProduction!;
    const participants = buildParticipantsFromAttendance(
      report.reportDate,
      "piecework_cinnamon",
    );

    const rate = resolveEffectiveRate(input.rateConfigs, {
      rateCategory: "piecework_cinnamon",
      workDate: report.reportDate,
      productVariant: "cinnamon_dus",
    });

    for (const product of cinnamon.products) {
      const dus = product.dus ?? 0;
      if (dus <= 0) continue;

      const totalProductionValue = rate
        ? multiplyQuantityByRate(dus, rate.rateAmount)
        : 0;

      const allocation = allocationStrategy.allocate({
        totalProductionValue,
        hasValidRate: Boolean(rate),
        participants,
      });

      pieceworkBatches.push({
        workDate: report.reportDate,
        payrollScheme: "piecework_cinnamon",
        sourceType: "operations_report",
        sourceReportId: report.id,
        productVariant: "cinnamon_dus",
        productLabel: product.productType,
        outputQuantity: dus,
        outputUnit: "dus",
        rateConfigId: rate?.id ?? null,
        rateSnapshot: rate?.rateAmount ?? null,
        totalProductionValue,
        allocationStatus: allocation.allocationStatus,
        allocationRuleCode: allocation.allocationRuleCode,
        validationNote: allocation.validationNote,
        createdBy: input.calculatedBy,
        participants: allocation.participants,
      });
    }
  }

  // 2. Manual verified piecework batches (e.g. Kayu Manis per dus, or verified Kanji adjustments)
  for (const manual of input.manualPieceworkBatches ?? []) {
    if (manual.workDate < input.startDate || manual.workDate > input.endDate) {
      continue;
    }

    const rate = resolveEffectiveRate(input.rateConfigs, {
      rateCategory: manual.payrollScheme,
      workDate: manual.workDate,
      productVariant: manual.productVariant,
    });

    const totalProductionValue = rate
      ? multiplyQuantityByRate(manual.outputQuantity, rate.rateAmount)
      : 0;

    // Prefer explicitly selected valid non-test employees; fallback to attendance participants
    const explicitParticipants = manual.participantEmployeeIds
      .filter((id) => employeeById.has(id))
      .map((employeeId) => {
        const attendanceMatch = periodAttendance.find(
          (rec) =>
            rec.employeeId === employeeId && rec.workDate === manual.workDate,
        );
        return {
          employeeId,
          attendanceRecordId: attendanceMatch?.id ?? null,
          workRole: attendanceMatch
            ? describeAttendanceActivity(attendanceMatch)
            : manual.payrollScheme === "piecework_cinnamon"
              ? "Borongan Kayu Manis"
              : "Borongan Kanji",
          workDurationMinutes: attendanceMatch?.workDurationMinutes ?? null,
        };
      });

    const participants =
      explicitParticipants.length > 0
        ? explicitParticipants
        : buildParticipantsFromAttendance(manual.workDate, manual.payrollScheme);

    matchedPieceworkDateSchemes.add(`${manual.workDate}::${manual.payrollScheme}`);

    const allocation = allocationStrategy.allocate({
      totalProductionValue,
      hasValidRate: Boolean(rate),
      participants,
    });

    pieceworkBatches.push({
      existingManualBatchId: manual.id,
      workDate: manual.workDate,
      payrollScheme: manual.payrollScheme,
      sourceType: "manual_verified",
      sourceReportId: null,
      productVariant: manual.productVariant,
      productLabel: manual.productLabel,
      outputQuantity: manual.outputQuantity,
      outputUnit: manual.outputUnit,
      rateConfigId: rate?.id ?? null,
      rateSnapshot: rate?.rateAmount ?? null,
      totalProductionValue,
      allocationStatus: allocation.allocationStatus,
      allocationRuleCode: allocation.allocationRuleCode,
      validationNote: allocation.validationNote,
      createdBy: manual.createdBy,
      participants: allocation.participants,
    });
  }

  // Warn if employees attended piecework on a date with NO production output batch
  for (const [dateSchemeKey, items] of pieceworkAttendanceByDateScheme.entries()) {
    if (matchedPieceworkDateSchemes.has(dateSchemeKey)) continue;
    const [workDate, scheme] = dateSchemeKey.split("::");
    const uniqueEmpIds = [...new Set(items.map((i) => i.record.employeeId))];
    warnings.push({
      code: "piecework_attendance_without_output",
      severity: "warning",
      workDate,
      message: `${uniqueEmpIds.length} karyawan tercatat absensi ${scheme === "piecework_kanji" ? "Borongan Kanji" : "Borongan Kayu Manis"} pada ${workDate}, tetapi belum ada hasil produksi terverifikasi/approved pada tanggal tersebut.`,
    });
  }

  // ---------------------------------------------------------------------------
  // Aggregate per-employee summaries
  // ---------------------------------------------------------------------------
  const touchedEmployeeIds = new Set<string>();
  for (const entry of dailyEntries) touchedEmployeeIds.add(entry.employeeId);
  for (const batch of pieceworkBatches) {
    for (const participant of batch.participants) {
      touchedEmployeeIds.add(participant.employeeId);
    }
  }
  for (const [empId] of input.approvedAdjustmentsByEmployee ?? []) {
    if (employeeById.has(empId)) touchedEmployeeIds.add(empId);
  }

  const employeeSummaries: CalculatedEmployeeSummary[] = [];

  for (const employeeId of [...touchedEmployeeIds].sort()) {
    const empDaily = dailyEntries.filter((e) => e.employeeId === employeeId);

    const standardEntries = empDaily.filter(
      (e) => e.payrollScheme === "daily_standard",
    );
    const machineEntries = empDaily.filter(
      (e) => e.payrollScheme === "daily_machine",
    );

    const dailyStandardDays = standardEntries.reduce(
      (sum, e) => sum + e.quantityDays,
      0,
    );
    const dailyStandardAmount = sumMoney(
      standardEntries.map((e) => e.grossAmount),
    );
    const dailyMachineDays = machineEntries.reduce(
      (sum, e) => sum + e.quantityDays,
      0,
    );
    const dailyMachineAmount = sumMoney(
      machineEntries.map((e) => e.grossAmount),
    );

    const empPieceworkParticipants = pieceworkBatches.flatMap((batch) =>
      batch.participants
        .filter((p) => p.employeeId === employeeId)
        .map((p) => ({ batch, participant: p })),
    );

    const pieceworkBatchCount = empPieceworkParticipants.length;
    // Akumulasi borongan harian tanpa pembulatan per hari (presisi 6 desimal)
    const pieceworkAllocatedAmount = sumHighPrecisionMoney(
      empPieceworkParticipants.map((item) => item.participant.allocatedAmount ?? 0),
    );

    const adjustmentAmount =
      input.approvedAdjustmentsByEmployee?.get(employeeId) ?? 0;

    // Pembulatan dilakukan HANYA pada total akumulasi periode (hari ke-6 / akhir periode),
    // bukan pada perhitungan per hari.
    const totalRawPay = sumHighPrecisionMoney([
      dailyStandardAmount,
      dailyMachineAmount,
      pieceworkAllocatedAmount,
      adjustmentAmount,
    ]);
    const totalConfirmedPay = roundRupiah(totalRawPay);

    const dailyPendingCount = empDaily.filter(
      (e) =>
        e.validationStatus !== "valid" &&
        e.validationStatus !== "same_day_secondary_segment",
    ).length;

    const pieceworkPendingCount = empPieceworkParticipants.filter(
      (item) => item.participant.status !== "allocated",
    ).length;

    const pendingValidationCount = dailyPendingCount + pieceworkPendingCount;

    employeeSummaries.push({
      employeeId,
      dailyStandardDays,
      dailyStandardAmount,
      dailyMachineDays,
      dailyMachineAmount,
      pieceworkBatchCount,
      pieceworkAllocatedAmount,
      adjustmentAmount,
      totalConfirmedPay,
      pendingValidationCount,
      status: pendingValidationCount > 0 ? "pending_validation" : "ready",
    });
  }

  return {
    dailyEntries,
    pieceworkBatches,
    employeeSummaries,
    warnings,
  };
}
