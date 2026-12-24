import type {
  PayrollAdjustmentType,
  PayrollPeriodStatus,
  PayrollPieceworkScheme,
  PayrollRateCategory,
  PayrollRateUnit,
  PayrollScheme,
} from "@/types/payroll";
import { PayrollDomainError } from "@/lib/payroll/apiAccess";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_RATE_CATEGORIES: readonly PayrollRateCategory[] = [
  "daily_standard",
  "daily_machine",
  "piecework_kanji",
  "piecework_cinnamon",
];

const ALLOWED_UNITS: readonly PayrollRateUnit[] = ["hari", "zak", "dus"];

const ALLOWED_SCHEMES: readonly PayrollScheme[] = [
  "daily_standard",
  "daily_machine",
  "piecework_kanji",
  "piecework_cinnamon",
  "excluded",
];

const ALLOWED_ADJUSTMENT_TYPES: readonly PayrollAdjustmentType[] = [
  "addition",
  "deduction",
  "piecework_settlement",
];

export function assertUuid(value: unknown, fieldLabel = "ID"): string {
  if (typeof value !== "string" || !UUID_RE.test(value.trim())) {
    throw new PayrollDomainError(`${fieldLabel} tidak valid.`, 400);
  }
  return value.trim();
}

export function assertIsoDate(value: unknown, fieldLabel: string): string {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value.trim())) {
    throw new PayrollDomainError(`${fieldLabel} harus berformat YYYY-MM-DD.`, 400);
  }
  const date = new Date(`${value.trim()}T00:00:00Z`);
  if (Number.isNaN(date.valueOf())) {
    throw new PayrollDomainError(`${fieldLabel} bukan tanggal valid.`, 400);
  }
  return value.trim();
}

export function assertPositiveMoney(value: unknown, fieldLabel: string): number {
  const num = typeof value === "string" ? Number(value) : value;
  if (
    typeof num !== "number" ||
    !Number.isFinite(num) ||
    num <= 0 ||
    num > 999_999_999_999
  ) {
    throw new PayrollDomainError(`${fieldLabel} harus berupa angka positif yang valid.`, 400);
  }
  return Math.round(num * 100) / 100;
}

export function assertNonEmptyText(
  value: unknown,
  fieldLabel: string,
  maxLen = 200,
): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new PayrollDomainError(`${fieldLabel} wajib diisi.`, 400);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLen) {
    throw new PayrollDomainError(`${fieldLabel} maksimal ${maxLen} karakter.`, 400);
  }
  return trimmed;
}

export function parseOptionalText(value: unknown, maxLen = 500): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new PayrollDomainError("Input teks tidak valid.", 400);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLen) {
    throw new PayrollDomainError(`Teks maksimal ${maxLen} karakter.`, 400);
  }
  return trimmed;
}

export interface CreateRatePayload {
  rateCategory: PayrollRateCategory;
  code: string;
  label: string;
  employeeId: string | null;
  productVariant: string | null;
  unit: PayrollRateUnit;
  rateAmount: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  notes: string | null;
  reason: string;
}

