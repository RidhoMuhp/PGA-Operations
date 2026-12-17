import {
  dividePieceworkUnrounded,
  multiplyQuantityByRate,
  roundRupiah,
  sumHighPrecisionMoney,
  sumMoney,
} from "@/lib/payroll/money";
import type { PayrollPieceworkScheme } from "@/types/payroll";

export type ManualDailyScheme = "daily_standard" | "daily_machine";

export type ManualPieceworkVariant =
  | "kanji_1kg"
  | "kanji_500gr"
  | "kanji_2kg"
  | "kanji_200gr"
  | "cinnamon_dus";

export type ManualPositionScheme =
  | "daily_standard"
  | "daily_machine"
  | "piecework_kanji"
  | "piecework_cinnamon";

export type ManualTransferRule =
  | "same_scheme_single_day"
  | "prorata_duration"
  | "highest_rate"
  | "follow_destination"
  | "combine_both"
  | "pending_hrd_review";

export interface ManualPositionOption {
  code: string;
  label: string;
  shortCode: string;
  scheme: ManualPositionScheme;
  pieceworkVariant?: ManualPieceworkVariant;
}

export interface ManualTestRates {
  dailyStandardRate: number;
  kanji1kgRate: number;
  kanji500grRate: number;
  kanji2kgRate: number;
  kanji200grRate: number;
  cinnamonDusRate: number;
}

export interface ManualTestEmployee {
  id: string;
  name: string;
  role: string;
  machineRate: number;
  expectedExcelPay: number | null;
}

export interface ManualTestDailyEntry {
  id: string;
  workDate: string;
  employeeId: string;
  scheme: ManualDailyScheme;
  activityLabel: string;
  days: number;
  notes: string;
}

export interface ManualTestPieceworkBatch {
  id: string;
  workDate: string;
  scheme: PayrollPieceworkScheme;
  productVariant: ManualPieceworkVariant;
  outputQuantity: number;
  /**
   * Effective divisor for team equal split.
   * Always >= participantEmployeeIds.length when participants are selected.
   */
  teamSize: number;
  participantEmployeeIds: string[];
  notes: string;
}

export interface ManualTestTransfer {
  id: string;
  workDate: string;
  employeeId: string;
  fromPositionCode: string;
  toPositionCode: string;
  startTime: string; // HH:mm (e.g. "08:00")
  transferTime: string; // HH:mm (e.g. "12:00")
  endTime: string; // HH:mm (e.g. "17:00")
  rule: ManualTransferRule;
  /** Used when fromPosition is Borongan */
  fromOutputQuantity?: number;
  fromTeamSize?: number;
  /** Used when toPosition is Borongan */
  toOutputQuantity?: number;
  toTeamSize?: number;
  notes: string;
}

export interface ManualTestAdjustment {
  id: string;
  employeeId: string;
  type: "addition" | "deduction";
  amount: number;
  reason: string;
}

export interface ManualTestDataset {
  periodLabel: string;
  rates: ManualTestRates;
  employees: ManualTestEmployee[];
  dailyEntries: ManualTestDailyEntry[];
  pieceworkBatches: ManualTestPieceworkBatch[];
  transfers: ManualTestTransfer[];
  adjustments: ManualTestAdjustment[];
}

export interface ManualTestBatchResult {
  id: string;
  workDate: string;
  scheme: PayrollPieceworkScheme;
  productVariant: ManualPieceworkVariant;
  productLabel: string;
  outputQuantity: number;
  outputUnit: "zak" | "dus";
  rateApplied: number;
  totalProductionValue: number;
  effectiveTeamSize: number;
  perWorkerUnrounded: number;
  participantEmployeeIds: string[];
  notes: string;
}

export interface ManualTestTransferResult {
  id: string;
  workDate: string;
  employeeId: string;
  fromPosition: ManualPositionOption;
  toPosition: ManualPositionOption;
  startTime: string;
  transferTime: string;
  endTime: string;
  fromMinutes: number;
  toMinutes: number;
  totalMinutes: number;
  transferCategory:
    | "same_scheme"
    | "cross_daily"
    | "daily_piecework"
    | "cross_piecework";
  rule: ManualTransferRule;
  dailyStandardDays: number;
  dailyStandardAmount: number;
  dailyMachineDays: number;
  dailyMachineAmount: number;
  pieceworkUnroundedAmount: number;
  pieceworkSegmentsCount: number;
  totalTransferRawAmount: number;
  pendingReview: boolean;
  explanation: string;
  notes: string;
}

export interface ManualTestEmployeeResult {
  employeeId: string;
  employeeName: string;
  employeeRole: string;
  machineRate: number;
  dailyStandardDays: number;
  dailyStandardAmount: number;
  dailyMachineDays: number;
  dailyMachineAmount: number;
  pieceworkBatchCount: number;
  pieceworkUnroundedAmount: number;
  transferCount: number;
  pendingReviewCount: number;
  adjustmentAmount: number;
  totalRawPay: number;
  totalRoundedPay: number;
  expectedExcelPay: number | null;
  excelDiff: number | null;
  excelMatchStatus: "match" | "mismatch" | "none";
}

