import { dividePieceworkUnrounded } from "@/lib/payroll/money";
import type { PayrollPieceworkAllocationStatus } from "@/types/payroll";

export interface PieceworkParticipantInput {
  employeeId: string;
  attendanceRecordId: string | null;
  workRole: string | null;
  workDurationMinutes: number | null;
}

export interface PieceworkParticipantAllocation {
  employeeId: string;
  attendanceRecordId: string | null;
  workRole: string | null;
  workDurationMinutes: number | null;
  weightFactor: number | null;
  allocatedAmount: number | null;
  status: "pending_validation" | "allocated";
}

export interface PieceworkAllocationResult {
  allocationStatus: PayrollPieceworkAllocationStatus;
  allocationRuleCode: string | null;
  validationNote: string | null;
  participants: PieceworkParticipantAllocation[];
}

export interface PieceworkAllocationStrategy {
  readonly code: string;
  readonly label: string;
  allocate(input: {
    totalProductionValue: number;
    hasValidRate: boolean;
    participants: readonly PieceworkParticipantInput[];
  }): PieceworkAllocationResult;
}

/**
 * Confirmed HRD Rule for Borongan Allocation:
 * - Daily individual share = Total Nilai Produksi Bruto / Jumlah Pekerja Bertugas.
 * - NO daily rounding (stored at 6-decimal micro-Rupiah precision).
 * - Rounding is applied ONLY once after accumulating all workdays (day 6 / period total).
 */
export const EQUAL_SPLIT_UNROUNDED_DAILY_STRATEGY: PieceworkAllocationStrategy = {
  code: "equal_split_unrounded_daily",
  label: "Bagi Rata Tim (Tanpa Pembulatan Harian · Pembulatan Akhir Periode / Hari ke-6)",
  allocate({ totalProductionValue, hasValidRate, participants }) {
    if (!hasValidRate) {
      return {
        allocationStatus: "blocked_missing_rate",
        allocationRuleCode: null,
        validationNote:
          "Tarif borongan untuk varian produk ini belum aktif di Master Tarif.",
        participants: participants.map((p) => ({
          employeeId: p.employeeId,
          attendanceRecordId: p.attendanceRecordId,
          workRole: p.workRole,
          workDurationMinutes: p.workDurationMinutes,
          weightFactor: null,
          allocatedAmount: null,
          status: "pending_validation",
        })),
      };
    }

    if (participants.length === 0) {
      return {
        allocationStatus: "pending_validation",
        allocationRuleCode: null,
        validationNote:
          "Nilai produksi borongan terhitung, namun belum ada pekerja borongan tercatat pada tanggal ini. Menunggu validasi HRD.",
        participants: [],
      };
    }

    const perWorkerUnrounded = dividePieceworkUnrounded(
      totalProductionValue,
      participants.length,
    );
    const weightFactor = Number((1 / participants.length).toFixed(4));

    return {
      allocationStatus: "allocated",
      allocationRuleCode: "equal_split_unrounded_daily",
      validationNote: `Dibagi rata ke ${participants.length} pekerja tanpa pembulatan harian (pembulatan dilakukan setelah akumulasi hari ke-6 / akhir periode).`,
      participants: participants.map((p) => ({
        employeeId: p.employeeId,
        attendanceRecordId: p.attendanceRecordId,
        workRole: p.workRole,
        workDurationMinutes: p.workDurationMinutes,
        weightFactor,
        allocatedAmount: perWorkerUnrounded,
        status: "allocated",
      })),
    };
  },
};

/**
 * Fallback hold strategy when HRD explicitly marks a batch as pending manual validation.
 */
export const PENDING_VALIDATION_ALLOCATION_STRATEGY: PieceworkAllocationStrategy = {
  code: "pending_hrd_rule",
  label: "Menunggu Validasi Aturan Pembagian HRD",
  allocate({ hasValidRate, participants }) {
    const mappedParticipants: PieceworkParticipantAllocation[] = participants.map((p) => ({
      employeeId: p.employeeId,
      attendanceRecordId: p.attendanceRecordId,
      workRole: p.workRole,
      workDurationMinutes: p.workDurationMinutes,
      weightFactor: null,
      allocatedAmount: null,
      status: "pending_validation",
    }));

    if (!hasValidRate) {
      return {
        allocationStatus: "blocked_missing_rate",
        allocationRuleCode: null,
        validationNote:
          "Tarif borongan untuk varian produk ini belum aktif di Master Tarif.",
        participants: mappedParticipants,
      };
    }

    return {
      allocationStatus: "pending_validation",
      allocationRuleCode: null,
      validationNote:
        "Alokasi gaji individual menunggu validasi aturan pembagian dari HRD.",
      participants: mappedParticipants,
    };
  },
};

export function resolvePieceworkAllocationStrategy(
  ruleCode?: string | null,
): PieceworkAllocationStrategy {
  if (ruleCode === "pending_hrd_rule") {
    return PENDING_VALIDATION_ALLOCATION_STRATEGY;
  }
  return EQUAL_SPLIT_UNROUNDED_DAILY_STRATEGY;
}