export function validateCreateRatePayload(body: unknown): CreateRatePayload {
  if (!body || typeof body !== "object") {
    throw new PayrollDomainError("Body permintaan tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;

  const rateCategory = data.rateCategory as PayrollRateCategory;
  if (!ALLOWED_RATE_CATEGORIES.includes(rateCategory)) {
    throw new PayrollDomainError("Kategori tarif tidak dikenali.", 400);
  }

  const code = assertNonEmptyText(data.code, "Kode tarif", 60).toUpperCase();
  const label = assertNonEmptyText(data.label, "Nama tarif", 160);
  const rateAmount = assertPositiveMoney(data.rateAmount, "Nominal tarif");
  const effectiveFrom = assertIsoDate(data.effectiveFrom, "Tanggal mulai berlaku");
  const effectiveTo = data.effectiveTo
    ? assertIsoDate(data.effectiveTo, "Tanggal berakhir")
    : null;
  if (effectiveTo && effectiveTo < effectiveFrom) {
    throw new PayrollDomainError(
      "Tanggal berakhir tarif tidak boleh lebih awal dari tanggal mulai berlaku.",
      400,
    );
  }

  const unit = data.unit as PayrollRateUnit;
  if (!ALLOWED_UNITS.includes(unit)) {
    throw new PayrollDomainError("Satuan tarif harus salah satu dari: hari, zak, dus.", 400);
  }

  let employeeId: string | null = null;
  let productVariant: string | null = null;

  if (rateCategory === "daily_machine") {
    employeeId = assertNonEmptyText(data.employeeId, "ID Karyawan", 64);
    if (unit !== "hari") {
      throw new PayrollDomainError("Tarif Harian Mesin harus bersatuan 'hari'.", 400);
    }
  } else if (rateCategory === "daily_standard") {
    if (unit !== "hari") {
      throw new PayrollDomainError("Tarif Harian Biasa harus bersatuan 'hari'.", 400);
    }
    const rawVariant = parseOptionalText(data.productVariant, 80);
    productVariant = rawVariant
      ? rawVariant.toLowerCase().replace(/[^a-z0-9_]+/g, "_")
      : null;
  } else {
    productVariant = assertNonEmptyText(
      data.productVariant,
      "Kode varian produk",
      80,
    )
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_");
    if (rateCategory === "piecework_kanji" && unit !== "zak") {
      throw new PayrollDomainError("Tarif Borongan Kanji harus bersatuan 'zak'.", 400);
    }
    if (rateCategory === "piecework_cinnamon" && unit !== "dus") {
      throw new PayrollDomainError("Tarif Borongan Kayu Manis harus bersatuan 'dus'.", 400);
    }
  }

  const reason = assertNonEmptyText(
    data.reason || "Penambahan tarif baru",
    "Alasan penetapan tarif",
    300,
  );
  const notes = parseOptionalText(data.notes, 500);

  return {
    rateCategory,
    code,
    label,
    employeeId,
    productVariant,
    unit,
    rateAmount,
    effectiveFrom,
    effectiveTo,
    notes,
    reason,
  };
}

export interface UpdateRatePayload {
  label?: string;
  rateAmount?: number;
  effectiveFrom?: string;
  effectiveTo?: string | null;
  isActive?: boolean;
  notes?: string | null;
  reason: string;
}

export function validateUpdateRatePayload(body: unknown): UpdateRatePayload {
  if (!body || typeof body !== "object") {
    throw new PayrollDomainError("Body permintaan tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;
  const reason = assertNonEmptyText(data.reason, "Alasan perubahan tarif", 300);

  const result: UpdateRatePayload = { reason };
  if (data.label !== undefined) {
    result.label = assertNonEmptyText(data.label, "Nama tarif", 160);
  }
  if (data.rateAmount !== undefined) {
    result.rateAmount = assertPositiveMoney(data.rateAmount, "Nominal tarif");
  }
  if (data.effectiveFrom !== undefined) {
    result.effectiveFrom = assertIsoDate(data.effectiveFrom, "Tanggal mulai berlaku");
  }
  if (data.effectiveTo !== undefined) {
    result.effectiveTo = data.effectiveTo
      ? assertIsoDate(data.effectiveTo, "Tanggal berakhir")
      : null;
  }
  if (data.isActive !== undefined) {
    if (typeof data.isActive !== "boolean") {
      throw new PayrollDomainError("Status aktif tarif harus berupa boolean.", 400);
    }
    result.isActive = data.isActive;
  }
  if (data.notes !== undefined) {
    result.notes = parseOptionalText(data.notes, 500);
  }
  return result;
}

export interface CreatePeriodPayload {
  title: string;
  startDate: string;
  endDate: string;
  notes: string | null;
}

export function validateCreatePeriodPayload(body: unknown): CreatePeriodPayload {
  if (!body || typeof body !== "object") {
    throw new PayrollDomainError("Body permintaan tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;
  const title = assertNonEmptyText(data.title, "Nama periode penggajian", 140);
  const startDate = assertIsoDate(data.startDate, "Tanggal mulai periode");
  const endDate = assertIsoDate(data.endDate, "Tanggal akhir periode");
  if (endDate < startDate) {
    throw new PayrollDomainError(
      "Tanggal akhir periode tidak boleh lebih awal dari tanggal mulai.",
      400,
    );
  }
  const notes = parseOptionalText(data.notes, 500);
  return { title, startDate, endDate, notes };
}

export interface UpdateActivityRulePayload {
  id: string;
  payrollScheme: PayrollScheme;
  isActive: boolean;
  notes: string | null;
}

export function validateUpdateActivityRulePayload(
  body: unknown,
): UpdateActivityRulePayload {
  if (!body || typeof body !== "object") {
    throw new PayrollDomainError("Body permintaan tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;
  const id = assertUuid(data.id, "ID aturan aktivitas");
  const payrollScheme = data.payrollScheme as PayrollScheme;
  if (!ALLOWED_SCHEMES.includes(payrollScheme)) {
    throw new PayrollDomainError("Skema penggajian tidak valid.", 400);
  }
  if (typeof data.isActive !== "boolean") {
    throw new PayrollDomainError("Status aktif aturan harus berupa boolean.", 400);
  }
  const notes = parseOptionalText(data.notes, 400);
  return { id, payrollScheme, isActive: data.isActive, notes };
}

export interface CreateManualPieceworkPayload {
  periodId: string;
  workDate: string;
  payrollScheme: PayrollPieceworkScheme;
  productVariant: string;
  productLabel: string;
  outputQuantity: number;
  outputUnit: "zak" | "dus";
  participantEmployeeIds: string[];
}

export function validateCreateManualPieceworkPayload(
  body: unknown,
): CreateManualPieceworkPayload {
  if (!body || typeof body !== "object") {
    throw new PayrollDomainError("Body permintaan tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;
  const periodId = assertUuid(data.periodId, "ID periode penggajian");
  const workDate = assertIsoDate(data.workDate, "Tanggal produksi");
  const payrollScheme = data.payrollScheme as PayrollPieceworkScheme;
  if (payrollScheme !== "piecework_kanji" && payrollScheme !== "piecework_cinnamon") {
    throw new PayrollDomainError(
      "Skema borongan harus piecework_kanji atau piecework_cinnamon.",
      400,
    );
  }
  const productVariant = assertNonEmptyText(data.productVariant, "Varian produk", 80)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_");
  const productLabel = assertNonEmptyText(data.productLabel, "Nama produk", 160);
  const outputQuantity = assertPositiveMoney(data.outputQuantity, "Jumlah hasil produksi");
  const outputUnit = data.outputUnit;
  if (outputUnit !== "zak" && outputUnit !== "dus") {
    throw new PayrollDomainError("Satuan produksi borongan harus 'zak' atau 'dus'.", 400);
  }
  const rawParticipants = Array.isArray(data.participantEmployeeIds)
    ? data.participantEmployeeIds
    : [];
  const participantEmployeeIds = [
    ...new Set(
      rawParticipants
        .filter((item): item is string => typeof item === "string" && item.trim() !== "")
        .map((item) => item.trim()),
    ),
  ];

  return {
    periodId,
    workDate,
    payrollScheme,
    productVariant,
    productLabel,
    outputQuantity,
    outputUnit,
    participantEmployeeIds,
  };
}

export interface TransitionPeriodStatusPayload {
  targetStatus: PayrollPeriodStatus;
  reason: string | null;
}

export function validateTransitionPeriodStatusPayload(
  body: unknown,
): TransitionPeriodStatusPayload {
  if (!body || typeof body !== "object") {
    throw new PayrollDomainError("Body permintaan tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;
  const targetStatus = data.targetStatus as PayrollPeriodStatus;
  const allowed: readonly PayrollPeriodStatus[] = [
    "reviewed",
    "approved",
    "paid",
    "revision_requested",
  ];
  if (!allowed.includes(targetStatus)) {
    throw new PayrollDomainError("Status tujuan periode tidak valid.", 400);
  }
  const reason = parseOptionalText(data.reason, 400);
  if (targetStatus === "revision_requested" && !reason) {
    throw new PayrollDomainError(
      "Alasan pengembalian revisi wajib diisi.",
      400,
    );
  }
  return { targetStatus, reason };
}

export interface CreateAdjustmentPayload {
  periodId: string;
  employeeId: string;
  adjustmentType: PayrollAdjustmentType;
  amount: number;
  reason: string;
}

export function validateCreateAdjustmentPayload(
  body: unknown,
): CreateAdjustmentPayload {
  if (!body || typeof body !== "object") {
    throw new PayrollDomainError("Body permintaan tidak valid.", 400);
  }
  const data = body as Record<string, unknown>;
  const periodId = assertUuid(data.periodId, "ID periode");
  const employeeId = assertNonEmptyText(data.employeeId, "ID karyawan", 64);
  const adjustmentType = data.adjustmentType as PayrollAdjustmentType;
  if (!ALLOWED_ADJUSTMENT_TYPES.includes(adjustmentType)) {
    throw new PayrollDomainError("Jenis koreksi tidak valid.", 400);
  }
  const amount = assertPositiveMoney(data.amount, "Nominal koreksi");
  const reason = assertNonEmptyText(data.reason, "Alasan koreksi", 400);
  return { periodId, employeeId, adjustmentType, amount, reason };
}