export interface ManualTestCalculationResult {
  batches: ManualTestBatchResult[];
  transfers: ManualTestTransferResult[];
  employees: ManualTestEmployeeResult[];
  totals: {
    dailyStandardAmount: number;
    dailyMachineAmount: number;
    pieceworkGrossTotal: number;
    pieceworkAllocatedUnrounded: number;
    adjustmentAmount: number;
    totalRoundedPay: number;
  };
}

export const DEFAULT_MANUAL_TEST_RATES: ManualTestRates = {
  dailyStandardRate: 131_000,
  kanji1kgRate: 455,
  kanji500grRate: 565,
  kanji2kgRate: 538,
  kanji200grRate: 0,
  cinnamonDusRate: 38_400,
};

export const MANUAL_PIECEWORK_VARIANTS: {
  variant: ManualPieceworkVariant;
  scheme: PayrollPieceworkScheme;
  label: string;
  unit: "zak" | "dus";
}[] = [
  {
    variant: "kanji_1kg",
    scheme: "piecework_kanji",
    label: "Borongan Kanji 1 kg",
    unit: "zak",
  },
  {
    variant: "kanji_500gr",
    scheme: "piecework_kanji",
    label: "Borongan Kanji 1/2 kg (500 gr)",
    unit: "zak",
  },
  {
    variant: "kanji_2kg",
    scheme: "piecework_kanji",
    label: "Borongan Kanji 2 kg",
    unit: "zak",
  },
  {
    variant: "kanji_200gr",
    scheme: "piecework_kanji",
    label: "Borongan Kanji 200 gr",
    unit: "zak",
  },
  {
    variant: "cinnamon_dus",
    scheme: "piecework_cinnamon",
    label: "Borongan Kayu Manis",
    unit: "dus",
  },
];

export const MANUAL_POSITION_OPTIONS: ManualPositionOption[] = [
  // Harian Biasa
  {
    code: "kebersihan",
    label: "Kebersihan",
    shortCode: "KBR",
    scheme: "daily_standard",
  },
  {
    code: "sapu_mobil",
    label: "Sapu Mobil",
    shortCode: "SPM",
    scheme: "daily_standard",
  },
  // Harian Mesin
  {
    code: "operator_mesin",
    label: "Operator Mesin",
    shortCode: "OPM",
    scheme: "daily_machine",
  },
  {
    code: "teknisi",
    label: "Teknisi",
    shortCode: "TKN",
    scheme: "daily_machine",
  },
  {
    code: "helper_gudang",
    label: "Helper Gudang",
    shortCode: "HGD",
    scheme: "daily_machine",
  },
  {
    code: "helper_teknisi",
    label: "Helper Teknisi",
    shortCode: "HTK",
    scheme: "daily_machine",
  },
  {
    code: "forklift",
    label: "Forklift",
    shortCode: "FKL",
    scheme: "daily_machine",
  },
  {
    code: "ayak",
    label: "Ayak",
    shortCode: "AYK",
    scheme: "daily_machine",
  },
  {
    code: "press_plastik",
    label: "Press Plastik",
    shortCode: "PRP",
    scheme: "daily_machine",
  },
  {
    code: "lipat_karung",
    label: "Lipat Karung",
    shortCode: "LPK",
    scheme: "daily_machine",
  },
  {
    code: "pallet_bahan_baku",
    label: "Pallet Bahan Baku",
    shortCode: "PLB",
    scheme: "daily_machine",
  },
  {
    code: "tukang_kebun",
    label: "Tukang Kebun",
    shortCode: "TKB",
    scheme: "daily_machine",
  },
  // Borongan
  {
    code: "borongan_kanji_1kg",
    label: "Borongan Kanji 1 kg",
    shortCode: "KJ1",
    scheme: "piecework_kanji",
    pieceworkVariant: "kanji_1kg",
  },
  {
    code: "borongan_kanji_500gr",
    label: "Borongan Kanji 1/2 kg",
    shortCode: "KJ05",
    scheme: "piecework_kanji",
    pieceworkVariant: "kanji_500gr",
  },
  {
    code: "borongan_kanji_2kg",
    label: "Borongan Kanji 2 kg",
    shortCode: "KJ2",
    scheme: "piecework_kanji",
    pieceworkVariant: "kanji_2kg",
  },
  {
    code: "borongan_kanji_200gr",
    label: "Borongan Kanji 200 gr",
    shortCode: "KJ02",
    scheme: "piecework_kanji",
    pieceworkVariant: "kanji_200gr",
  },
  {
    code: "borongan_kayu_manis",
    label: "Borongan Kayu Manis",
    shortCode: "KM",
    scheme: "piecework_cinnamon",
    pieceworkVariant: "cinnamon_dus",
  },
];

