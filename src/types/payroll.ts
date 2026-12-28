import type { AttendanceRole, DivisionId, ProductionTypeId } from "@/types/operations";

export type PayrollRateCategory =
  | "daily_standard"
  | "daily_machine"
  | "piecework_kanji"
  | "piecework_cinnamon";

export type PayrollRateUnit = "hari" | "zak" | "dus";

export type PayrollScheme =
  | "daily_standard"
  | "daily_machine"
  | "piecework_kanji"
  | "piecework_cinnamon"
  | "excluded";

export type PayrollDailyScheme = "daily_standard" | "daily_machine" | "unmapped";

export type PayrollPieceworkScheme = "piecework_kanji" | "piecework_cinnamon";

export type PayrollPeriodStatus =
  | "draft"
  | "calculated"
  | "reviewed"
  | "approved"
  | "paid"
  | "revision_requested";

export type PayrollValidationStatus =
  | "valid"
  | "pending_validation"
  | "incomplete_attendance"
  | "missing_rate"
  | "multi_activity_review"
  | "same_day_secondary_segment";

export type PayrollPieceworkAllocationStatus =
  | "pending_validation"
  | "allocated"
  | "blocked_missing_rate";

export type PayrollPieceworkSourceType = "operations_report" | "manual_verified";

export type PayrollAdjustmentType =
  | "addition"
  | "deduction"
  | "piecework_settlement";

export type PayrollAdjustmentStatus = "proposed" | "approved" | "rejected";