export const MANUAL_TRANSFER_RULE_META: Record<
  ManualTransferRule,
  { label: string; description: string }
> = {
  same_scheme_single_day: {
    label: "Skema Sama (1 Hari Penuh · Anti Ganda)",
    description:
      "Perpindahan dalam skema harian yang sama (mis. Helper Gudang → Forklift) tetap dihitung 1 hari kerja penuh.",
  },
  prorata_duration: {
    label: "Proporsional Jam Kerja (Prorata Durasi)",
    description:
      "Segmen harian dihitung sesuai proporsi menit kerja (menit segmen ÷ total menit), segmen borongan dihitung sesuai hasil borongan.",
  },
  highest_rate: {
    label: "Tarif Tertinggi (1 Hari Penuh)",
    description:
      "Untuk perpindahan Harian Biasa ↔ Harian Mesin dalam 1 hari, dibayar 1 hari penuh memakai tarif yang lebih tinggi.",
  },
  follow_destination: {
    label: "Ikut Posisi Tujuan (1 Hari Penuh)",
    description:
      "Dibayar penuh mengikuti skema/tarif posisi tujuan akhir pada hari tersebut.",
  },
  combine_both: {
    label: "Gabung Penuh Posisi Awal + Tujuan",
    description:
      "Menjumlahkan penuh upah posisi awal (1 hari harian / hasil borongan) dan posisi tujuan dalam hari yang sama.",
  },
  pending_hrd_review: {
    label: "Tahan Validasi HRD (Rp0 Sementara)",
    description:
      "Meniru mode konservatif engine PGA: perpindahan lintas skema ditandai menunggu keputusan HRD tanpa asumsi otomatis.",
  },
};

export function getPositionOption(code: string): ManualPositionOption {
  return (
    MANUAL_POSITION_OPTIONS.find((item) => item.code === code) ??
    MANUAL_POSITION_OPTIONS[0]
  );
}

export function isPieceworkPosition(pos: ManualPositionOption): boolean {
  return (
    pos.scheme === "piecework_kanji" || pos.scheme === "piecework_cinnamon"
  );
}

export function getPieceworkVariantMeta(variant: ManualPieceworkVariant) {
  return (
    MANUAL_PIECEWORK_VARIANTS.find((item) => item.variant === variant) ??
    MANUAL_PIECEWORK_VARIANTS[0]
  );
}

export function getRateForVariant(
  rates: ManualTestRates,
  variant: ManualPieceworkVariant,
): number {
  switch (variant) {
    case "kanji_1kg":
      return rates.kanji1kgRate;
    case "kanji_500gr":
      return rates.kanji500grRate;
    case "kanji_2kg":
      return rates.kanji2kgRate;
    case "kanji_200gr":
      return rates.kanji200grRate;
    case "cinnamon_dus":
      return rates.cinnamonDusRate;
  }
}

export function parseClockMinutes(clock: string): number {
  const match = /^(\d{1,2}):(\d{2})$/.exec(clock.trim());
  if (!match) return 0;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return 0;
  return hours * 60 + minutes;
}

export function formatMinutesAsDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}j`;
  return `${hrs}j ${mins}m`;
}

export function classifyTransferPair(
  fromPos: ManualPositionOption,
  toPos: ManualPositionOption,
): ManualTestTransferResult["transferCategory"] {
  const fromPw = isPieceworkPosition(fromPos);
  const toPw = isPieceworkPosition(toPos);
  if (!fromPw && !toPw) {
    return fromPos.scheme === toPos.scheme ? "same_scheme" : "cross_daily";
  }
  if (fromPw && toPw) return "cross_piecework";
  return "daily_piecework";
}

export function suggestDefaultTransferRule(
  fromPos: ManualPositionOption,
  toPos: ManualPositionOption,
): ManualTransferRule {
  const category = classifyTransferPair(fromPos, toPos);
  if (category === "same_scheme") return "same_scheme_single_day";
  if (category === "cross_piecework") return "combine_both";
  return "prorata_duration";
}

function getDailyRateForPosition(
  pos: ManualPositionOption,
  rates: ManualTestRates,
  employeeMachineRate: number,
): number {
  if (pos.scheme === "daily_standard") return Math.max(0, rates.dailyStandardRate);
  if (pos.scheme === "daily_machine") return Math.max(0, employeeMachineRate);
  return 0;
}

function calculatePieceworkSegmentShare(
  pos: ManualPositionOption,
  rates: ManualTestRates,
  qty: number | undefined,
  teamSize: number | undefined,
): number {
  if (!pos.pieceworkVariant) return 0;
  const safeQty = Math.max(0, Number.isFinite(qty ?? 0) ? (qty ?? 0) : 0);
  const safeTeam = Math.max(
    1,
    Math.floor(Number.isFinite(teamSize ?? 1) ? (teamSize ?? 1) : 1),
  );
  const rate = Math.max(0, getRateForVariant(rates, pos.pieceworkVariant));
  if (safeQty <= 0 || rate <= 0) return 0;
  const gross = multiplyQuantityByRate(safeQty, rate);
  return dividePieceworkUnrounded(gross, safeTeam);
}

/**
 * Computes exact decimal-safe contribution of a single same-day position transfer.
 * Preserves 6-decimal precision without daily rounding; rounding occurs only once at period total.
 */
export function calculateTransferContribution(
  transfer: ManualTestTransfer,
  rates: ManualTestRates,
  employeeMachineRate: number,
): ManualTestTransferResult {
  const fromPosition = getPositionOption(transfer.fromPositionCode);
  const toPosition = getPositionOption(transfer.toPositionCode);
  const startMin = parseClockMinutes(transfer.startTime);
  const transferMin = parseClockMinutes(transfer.transferTime);
  const endMin = parseClockMinutes(transfer.endTime);

  const fromMinutes = Math.max(0, transferMin - startMin);
  const toMinutes = Math.max(0, endMin - transferMin);
  const totalMinutes = Math.max(1, fromMinutes + toMinutes);
  const transferCategory = classifyTransferPair(fromPosition, toPosition);

  const fromIsPw = isPieceworkPosition(fromPosition);
  const toIsPw = isPieceworkPosition(toPosition);
  const fromDailyRate = getDailyRateForPosition(
    fromPosition,
    rates,
    employeeMachineRate,
  );
  const toDailyRate = getDailyRateForPosition(
    toPosition,
    rates,
    employeeMachineRate,
  );
  const fromPwShare = fromIsPw
    ? calculatePieceworkSegmentShare(
        fromPosition,
        rates,
        transfer.fromOutputQuantity,
        transfer.fromTeamSize,
      )
    : 0;
  const toPwShare = toIsPw
    ? calculatePieceworkSegmentShare(
        toPosition,
        rates,
        transfer.toOutputQuantity,
        transfer.toTeamSize,
      )
    : 0;

  let dailyStandardDays = 0;
  let dailyStandardAmount = 0;
  let dailyMachineDays = 0;
  let dailyMachineAmount = 0;
  let pieceworkUnroundedAmount = 0;
  let pieceworkSegmentsCount = 0;
  let pendingReview = false;
  let explanation = "";

  const addDailyPortion = (
    scheme: ManualPositionScheme,
    fractionDays: number,
    amount: number,
  ) => {
    if (scheme === "daily_standard") {
      dailyStandardDays = Number((dailyStandardDays + fractionDays).toFixed(4));
      dailyStandardAmount = sumHighPrecisionMoney([dailyStandardAmount, amount]);
    } else if (scheme === "daily_machine") {
      dailyMachineDays = Number((dailyMachineDays + fractionDays).toFixed(4));
      dailyMachineAmount = sumHighPrecisionMoney([dailyMachineAmount, amount]);
    }
  };

  if (transfer.rule === "pending_hrd_review") {
    pendingReview = true;
    explanation = `Perpindahan ${fromPosition.label} → ${toPosition.label} ditahan (Rp0 sementara) menunggu validasi HRD.`;
  } else if (transfer.rule === "same_scheme_single_day" && !fromIsPw && !toIsPw) {
    // 1 hari penuh (anti perhitungan ganda)
    const appliedPos = fromPosition;
    addDailyPortion(appliedPos.scheme, 1, fromDailyRate);
    explanation = `${fromPosition.label} (${formatMinutesAsDuration(fromMinutes)}) → ${toPosition.label} (${formatMinutesAsDuration(toMinutes)}): 1 hari penuh tanpa hitung ganda.`;
  } else if (transfer.rule === "highest_rate" && !fromIsPw && !toIsPw) {
    const winner = toDailyRate > fromDailyRate ? toPosition : fromPosition;
    const winnerRate = Math.max(fromDailyRate, toDailyRate);
    addDailyPortion(winner.scheme, 1, winnerRate);
    explanation = `Menggunakan tarif tertinggi (${winner.label}) untuk 1 hari kerja penuh.`;
  } else if (transfer.rule === "follow_destination") {
    if (toIsPw) {
      pieceworkUnroundedAmount = toPwShare;
      pieceworkSegmentsCount = 1;
      explanation = `Mengikuti posisi tujuan (${toPosition.label}) tanpa pembulatan harian.`;
    } else {
      addDailyPortion(toPosition.scheme, 1, toDailyRate);
      explanation = `Mengikuti posisi tujuan (${toPosition.label}) sebesar 1 hari kerja penuh.`;
    }
  } else if (transfer.rule === "combine_both") {
    if (fromIsPw) {
      pieceworkUnroundedAmount = sumHighPrecisionMoney([
        pieceworkUnroundedAmount,
        fromPwShare,
      ]);
      pieceworkSegmentsCount += 1;
    } else {
      addDailyPortion(fromPosition.scheme, 1, fromDailyRate);
    }
    if (toIsPw) {
      pieceworkUnroundedAmount = sumHighPrecisionMoney([
        pieceworkUnroundedAmount,
        toPwShare,
      ]);
      pieceworkSegmentsCount += 1;
    } else {
      addDailyPortion(toPosition.scheme, 1, toDailyRate);
    }
    explanation = `Gabung penuh posisi awal (${fromPosition.label}) + posisi tujuan (${toPosition.label}).`;
  } else {
    // Default / prorata_duration
    if (fromIsPw) {
      pieceworkUnroundedAmount = sumHighPrecisionMoney([
        pieceworkUnroundedAmount,
        fromPwShare,
      ]);
      pieceworkSegmentsCount += 1;
    } else if (fromMinutes > 0) {
      const fromAmount = dividePieceworkUnrounded(
        multiplyQuantityByRate(fromMinutes, fromDailyRate),
        totalMinutes,
      );
      addDailyPortion(fromPosition.scheme, fromMinutes / totalMinutes, fromAmount);
    }

    if (toIsPw) {
      pieceworkUnroundedAmount = sumHighPrecisionMoney([
        pieceworkUnroundedAmount,
        toPwShare,
      ]);
      pieceworkSegmentsCount += 1;
    } else if (toMinutes > 0) {
      const toAmount = dividePieceworkUnrounded(
        multiplyQuantityByRate(toMinutes, toDailyRate),
        totalMinutes,
      );
      addDailyPortion(toPosition.scheme, toMinutes / totalMinutes, toAmount);
    }

    explanation = `Prorata durasi: ${fromPosition.label} (${formatMinutesAsDuration(fromMinutes)}) → ${toPosition.label} (${formatMinutesAsDuration(toMinutes)}) dari total ${formatMinutesAsDuration(totalMinutes)}.`;
  }

  const totalTransferRawAmount = sumHighPrecisionMoney([
    dailyStandardAmount,
    dailyMachineAmount,
    pieceworkUnroundedAmount,
  ]);

  return {
    id: transfer.id,
    workDate: transfer.workDate,
    employeeId: transfer.employeeId,
    fromPosition,
    toPosition,
    startTime: transfer.startTime,
    transferTime: transfer.transferTime,
    endTime: transfer.endTime,
    fromMinutes,
    toMinutes,
    totalMinutes,
    transferCategory,
    rule: transfer.rule,
    dailyStandardDays,
    dailyStandardAmount,
    dailyMachineDays,
    dailyMachineAmount,
    pieceworkUnroundedAmount,
    pieceworkSegmentsCount,
    totalTransferRawAmount,
    pendingReview,
    explanation,
    notes: transfer.notes,
  };
}

/**
 * Pure calculation engine for Manual Payroll Testing.
 * Uses the EXACT SAME decimal-safe BigInt math and HRD rounding rules
 * as production payroll (`src/lib/payroll/engine.ts`):
 * - Daily piecework & prorata transfer shares preserve 6-decimal micro-Rupiah precision (NO daily rounding).
 * - Rounding (`roundRupiah`) is applied ONLY once on each employee's final accumulated period total.
 * - Total employee pay = Harian Biasa + Harian Mesin + Borongan + Perpindahan Posisi + Koreksi.
 */
export function calculateManualPayrollTest(
  dataset: ManualTestDataset,
): ManualTestCalculationResult {
  const employeeMap = new Map<string, ManualTestEmployee>();
  for (const emp of dataset.employees) {
    employeeMap.set(emp.id, emp);
  }

  const batchResults: ManualTestBatchResult[] = dataset.pieceworkBatches.map(
    (batch) => {
      const meta = getPieceworkVariantMeta(batch.productVariant);
      const rateApplied = Math.max(
        0,
        getRateForVariant(dataset.rates, batch.productVariant),
      );
      const qty = Math.max(
        0,
        Number.isFinite(batch.outputQuantity) ? batch.outputQuantity : 0,
      );
      const totalProductionValue = multiplyQuantityByRate(qty, rateApplied);

      const validParticipants = [...new Set(batch.participantEmployeeIds)].filter(
        (id) => employeeMap.has(id),
      );
      const effectiveTeamSize = Math.max(
        validParticipants.length,
        Math.floor(Number.isFinite(batch.teamSize) ? batch.teamSize : 0),
      );

      const perWorkerUnrounded =
        effectiveTeamSize > 0
          ? dividePieceworkUnrounded(totalProductionValue, effectiveTeamSize)
          : 0;

      return {
        id: batch.id,
        workDate: batch.workDate,
        scheme: meta.scheme,
        productVariant: batch.productVariant,
        productLabel: meta.label,
        outputQuantity: qty,
        outputUnit: meta.unit,
        rateApplied,
        totalProductionValue,
        effectiveTeamSize,
        perWorkerUnrounded,
        participantEmployeeIds: validParticipants,
        notes: batch.notes,
      };
    },
  );

  const safeTransfers = dataset.transfers ?? [];
  const transferResults: ManualTestTransferResult[] = safeTransfers
    .filter((t) => employeeMap.has(t.employeeId))
    .map((t) => {
      const emp = employeeMap.get(t.employeeId)!;
      return calculateTransferContribution(t, dataset.rates, emp.machineRate);
    });

  const employeeResults: ManualTestEmployeeResult[] = dataset.employees.map((emp) => {
    const empDaily = dataset.dailyEntries.filter(
      (entry) => entry.employeeId === emp.id,
    );
    const stdEntries = empDaily.filter((entry) => entry.scheme === "daily_standard");
    const machineEntries = empDaily.filter(
      (entry) => entry.scheme === "daily_machine",
    );

    const empTransfers = transferResults.filter((t) => t.employeeId === emp.id);

    const dailyStandardDays = Number(
      (
        stdEntries.reduce((sum, entry) => sum + Math.max(0, entry.days), 0) +
        empTransfers.reduce((sum, t) => sum + t.dailyStandardDays, 0)
      ).toFixed(4),
    );
    const dailyStandardAmount = sumHighPrecisionMoney([
      ...stdEntries.map((entry) =>
        multiplyQuantityByRate(
          Math.max(0, entry.days),
          Math.max(0, dataset.rates.dailyStandardRate),
        ),
      ),
      ...empTransfers.map((t) => t.dailyStandardAmount),
    ]);

    const dailyMachineDays = Number(
      (
        machineEntries.reduce((sum, entry) => sum + Math.max(0, entry.days), 0) +
        empTransfers.reduce((sum, t) => sum + t.dailyMachineDays, 0)
      ).toFixed(4),
    );
    const dailyMachineAmount = sumHighPrecisionMoney([
      ...machineEntries.map((entry) =>
        multiplyQuantityByRate(
          Math.max(0, entry.days),
          Math.max(0, emp.machineRate),
        ),
      ),
      ...empTransfers.map((t) => t.dailyMachineAmount),
    ]);

    const empBatches = batchResults.filter((batch) =>
      batch.participantEmployeeIds.includes(emp.id),
    );
    const pieceworkBatchCount =
      empBatches.length +
      empTransfers.reduce((sum, t) => sum + t.pieceworkSegmentsCount, 0);
    const pieceworkUnroundedAmount = sumHighPrecisionMoney([
      ...empBatches.map((batch) => batch.perWorkerUnrounded),
      ...empTransfers.map((t) => t.pieceworkUnroundedAmount),
    ]);

    const transferCount = empTransfers.length;
    const pendingReviewCount = empTransfers.filter((t) => t.pendingReview).length;

    const empAdjustments = dataset.adjustments.filter(
      (adj) => adj.employeeId === emp.id,
    );
    const adjustmentAmount = sumMoney(
      empAdjustments.map((adj) => {
        const val = Math.max(0, Number.isFinite(adj.amount) ? adj.amount : 0);
        return adj.type === "deduction" ? -val : val;
      }),
    );

    const totalRawPay = sumHighPrecisionMoney([
      dailyStandardAmount,
      dailyMachineAmount,
      pieceworkUnroundedAmount,
      adjustmentAmount,
    ]);
    const totalRoundedPay = roundRupiah(totalRawPay);

    const hasExpected =
      emp.expectedExcelPay !== null && Number.isFinite(emp.expectedExcelPay);
    const excelDiff = hasExpected
      ? totalRoundedPay - (emp.expectedExcelPay as number)
      : null;
    const excelMatchStatus: ManualTestEmployeeResult["excelMatchStatus"] =
      hasExpected ? (excelDiff === 0 ? "match" : "mismatch") : "none";

    return {
      employeeId: emp.id,
      employeeName: emp.name,
      employeeRole: emp.role,
      machineRate: emp.machineRate,
      dailyStandardDays,
      dailyStandardAmount,
      dailyMachineDays,
      dailyMachineAmount,
      pieceworkBatchCount,
      pieceworkUnroundedAmount,
      transferCount,
      pendingReviewCount,
      adjustmentAmount,
      totalRawPay,
      totalRoundedPay,
      expectedExcelPay: emp.expectedExcelPay,
      excelDiff,
      excelMatchStatus,
    };
  });

  return {
    batches: batchResults,
    transfers: transferResults,
    employees: employeeResults,
    totals: {
      dailyStandardAmount: sumHighPrecisionMoney(
        employeeResults.map((e) => e.dailyStandardAmount),
      ),
      dailyMachineAmount: sumHighPrecisionMoney(
        employeeResults.map((e) => e.dailyMachineAmount),
      ),
      pieceworkGrossTotal: sumMoney(
        batchResults.map((b) => b.totalProductionValue),
      ),
      pieceworkAllocatedUnrounded: sumHighPrecisionMoney(
        employeeResults.map((e) => e.pieceworkUnroundedAmount),
      ),
      adjustmentAmount: sumMoney(employeeResults.map((e) => e.adjustmentAmount)),
      totalRoundedPay: sumMoney(employeeResults.map((e) => e.totalRoundedPay)),
    },
  };
}

export function createEmptyManualTestDataset(
  rates: ManualTestRates = DEFAULT_MANUAL_TEST_RATES,
): ManualTestDataset {
  return {
    periodLabel: "Uji Manual Mingguan (6 Hari Kerja)",
    rates: { ...rates },
    employees: [],
    dailyEntries: [],
    pieceworkBatches: [],
    transfers: [],
    adjustments: [],
  };
}

export function createAsriantiSingleDayPreset(
  rates: ManualTestRates = DEFAULT_MANUAL_TEST_RATES,
): ManualTestDataset {
  return {
    periodLabel: "Uji Manual — Kanji 1 kg (11 Des 2026 · 1 Hari)",
    rates: { ...rates },
    employees: [
      {
        id: "TEST-ASRIANTI",
        name: "Asrianti",
        role: "Staff Produksi Kanji",
        machineRate: 140_000,
        expectedExcelPay: 161_471,
      },
    ],
    dailyEntries: [],
    pieceworkBatches: [
      {
        id: "batch-asrianti-d1",
        workDate: "2026-12-11",
        scheme: "piecework_kanji",
        productVariant: "kanji_1kg",
        outputQuantity: 6033,
        teamSize: 17,
        participantEmployeeIds: ["TEST-ASRIANTI"],
        notes: "Tim produksi Kanji 1 kg (17 orang, 6.033 zak)",
      },
    ],
    transfers: [],
    adjustments: [],
  };
}

export function createAsriantiSixDaysPreset(
  rates: ManualTestRates = DEFAULT_MANUAL_TEST_RATES,
): ManualTestDataset {
  const dates = [
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
    "2026-12-10",
    "2026-12-11",
    "2026-12-12",
  ];
  return {
    periodLabel: "Uji Manual — Kanji 1 kg (6 Hari Kerja · Pembulatan Hari ke-6)",
    rates: { ...rates },
    employees: [
      {
        id: "TEST-ASRIANTI",
        name: "Asrianti",
        role: "Staff Produksi Kanji",
        machineRate: 140_000,
        expectedExcelPay: 968_829,
      },
    ],
    dailyEntries: [],
    pieceworkBatches: dates.map((workDate, idx) => ({
      id: `batch-asrianti-6d-${idx + 1}`,
      workDate,
      scheme: "piecework_kanji",
      productVariant: "kanji_1kg",
      outputQuantity: 6033,
      teamSize: 17,
      participantEmployeeIds: ["TEST-ASRIANTI"],
      notes: `Hari ke-${idx + 1} · Tim 17 orang · 6.033 zak`,
    })),
    transfers: [],
    adjustments: [],
  };
}

export function createMixedActivitiesPreset(
  rates: ManualTestRates = DEFAULT_MANUAL_TEST_RATES,
): ManualTestDataset {
  return {
    periodLabel: "Uji Manual — Campuran Harian Biasa, Harian Mesin & Borongan",
    rates: { ...rates },
    employees: [
      {
        id: "TEST-ASRIANTI",
        name: "Asrianti",
        role: "Staff Produksi & Operasional",
        machineRate: 150_000,
        expectedExcelPay: 926_886,
      },
      {
        id: "TEST-BUDI",
        name: "Budi Santoso",
        role: "Operator Mesin",
        machineRate: 165_000,
        expectedExcelPay: 990_000,
      },
      {
        id: "TEST-CITRA",
        name: "Citra Dewi",
        role: "Kebersihan",
        machineRate: 135_000,
        expectedExcelPay: 786_000,
      },
    ],
    dailyEntries: [
      {
        id: "d-asri-1",
        workDate: "2026-12-07",
        employeeId: "TEST-ASRIANTI",
        scheme: "daily_standard",
        activityLabel: "Kebersihan",
        days: 1,
        notes: "Hari ke-1 Harian Biasa",
      },
      {
        id: "d-asri-2",
        workDate: "2026-12-08",
        employeeId: "TEST-ASRIANTI",
        scheme: "daily_machine",
        activityLabel: "Helper Gudang",
        days: 1,
        notes: "Hari ke-2 Harian Mesin",
      },
      {
        id: "d-budi-1",
        workDate: "2026-12-07",
        employeeId: "TEST-BUDI",
        scheme: "daily_machine",
        activityLabel: "Operator Mesin",
        days: 6,
        notes: "6 hari kerja Operator Mesin",
      },
      {
        id: "d-citra-1",
        workDate: "2026-12-07",
        employeeId: "TEST-CITRA",
        scheme: "daily_standard",
        activityLabel: "Kebersihan",
        days: 6,
        notes: "6 hari kerja Kebersihan",
      },
    ],
    pieceworkBatches: [
      "2026-12-09",
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ].map((workDate, idx) => ({
      id: `batch-mix-${idx + 1}`,
      workDate,
      scheme: "piecework_kanji",
      productVariant: "kanji_1kg",
      outputQuantity: 6033,
      teamSize: 17,
      participantEmployeeIds: ["TEST-ASRIANTI"],
      notes: `Hari ke-${idx + 3} Borongan Kanji 1 kg`,
    })),
    transfers: [],
    adjustments: [],
  };
}

export function createPositionTransferPreset(
  rates: ManualTestRates = DEFAULT_MANUAL_TEST_RATES,
): ManualTestDataset {
  return {
    periodLabel: "Uji Manual — Skema Perpindahan Posisi dalam 1 Hari",
    rates: { ...rates },
    employees: [
      {
        id: "TEST-ANDI",
        name: "Andi Pratama",
        role: "Helper Gudang / Forklift",
        machineRate: 150_000,
        expectedExcelPay: 150_000,
      },
      {
        id: "TEST-DINA",
        name: "Dina Sari",
        role: "Kebersihan / Helper Gudang",
        machineRate: 150_000,
        expectedExcelPay: 141_556,
      },
      {
        id: "TEST-ASRIANTI",
        name: "Asrianti",
        role: "Operator Mesin / Kanji 1 kg",
        machineRate: 150_000,
        expectedExcelPay: 211_471,
      },
    ],
    dailyEntries: [],
    pieceworkBatches: [],
    transfers: [
      {
        id: "tr-same-scheme-1",
        workDate: "2026-12-11",
        employeeId: "TEST-ANDI",
        fromPositionCode: "helper_gudang",
        toPositionCode: "forklift",
        startTime: "08:00",
        transferTime: "12:00",
        endTime: "17:00",
        rule: "same_scheme_single_day",
        notes: "Pindah posisi dalam skema sama (Harian Mesin → Harian Mesin = tetap 1 hari)",
      },
      {
        id: "tr-cross-daily-1",
        workDate: "2026-12-11",
        employeeId: "TEST-DINA",
        fromPositionCode: "kebersihan",
        toPositionCode: "helper_gudang",
        startTime: "08:00",
        transferTime: "12:00",
        endTime: "17:00",
        rule: "prorata_duration",
        notes: "Pindah lintas harian: Kebersihan 4 jam + Helper Gudang 5 jam (prorata)",
      },
      {
        id: "tr-daily-pw-1",
        workDate: "2026-12-11",
        employeeId: "TEST-ASRIANTI",
        fromPositionCode: "operator_mesin",
        toPositionCode: "borongan_kanji_1kg",
        startTime: "08:00",
        transferTime: "11:00",
        endTime: "17:00",
        rule: "prorata_duration",
        toOutputQuantity: 6033,
        toTeamSize: 17,
        notes: "Pindah dari Operator Mesin (3 jam) ke Borongan Kanji 1 kg (6.033 zak ÷ 17 org)",
      },
    ],
    adjustments: [],
  };
}

/** Sanitizes a CSV cell to prevent Excel/Spreadsheet CSV Formula Injection. */
export function sanitizeCsvCell(
  value: string | number | null | undefined,
): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildManualTestCsv(
  dataset: ManualTestDataset,
  result: ManualTestCalculationResult,
): string {
  const headers = [
    "Periode Uji",
    "ID Karyawan",
    "Nama Karyawan",
    "Posisi",
    "Hari (Harian Biasa)",
    "Upah Harian Biasa (Rp)",
    "Hari (Harian Mesin)",
    "Tarif Mesin (Rp)",
    "Upah Harian Mesin (Rp)",
    "Batch Borongan",
    "Upah Borongan Tanpa Bulat Harian (Rp)",
    "Jumlah Perpindahan Posisi",
    "Koreksi (Rp)",
    "Total Sebelum Bulat (Rp)",
    "Total Gaji Akhir Dibulatkan (Rp)",
    "Target Excel HRD (Rp)",
    "Selisih (Rp)",
    "Status Uji",
  ];

  const lines = [headers.map(sanitizeCsvCell).join(",")];
  for (const row of result.employees) {
    const statusText =
      row.excelMatchStatus === "match"
        ? "COCOK"
        : row.excelMatchStatus === "mismatch"
          ? "SELISIH"
          : "-";
    lines.push(
      [
        dataset.periodLabel,
        row.employeeId,
        row.employeeName,
        row.employeeRole,
        row.dailyStandardDays,
        row.dailyStandardAmount.toFixed(2),
        row.dailyMachineDays,
        row.machineRate,
        row.dailyMachineAmount.toFixed(2),
        row.pieceworkBatchCount,
        row.pieceworkUnroundedAmount.toFixed(6),
        row.transferCount,
        row.adjustmentAmount,
        row.totalRawPay.toFixed(6),
        row.totalRoundedPay,
        row.expectedExcelPay ?? "",
        row.excelDiff ?? "",
        statusText,
      ]
        .map(sanitizeCsvCell)
        .join(","),
    );
  }
  return lines.join("\r\n");
}