export interface PayrollRateConfig {
  id: string;
  rateCategory: PayrollRateCategory;
  code: string;
  label: string;
  employeeId: string | null;
  employeeName?: string | null;
  employeeBarcode?: string | null;
  productVariant: string | null;
  unit: PayrollRateUnit;
  rateAmount: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  notes: string | null;
  createdBy: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PayrollRateHistoryEntry {
  id: string;
  rateConfigId: string;
  rateCode?: string;
  rateLabel?: string;
  rateCategory?: PayrollRateCategory;
  action: "created" | "updated" | "activated" | "deactivated";
  oldRateAmount: number | null;
  newRateAmount: number;
  effectiveFrom: string;
  reason: string;
  changedByRole: string;
  changedByLabel: string;
  changedAt: string;
}

export interface PayrollActivityRule {
  id: string;
  ruleCode: string;
  label: string;
  divisionId: DivisionId | null;
  terminalId: string | null;
  productionTypeId: ProductionTypeId | null;
  attendanceRole: AttendanceRole | null;
  payrollScheme: PayrollScheme;
  priority: number;
  isActive: boolean;
  notes: string | null;
  updatedBy: string;
  updatedAt: string;
}

export interface PayrollPeriod {
  id: string;
  periodCode: string;
  title: string;
  startDate: string;
  endDate: string;
  status: PayrollPeriodStatus;
  isLocked: boolean;
  lastCalculatedAt: string | null;
  lastCalculatedBy: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  paidAt: string | null;
  paidBy: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  // Optional computed aggregates returned by period list endpoint
  activeEmployeeCount?: number;
  totalDailyAmount?: number;
  totalDailyStandardAmount?: number;
  totalDailyMachineAmount?: number;
  totalPieceworkGrossValue?: number;
  totalPieceworkAllocatedAmount?: number;
  totalAdjustmentAmount?: number;
  totalConfirmedPay?: number;
  pendingValidationCount?: number;
}

export interface PayrollDailyEntry {
  id: string;
  periodId: string;
  employeeId: string;
  employeeName?: string;
  employeeBarcode?: string;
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
  createdAt: string;
  updatedAt: string;
}

export interface PayrollPieceworkParticipant {
  id: string;
  batchId: string;
  employeeId: string;
  employeeName?: string;
  employeeBarcode?: string;
  attendanceRecordId: string | null;
  workRole: string | null;
  workDurationMinutes: number | null;
  weightFactor: number | null;
  allocatedAmount: number | null;
  status: "pending_validation" | "allocated";
  createdAt: string;
}

export interface PayrollPieceworkBatch {
  id: string;
  periodId: string;
  workDate: string;
  payrollScheme: PayrollPieceworkScheme;
  sourceType: PayrollPieceworkSourceType;
  sourceReportId: string | null;
  sourceReportNumber?: string | null;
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
  createdAt: string;
  updatedAt: string;
  participants: PayrollPieceworkParticipant[];
}

export interface PayrollEmployeeSummary {
  id: string;
  periodId: string;
  employeeId: string;
  employeeName?: string;
  employeeBarcode?: string;
  employeeRole?: string;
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
  updatedAt: string;
}

export interface PayrollAdjustment {
  id: string;
  periodId: string;
  employeeId: string;
  employeeName?: string;
  adjustmentType: PayrollAdjustmentType;
  amount: number;
  reason: string;
  status: PayrollAdjustmentStatus;
  createdByRole: string;
  createdByLabel: string;
  approvedByRole: string | null;
  approvedByLabel: string | null;
  createdAt: string;
  approvedAt: string | null;
}

export interface PayrollAuditLog {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  actorRole: string;
  actorLabel: string;
  beforeSnapshot: Record<string, unknown> | null;
  afterSnapshot: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}

export interface PayrollDivisionRecap {
  divisionId: DivisionId;
  divisionLabel: string;
  employeeCount: number;
  dailyStandardAmount: number;
  dailyMachineAmount: number;
  totalDailyAmount: number;
  pendingValidationCount: number;
}

export interface PayrollCalculationWarning {
  code: string;
  severity: "warning" | "info";
  message: string;
  workDate?: string;
  employeeId?: string;
  reportNumber?: string;
}

export interface PayrollEmployeeAttendanceRouteDay {
  workDate: string;
  routeShort: string;
  routeDetailed: string;
  transferCount: number;
  jobs: string[];
}

export interface PayrollEmployeeWorkSummary {
  employeeId: string;
  actualJobs: string[];
  totalTransferCount: number;
  dailyRoutes: PayrollEmployeeAttendanceRouteDay[];
}

export type PayrollLiveEmployeeStatus =
  | "ready"
  | "ongoing_estimate"
  | "pending_validation"
  | "non_payable"
  | "morning_only"
  | "no_activity";

export interface PayrollLiveEmployeeEstimate {
  employeeId: string;
  employeeName: string;
  employeeBarcode: string;
  employeeRole: string;
  actualJobs: string[];
  dailyRoutes: PayrollEmployeeAttendanceRouteDay[];
  totalTransferCount: number;
  dailyStandardDays: number;
  dailyStandardAmount: number;
  dailyMachineDays: number;
  dailyMachineAmount: number;
  pieceworkBatchCount: number;
  pieceworkAllocatedAmount: number;
  estimatedTotalPay: number;
  ongoingShiftCount: number;
  pendingValidationCount: number;
  validationReasons: string[];
  hasActivity: boolean;
  status: PayrollLiveEmployeeStatus;
}

export interface PayrollLiveEstimateTotals {
  activeEmployeeCount: number;
  dailyStandardAmount: number;
  dailyMachineAmount: number;
  totalDailyAmount: number;
  pieceworkGrossValue: number;
  pieceworkAllocatedAmount: number;
  estimatedTotalPay: number;
  ongoingShiftCount: number;
  pendingValidationCount: number;
}

export interface PayrollLiveEstimateResponse {
  startDate: string;
  endDate: string;
  todayDate: string;
  generatedAt: string;
  isTodayOnly: boolean;
  dayCount: number;
  employees: PayrollLiveEmployeeEstimate[];
  totals: PayrollLiveEstimateTotals;
  warnings: PayrollCalculationWarning[];
}

export interface PayrollPeriodDetailResponse {
  period: PayrollPeriod;
  summaries: PayrollEmployeeSummary[];
  dailyEntries: PayrollDailyEntry[];
  pieceworkBatches: PayrollPieceworkBatch[];
  divisionRecap: PayrollDivisionRecap[];
  adjustments: PayrollAdjustment[];
  warnings: PayrollCalculationWarning[];
  attendanceRoutesByEmployee: Record<string, PayrollEmployeeWorkSummary>;
}

export interface PayrollEmployeeDetailResponse {
  period: PayrollPeriod;
  employee: {
    id: string;
    barcode: string;
    name: string;
    role: string;
  };
  summary: PayrollEmployeeSummary | null;
  dailyEntries: PayrollDailyEntry[];
  pieceworkBatches: PayrollPieceworkBatch[];
  adjustments: PayrollAdjustment[];
  workSummary: PayrollEmployeeWorkSummary | null;
}

export const payrollRateCategoryMeta: Record<
  PayrollRateCategory,
  { label: string; shortLabel: string; defaultUnit: PayrollRateUnit; description: string }
> = {
  daily_standard: {
    label: "Harian Biasa",
    shortLabel: "Harian Biasa",
    defaultUnit: "hari",
    description: "Tarif standar seragam untuk pekerjaan kategori Harian Biasa (Cleaning & Sapu Mobil Kanji).",
  },
  daily_machine: {
    label: "Harian Mesin (Per Karyawan)",
    shortLabel: "Harian Mesin",
    defaultUnit: "hari",
    description: "Tarif individual berdasarkan ID karyawan untuk pekerjaan operasional & operator/teknisi mesin.",
  },
  piecework_kanji: {
    label: "Borongan Kanji",
    shortLabel: "Borongan Kanji",
    defaultUnit: "zak",
    description: "Tarif borongan produksi Kanji per zak berdasarkan ukuran kemasan.",
  },
  piecework_cinnamon: {
    label: "Borongan Kayu Manis",
    shortLabel: "Borongan Kayu Manis",
    defaultUnit: "dus",
    description: "Tarif borongan produksi Kayu Manis berdasarkan satuan dus.",
  },
};

export const payrollSchemeMeta: Record<
  PayrollScheme | "unmapped",
  { label: string; tone: "neutral" | "info" | "brand" | "warning" | "success" }
> = {
  daily_standard: { label: "Harian Biasa", tone: "info" },
  daily_machine: { label: "Harian Mesin", tone: "brand" },
  piecework_kanji: { label: "Borongan Kanji", tone: "warning" },
  piecework_cinnamon: { label: "Borongan Kayu Manis", tone: "warning" },
  excluded: { label: "Dikecualikan (Non-Upah)", tone: "neutral" },
  unmapped: { label: "Belum Dipetakan", tone: "warning" },
};

export const payrollPeriodStatusMeta: Record<
  PayrollPeriodStatus,
  { label: string; tone: "neutral" | "info" | "warning" | "success" | "brand" | "danger" }
> = {
  draft: { label: "Draft", tone: "neutral" },
  calculated: { label: "Terhitung", tone: "info" },
  reviewed: { label: "Diperiksa HRD", tone: "warning" },
  approved: { label: "Disetujui Manajer", tone: "brand" },
  paid: { label: "Dibayarkan", tone: "success" },
  revision_requested: { label: "Perlu Perbaikan", tone: "danger" },
};

export const payrollValidationStatusMeta: Record<
  PayrollValidationStatus,
  { label: string; tone: "success" | "warning" | "danger" | "neutral" }
> = {
  valid: { label: "Valid", tone: "success" },
  pending_validation: { label: "Menunggu Validasi", tone: "warning" },
  incomplete_attendance: { label: "Absensi Belum Lengkap", tone: "danger" },
  missing_rate: { label: "Tarif Belum Diatur", tone: "danger" },
  multi_activity_review: { label: "Pindah Lintas Skema", tone: "warning" },
  same_day_secondary_segment: { label: "Perpindahan (1 Hari Sama)", tone: "neutral" },
};

export const payrollAllocationStatusMeta: Record<
  PayrollPieceworkAllocationStatus,
  { label: string; tone: "warning" | "success" | "danger" }
> = {
  pending_validation: { label: "Menunggu Validasi Alokasi", tone: "warning" },
  allocated: { label: "Teralokasi", tone: "success" },
  blocked_missing_rate: { label: "Tarif Produk Belum Ada", tone: "danger" },
};

/** Maps Tapioca report product labels to canonical Kanji Master Rate product_variant keys. */
export const TAPIOCA_PRODUCT_TO_KANJI_VARIANT: Record<string, { variant: string; label: string }> = {
  "Tepung Tapioka 1 kg": { variant: "kanji_1kg", label: "Kanji 1 kg" },
  "Tepung Tapioka 500 gr": { variant: "kanji_500gr", label: "Kanji 1/2 kg (500 gr)" },
  "Tepung Tapioka 2 kg": { variant: "kanji_2kg", label: "Kanji 2 kg" },
  "Tepung Tapioka 200 gr": { variant: "kanji_200gr", label: "Kanji 200 gr" },
};

export const KNOWN_PIECEWORK_VARIANTS: Record<
  PayrollPieceworkScheme,
  { variant: string; label: string; unit: "zak" | "dus" }[]
> = {
  piecework_kanji: [
    { variant: "kanji_1kg", label: "Borongan Kanji 1 kg", unit: "zak" },
    { variant: "kanji_500gr", label: "Borongan Kanji 1/2 kg", unit: "zak" },
    { variant: "kanji_2kg", label: "Borongan Kanji 2 kg", unit: "zak" },
    { variant: "kanji_200gr", label: "Borongan Kanji 200 gr", unit: "zak" },
  ],
  piecework_cinnamon: [
    { variant: "cinnamon_dus", label: "Borongan Kayu Manis", unit: "dus" },
  ],
};
