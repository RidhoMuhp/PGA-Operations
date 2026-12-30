import {
  attendanceStatusOptions,
  type AttendanceRecord,
  type AttendanceRole,
  type DivisionId,
  type Employee,
  type ProductionTypeId,
  type StaffAttendanceDivision,
} from "@/types/operations";
import {
  CLEANING_WORK_UNIT_TERMINAL_ID,
  FORKLIFT_TERMINAL_ID,
  GENERAL_ATTENDANCE_TERMINAL_ID,
  getAttendanceTerminal,
  isTapiocaProductionTypeId,
  PALLET_MATERIAL_TERMINAL_ID,
  SACK_FOLDING_TERMINAL_ID,
} from "@/data/mockOperations";

/**
 * Standard operational work hours (WITA / Asia/Makassar, UTC+8):
 * - Work start: 08:00
 * - Late scan tolerance: 15 minutes (up to 08:15 is On Time; 08:16+ is Late)
 * - Work end: 17:00
 */
export const WORK_SCHEDULE_RULE = {
  startHour: 8,
  startMinute: 0,
  startMinutes: 8 * 60,
  lateToleranceMinutes: 15,
  latestOnTimeMinutes: 8 * 60 + 15,
  endHour: 17,
  endMinute: 0,
  endMinutes: 17 * 60,
  overtimeThresholdMinutes: 17 * 60 + 15,
  timeZone: "Asia/Makassar",
  label: "08:00 – 17:00 WITA (toleransi terlambat 15 menit s/d 08:15)",
} as const;

export const productionLineShortCodes: Record<ProductionTypeId, string> = {
  sagu: "SG",
  "tapioka-1kg": "TP-1K",
  "tapioka-500gr": "TP-500",
  "tapioka-200gr": "TP-200",
  "tapioka-2kg": "TP-2K",
  maizena: "MZ",
  "maizena-rk": "MZ-RK",
  "kayu-manis": "KM",
};

export const divisionShortCodes: Record<DivisionId, string> = {
  production: "PRD",
  warehouse: "GDG",
  operations: "AWAL",
  cleaning: "KBR",
};

export const operationalTerminalShortCodes: Record<string, string> = {
  "TERM-GENERAL-01": "AWAL",
  "TERM-HELPER-GUDANG-01": "HLP-GDG",
  "TERM-GARDENER-01": "KBN",
  "TERM-PLASTIC-PRESS-01": "PRS",
  "TERM-CLEANING-OPS-01": "KBR",
  "TERM-SACK-FOLDING-01": "LPT-KRG",
  "TERM-PALLET-MATERIAL-01": "PLT-BB",
  "TERM-HELPER-TECH-01": "HLP-TEK",
  "TERM-TRUCK-SWEEP-01": "SPU-MBL",
  "TERM-SIFTING-01": "AYK",
  "TERM-FORKLIFT-01": "FKL",
  "TERM-TECHNICIAN-01": "TEK",
  "TERM-CHECKER-01": "CHK",
};

export const operationalTerminalLabels: Record<string, string> = {
  "TERM-GENERAL-01": "Absensi Awal",
  "TERM-HELPER-GUDANG-01": "Helper Gudang",
  "TERM-GARDENER-01": "Tukang Kebun",
  "TERM-PLASTIC-PRESS-01": "Press Plastik",
  "TERM-CLEANING-OPS-01": "Kebersihan",
  "TERM-SACK-FOLDING-01": "Lipat Karung",
  "TERM-PALLET-MATERIAL-01": "Pallet Bahan Baku",
  "TERM-HELPER-TECH-01": "Helper Teknisi",
  "TERM-TRUCK-SWEEP-01": "Sapu Mobil",
  "TERM-SIFTING-01": "Ayak",
  "TERM-FORKLIFT-01": "Forklift",
  "TERM-TECHNICIAN-01": "Teknisi",
  "TERM-CHECKER-01": "Checker",
};

export function getOperationalTerminalShortCode(
  terminalId: string | null | undefined,
): string | null {
  if (!terminalId) return null;
  return operationalTerminalShortCodes[terminalId] ?? null;
}

export function getOperationalTerminalLabel(
  terminalId: string | null | undefined,
): string | null {
  if (!terminalId) return null;
  return operationalTerminalLabels[terminalId] ?? null;
}

export function getProductionLineShortCode(
  productionTypeId: ProductionTypeId | string | null | undefined,
): string | null {
  if (!productionTypeId) return null;
  if (productionTypeId in productionLineShortCodes) {
    return productionLineShortCodes[productionTypeId as ProductionTypeId];
  }
  return null;
}

export function getAttendanceUnitShortCode(
  record: Pick<AttendanceRecord, "divisionId" | "productionTypeId" | "terminalId">,
): string {
  return (
    getProductionLineShortCode(record.productionTypeId) ??
    getOperationalTerminalShortCode(record.terminalId) ??
    divisionShortCodes[record.divisionId] ??
    "OPS"
  );
}

/**
 * Extracts minutes since midnight (0..1439) in Asia/Makassar (WITA) timezone.
 */
export function getMinutesInWorkTimezone(isoTimestamp: string): number | null {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.valueOf())) return null;

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: WORK_SCHEDULE_RULE.timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hourPart = parts.find((part) => part.type === "hour")?.value;
  const minutePart = parts.find((part) => part.type === "minute")?.value;
  const rawHour = Number(hourPart);
  const minute = Number(minutePart);
  if (!Number.isFinite(rawHour) || !Number.isFinite(minute)) return null;
  const hour = rawHour === 24 ? 0 : rawHour;
  return hour * 60 + minute;
}

export interface CheckInPunctuality {
  status: "on_time" | "late";
  lateMinutes: number;
  label: string;
}

/**
 * Evaluates punctuality against 08:00 WIB + 15 minutes tolerance (<= 08:15 on time).
 * Should be evaluated on the employee's FIRST check-in of the day (midday line
 * transfers are not counted as late).
 */
export function evaluateCheckInPunctuality(
  checkInIso: string,
): CheckInPunctuality | null {
  const minutes = getMinutesInWorkTimezone(checkInIso);
  if (minutes === null) return null;

  if (minutes <= WORK_SCHEDULE_RULE.latestOnTimeMinutes) {
    return {
      status: "on_time",
      lateMinutes: 0,
      label: "Tepat Waktu",
    };
  }

  const lateMinutes = minutes - WORK_SCHEDULE_RULE.startMinutes;
  return {
    status: "late",
    lateMinutes,
    label: `Terlambat ${formatWorkDuration(lateMinutes)}`,
  };
}

export interface CheckOutTiming {
  status: "early" | "on_time" | "overtime";
  diffMinutes: number;
  label: string;
}

/**
 * Evaluates final check-out against 17:00 WIB work end time.
 */
export function evaluateCheckOutTiming(
  checkOutIso: string,
): CheckOutTiming | null {
  const minutes = getMinutesInWorkTimezone(checkOutIso);
  if (minutes === null) return null;

  if (minutes < WORK_SCHEDULE_RULE.endMinutes) {
    const diffMinutes = WORK_SCHEDULE_RULE.endMinutes - minutes;
    return {
      status: "early",
      diffMinutes,
      label: `Pulang Awal (-${formatWorkDuration(diffMinutes)})`,
    };
  }

  if (minutes > WORK_SCHEDULE_RULE.overtimeThresholdMinutes) {
    const diffMinutes = minutes - WORK_SCHEDULE_RULE.endMinutes;
    return {
      status: "overtime",
      diffMinutes,
      label: `Lembur (+${formatWorkDuration(diffMinutes)})`,
    };
  }

  return {
    status: "on_time",
    diffMinutes: 0,
    label: "Selesai Tepat Waktu",
  };
}

export function isTransferClosedNote(notes: string | null | undefined): boolean {
  return Boolean(notes && /(?:^|·\s*)Pindah ke\s+/i.test(notes.trim()));
}

export function formatWorkClock(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.valueOf())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WORK_SCHEDULE_RULE.timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(date)
    .replace(".", ":");
}

export interface DailyEmployeeAttendanceSegment {
  record: AttendanceRecord;
  code: string;
  checkInAt: string;
  checkOutAt?: string;
  durationMinutes: number | null;
  transferredOut: boolean;
}

export interface DailyEmployeeAttendanceSummary {
  key: string;
  employeeId: string;
  workDate: string;
  present: boolean;
  segments: DailyEmployeeAttendanceSegment[];
  routeShort: string;
  routeDetailed: string;
  transferCount: number;
  firstCheckInAt: string;
  lastCheckOutAt?: string;
  hasOpenProductionSession: boolean;
  totalDurationMinutes: number | null;
  punctuality: CheckInPunctuality | null;
  checkOutTiming: CheckOutTiming | null;
}

export function isContinuationAttendanceNote(
  notes: string | null | undefined,
): boolean {
  if (!notes) return false;
  return /(?:^|·\s*)(?:Dari Absensi Awal|Pindah dari\s+)/i.test(notes.trim());
}

export function isMorningAttendanceRecord(
  record: Pick<AttendanceRecord, "divisionId" | "terminalId">,
): boolean {
  return (
    record.terminalId === "TERM-GENERAL-01" ||
    (record.divisionId === "operations" && !record.terminalId)
  );
}

/**
 * Groups attendance records into one chronological daily summary per employee,
 * preserving line transfer routes (e.g. `AWAL (07:50–09:00) → SG (09:00–17:00)`),
 * total duration across lines (counting from Absensi Awal), and 08:00–17:00 (+15m tolerance)
 * punctuality based on the employee's true earliest attendance of the day.
 *
 * Pass `allContextRecords` when `records` is a filtered subset (e.g. filtered to Production
 * only) so employees who already completed Absensi Awal before 08:00 are NEVER falsely marked
 * late when entering a production line later (e.g. 09:00).
 */
export function buildDailyEmployeeAttendanceSummaries(
  records: readonly AttendanceRecord[],
  allContextRecords?: readonly AttendanceRecord[],
): DailyEmployeeAttendanceSummary[] {
  const grouped = new Map<string, AttendanceRecord[]>();
  for (const record of records) {
    const key = `${record.employeeId}::${record.workDate}`;
    const list = grouped.get(key);
    if (list) list.push(record);
    else grouped.set(key, [record]);
  }

  // Build earliest true check-in index per (employeeId::workDate) from unfiltered context when provided
  const earliestContextByKey = new Map<string, AttendanceRecord>();
  if (allContextRecords) {
    for (const record of allContextRecords) {
      if (!isAttendancePresent(record)) continue;
      const key = `${record.employeeId}::${record.workDate}`;
      const existing = earliestContextByKey.get(key);
      if (!existing) {
        earliestContextByKey.set(key, record);
      } else {
        const cmp = getAttendanceCheckInAt(record).localeCompare(
          getAttendanceCheckInAt(existing),
        );
        if (
          cmp < 0 ||
          (cmp === 0 &&
            isMorningAttendanceRecord(record) &&
            !isMorningAttendanceRecord(existing))
        ) {
          earliestContextByKey.set(key, record);
        }
      }
    }
  }

  const summaries: DailyEmployeeAttendanceSummary[] = [];

  for (const [key, groupRecords] of grouped.entries()) {
    const sorted = [...groupRecords].sort((a, b) => {
      // Absensi Awal (AWAL) selalu berada di posisi paling awal dalam rute harian
      const aMorning = isMorningAttendanceRecord(a);
      const bMorning = isMorningAttendanceRecord(b);
      if (aMorning !== bMorning) return aMorning ? -1 : 1;

      const checkInCmp = getAttendanceCheckInAt(a).localeCompare(
        getAttendanceCheckInAt(b),
      );
      if (checkInCmp !== 0) return checkInCmp;

      return (a.checkOutAt ?? "9999").localeCompare(b.checkOutAt ?? "9999");
    });
    const first = sorted[0];
    const presentRecords = sorted.filter((record) => isAttendancePresent(record));
    const present = presentRecords.length > 0;

    const segments: DailyEmployeeAttendanceSegment[] = sorted.map((record) => {
      const checkInAt = getAttendanceCheckInAt(record);
      return {
        record,
        code: getAttendanceUnitShortCode(record),
        checkInAt,
        checkOutAt: record.checkOutAt,
        durationMinutes: getAttendanceDurationMinutes(record),
        transferredOut: isTransferClosedNote(record.notes),
      };
    });

    const routeShort = segments.map((seg) => seg.code).join(" → ");
    const routeDetailed = segments
      .map((seg) => {
        if (!isAttendancePresent(seg.record)) {
          return `${seg.code} (${getAttendancePresenceLabel(seg.record)})`;
        }
        const startText = formatWorkClock(seg.checkInAt);
        const endText = seg.checkOutAt ? formatWorkClock(seg.checkOutAt) : "aktif";
        return seg.record.divisionId === "production" ||
          seg.record.divisionId === "operations"
          ? `${seg.code} (${startText}–${endText})`
          : `${seg.code} (${startText})`;
      })
      .join(" → ");

    const assignedWorkSegments = segments.filter(
      (seg) =>
        (seg.record.divisionId === "production" ||
          (seg.record.divisionId === "operations" &&
            seg.record.terminalId !== "TERM-GENERAL-01")) &&
        isAttendancePresent(seg.record),
    );
    const timedShiftSegments = segments.filter(
      (seg) =>
        (seg.record.divisionId === "production" ||
          seg.record.divisionId === "operations") &&
        isAttendancePresent(seg.record),
    );
    const hasOpenProductionSession = timedShiftSegments.some(
      (seg) => !seg.checkOutAt,
    );

    const firstPresent = presentRecords[0] ?? first;
    const contextEarliest = earliestContextByKey.get(key);
    const localFirstCheckInAt = getAttendanceCheckInAt(firstPresent);
    const contextFirstCheckInAt = contextEarliest
      ? getAttendanceCheckInAt(contextEarliest)
      : null;
    const effectiveFirstRecord =
      contextEarliest &&
      contextFirstCheckInAt &&
      contextFirstCheckInAt < localFirstCheckInAt
        ? contextEarliest
        : firstPresent;
    const firstCheckInAt = getAttendanceCheckInAt(effectiveFirstRecord);

    const closedCheckOuts = timedShiftSegments
      .map((seg) => seg.checkOutAt)
      .filter((val): val is string => Boolean(val))
      .sort();
    const lastCheckOutAt =
      !hasOpenProductionSession && closedCheckOuts.length > 0
        ? closedCheckOuts[closedCheckOuts.length - 1]
        : undefined;

    let totalDuration = 0;
    let hasDuration = false;
    for (const seg of timedShiftSegments) {
      if (seg.durationMinutes !== null) {
        totalDuration += seg.durationMinutes;
        hasDuration = true;
      }
    }

    // Never falsely mark a continuation line scan (e.g. 09:00 SG after 07:50 AWAL) as late
    const isContinuationWithoutMorningRecord =
      effectiveFirstRecord.id === firstPresent.id &&
      isContinuationAttendanceNote(firstPresent.notes);

    const punctuality =
      present && !isContinuationWithoutMorningRecord
        ? evaluateCheckInPunctuality(firstCheckInAt)
        : null;
    const checkOutTiming =
      present && lastCheckOutAt ? evaluateCheckOutTiming(lastCheckOutAt) : null;

    summaries.push({
      key,
      employeeId: first.employeeId,
      workDate: first.workDate,
      present,
      segments,
      routeShort,
      routeDetailed,
      transferCount: Math.max(0, assignedWorkSegments.length - 1),
      firstCheckInAt,
      lastCheckOutAt,
      hasOpenProductionSession,
      totalDurationMinutes: hasDuration ? totalDuration : null,
      punctuality,
      checkOutTiming,
    });
  }

  return summaries.sort((a, b) => {
    const dateCompare = b.workDate.localeCompare(a.workDate);
    if (dateCompare !== 0) return dateCompare;
    const latestA = a.lastCheckOutAt ?? a.segments[a.segments.length - 1]?.checkInAt ?? a.firstCheckInAt;
    const latestB = b.lastCheckOutAt ?? b.segments[b.segments.length - 1]?.checkInAt ?? b.firstCheckInAt;
    return latestB.localeCompare(latestA);
  });
}

/**
 * Maps the employee roster role to its dedicated non-production attendance division.
 * Matching both Indonesian and English labels allows existing roster naming variations.
 */
export function getStaffAttendanceDivision(
  role: string,
): StaffAttendanceDivision | null {
  const normalizedRole = role.trim().toLocaleLowerCase();

  if (normalizedRole.includes("gudang") || normalizedRole.includes("warehouse")) {
    return "warehouse";
  }
  if (
    normalizedRole.includes("kebersihan") ||
    normalizedRole.includes("cleaning")
  ) {
    return "cleaning";
  }

  return null;
}

/**
 * Returns true when the employee belongs to Production staff (not dedicated
 * to Warehouse or Cleaning staff attendance).
 */
export function isProductionStaffRole(role: string): boolean {
  return getStaffAttendanceDivision(role) === null;
}

/**
 * Returns the ISO timestamp (WITA / +08:00) for scheduled work start (08:00 WITA)
 * on the given YYYY-MM-DD workDate.
 */
export function getScheduledWorkStartIso(workDate: string): string {
  return `${workDate.slice(0, 10)}T08:00:00+08:00`;
}

/**
 * Computes raw elapsed work duration in whole minutes from check-in to check-out.
 * Does NOT deduct break time automatically because break policy is not yet defined.
 * Returns null if either timestamp is invalid or check-out precedes check-in.
 */
export function calculateWorkDurationMinutes(
  checkInAt: string,
  checkOutAt: string,
): number | null {
  const startMs = Date.parse(checkInAt);
  const endMs = Date.parse(checkOutAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }

  return Math.floor((endMs - startMs) / 60_000);
}

/**
 * Computes effective work duration in minutes:
 * - For Absensi Awal (TERM-GENERAL-01), work duration starts counting at 08:00 WIB
 *   even if the employee scanned earlier (e.g. scan 07:40 -> assigned to line at 09:00 = 60 min).
 * - For production lines & work-unit terminals, duration uses the exact barcode scan time.
 */
export function calculateEffectiveWorkDurationMinutes(
  checkInAt: string,
  checkOutAt: string,
  options?: { terminalId?: string | null; workDate?: string | null },
): number | null {
  const startMs = Date.parse(checkInAt);
  const endMs = Date.parse(checkOutAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }

  let effectiveStartMs = startMs;
  if (options?.terminalId === "TERM-GENERAL-01" && options.workDate) {
    const scheduledMs = Date.parse(getScheduledWorkStartIso(options.workDate));
    if (Number.isFinite(scheduledMs) && scheduledMs > effectiveStartMs) {
      effectiveStartMs = scheduledMs;
    }
  }

  if (endMs <= effectiveStartMs) return 0;
  return Math.floor((endMs - effectiveStartMs) / 60_000);
}

/**
 * Formats work duration in minutes to a concise Indonesian operational label.
 */
export function formatWorkDuration(minutes: number | null | undefined): string {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes < 0) {
    return "—";
  }

  const wholeMinutes = Math.floor(minutes);
  if (wholeMinutes === 0) return "< 1 menit";

  const hours = Math.floor(wholeMinutes / 60);
  const remainingMinutes = wholeMinutes % 60;
  if (hours === 0) return `${remainingMinutes} menit`;
  if (remainingMinutes === 0) return `${hours} jam`;
  return `${hours} jam ${remainingMinutes} menit`;
}

/**
 * Returns the effective check-in timestamp, falling back to scannedAt for legacy records.
 */
export function getAttendanceCheckInAt(
  record: Pick<AttendanceRecord, "checkInAt" | "scannedAt">,
): string {
  return record.checkInAt ?? record.scannedAt;
}

/**
 * Returns the effective work duration in minutes for display, using stored value
 * or computing dynamically if checkOutAt is available.
 */
export function getAttendanceDurationMinutes(
  record: Pick<
    AttendanceRecord,
    "checkInAt" | "scannedAt" | "checkOutAt" | "workDurationMinutes"
  > &
    Partial<Pick<AttendanceRecord, "terminalId" | "workDate">>,
): number | null {
  if (
    typeof record.workDurationMinutes === "number" &&
    Number.isFinite(record.workDurationMinutes) &&
    record.workDurationMinutes >= 0
  ) {
    return record.workDurationMinutes;
  }
  if (!record.checkOutAt) return null;
  return calculateEffectiveWorkDurationMinutes(
    getAttendanceCheckInAt(record),
    record.checkOutAt,
    { terminalId: record.terminalId, workDate: record.workDate },
  );
}

/**
 * Presence status is separate from check-out completeness:
 * Production workers who checked in (including legacy records and early check-outs)
 * are always counted as HADIR.
 */
export function getAttendancePresenceLabel(
  record: Pick<AttendanceRecord, "divisionId" | "attendanceStatus">,
): string {
  if (record.divisionId === "production") {
    return "Hadir";
  }
  return (
    attendanceStatusOptions.find(
      (option) => option.value === record.attendanceStatus,
    )?.label ?? "Hadir"
  );
}

/**
 * Completeness indicator for Production Check-In / Check-Out sessions.
 */
export function getProductionAttendanceCompletionStatus(
  record: Pick<AttendanceRecord, "checkOutAt">,
): "complete" | "incomplete" {
  return record.checkOutAt ? "complete" : "incomplete";
}

/**
 * Returns true whenever the employee recorded attendance as present (including
 * legacy records without attendanceStatus and production workers who checked in
 * even if they have not checked out yet).
 */
export function isAttendancePresent(
  record: Pick<AttendanceRecord, "attendanceStatus">,
): boolean {
  return !record.attendanceStatus || record.attendanceStatus === "present";
}

export interface AttendanceRemarkInfo {
  label: string;
  tone: "neutral" | "info" | "warning" | "danger" | "violet";
  detail?: string;
}

/**
 * Derives the Keterangan badge & detail text separately from the Hadir / Tidak Hadir status:
 * - Present (Production): Sudah Pulang vs Belum Lengkap (+ optional notes)
 * - Present (Other divisions): Absen Barcode / Absen Manual (+ optional notes)
 * - Absent: Sakit, Izin, Cuti (when notes mention cuti), or Alpa (+ optional notes)
 */
export function getAttendanceRemarkInfo(
  record: Pick<
    AttendanceRecord,
    "divisionId" | "attendanceStatus" | "checkOutAt" | "method" | "notes" | "terminalId"
  >,
): AttendanceRemarkInfo {
  const trimmedNotes = record.notes?.trim() || undefined;

  if (!isAttendancePresent(record)) {
    if (record.attendanceStatus === "sick") {
      return {
        label: "Sakit",
        tone: "warning",
        detail:
          trimmedNotes && trimmedNotes.toLocaleLowerCase() !== "sakit"
            ? trimmedNotes
            : undefined,
      };
    }

    if (record.attendanceStatus === "permission") {
      const isLeave = trimmedNotes ? /\bcuti\b/i.test(trimmedNotes) : false;
      const label = isLeave ? "Cuti" : "Izin";
      return {
        label,
        tone: isLeave ? "violet" : "info",
        detail:
          trimmedNotes &&
          trimmedNotes.toLocaleLowerCase() !== label.toLocaleLowerCase()
            ? trimmedNotes
            : undefined,
      };
    }

    return {
      label: "Alpa",
      tone: "danger",
      detail:
        trimmedNotes && trimmedNotes.toLocaleLowerCase() !== "alpa"
          ? trimmedNotes
          : undefined,
    };
  }

  if (record.divisionId === "production") {
    if (record.checkOutAt) {
      if (isTransferClosedNote(trimmedNotes)) {
        return {
          label: "Pindah Lini",
          tone: "info",
          detail: trimmedNotes,
        };
      }
      return {
        label: "Sudah Pulang",
        tone: "info",
        detail: trimmedNotes,
      };
    }
    return {
      label: "Belum Lengkap",
      tone: "warning",
      detail: trimmedNotes ?? "Belum absen pulang",
    };
  }

  if (record.divisionId === "operations") {
    const isMorningRollCall =
      !record.terminalId || record.terminalId === "TERM-GENERAL-01";
    if (record.checkOutAt) {
      if (isTransferClosedNote(trimmedNotes)) {
        return {
          label: "Pindah Unit",
          tone: "info",
          detail: trimmedNotes,
        };
      }
      if (trimmedNotes && /(?:^|·\s*)(?:Masuk lini|Masuk unit)\s+/i.test(trimmedNotes)) {
        return {
          label: "Masuk Unit",
          tone: "info",
          detail: trimmedNotes,
        };
      }
      return {
        label: "Sudah Pulang",
        tone: "info",
        detail: trimmedNotes,
      };
    }
    return {
      label: isMorningRollCall ? "Absensi Awal" : "Belum Lengkap",
      tone: isMorningRollCall ? "info" : "warning",
      detail:
        trimmedNotes ??
        (isMorningRollCall
          ? "Menunggu pembagian kerja / pulang"
          : "Belum absen pulang"),
    };
  }

  return {
    label: record.method === "manual" ? "Absen Manual" : "Absen Barcode",
    tone: "neutral",
    detail: trimmedNotes,
  };
}

export type EmployeeDailyAttendanceStatus =
  | "hadir"
  | "tidak_hadir"
  | "belum_absen";

export interface EmployeeDailyAttendanceCheck {
  employee: Employee;
  status: EmployeeDailyAttendanceStatus;
  statusLabel: string;
  hasAttended: boolean;
  hasMorningCheckIn: boolean;
  morningCheckInAt?: string;
  hasWorkUnitAssignment: boolean;
  summary?: DailyEmployeeAttendanceSummary;
}

/**
 * Compares the active employee master roster (excluding test records) against
 * attendance records on a specific workDate so supervisors and managers can
 * instantly detect who has checked in, who is marked absent (Izin/Sakit/Alpa),
 * who already did Absensi Awal but hasn't entered a work unit, and who has not
 * recorded any attendance yet ("Belum Absen").
 */
export function buildEmployeeAttendanceChecklist(
  employees: readonly Employee[],
  attendance: readonly AttendanceRecord[],
  workDate: string,
): EmployeeDailyAttendanceCheck[] {
  const dayRecords = attendance.filter((record) => record.workDate === workDate);
  const dailySummaries = buildDailyEmployeeAttendanceSummaries(dayRecords);
  const summaryByEmployee = new Map(
    dailySummaries.map((item) => [item.employeeId, item]),
  );

  const morningByEmployee = new Map<string, string>();
  const assignedWorkUnitEmployees = new Set<string>();

  for (const record of dayRecords) {
    if (record.terminalId === "TERM-GENERAL-01") {
      const ts = getAttendanceCheckInAt(record);
      const existing = morningByEmployee.get(record.employeeId);
      if (!existing || ts.localeCompare(existing) < 0) {
        morningByEmployee.set(record.employeeId, ts);
      }
    }
    if (
      isAttendancePresent(record) &&
      (record.divisionId === "production" ||
        (record.divisionId === "operations" &&
          record.terminalId !== "TERM-GENERAL-01"))
    ) {
      assignedWorkUnitEmployees.add(record.employeeId);
    }
  }

  return employees
    .filter((employee) => !employee.isTestRecord)
    .map<EmployeeDailyAttendanceCheck>((employee) => {
      const summary = summaryByEmployee.get(employee.id);
      const morningCheckInAt = morningByEmployee.get(employee.id);
      const hasMorningCheckIn = Boolean(morningCheckInAt);
      const hasWorkUnitAssignment = assignedWorkUnitEmployees.has(employee.id);

      if (!summary) {
        return {
          employee,
          status: "belum_absen",
          statusLabel: "Belum Absen",
          hasAttended: false,
          hasMorningCheckIn: false,
          hasWorkUnitAssignment: false,
        };
      }

      if (summary.present) {
        return {
          employee,
          status: "hadir",
          statusLabel: "Hadir",
          hasAttended: true,
          hasMorningCheckIn,
          morningCheckInAt,
          hasWorkUnitAssignment,
          summary,
        };
      }

      const firstRecord = summary.segments[0]?.record;
      const statusLabel = firstRecord
        ? getAttendanceRemarkInfo(firstRecord).label
        : "Tidak Hadir";

      return {
        employee,
        status: "tidak_hadir",
        statusLabel,
        hasAttended: true,
        hasMorningCheckIn,
        morningCheckInAt,
        hasWorkUnitAssignment,
        summary,
      };
    })
    .sort((a, b) => a.employee.name.localeCompare(b.employee.name, "id-ID"));
}

// -----------------------------------------------------------------------------
// Flexible Work Machine Assignment Helpers (stored cleanly inside attendance notes)
// -----------------------------------------------------------------------------

const WORK_MACHINE_SEGMENT_RE = /^Mesin:\s*(.+)$/i;

export function extractWorkMachineFromNotes(
  notes: string | null | undefined,
): string | null {
  if (!notes) return null;
  const segments = notes
    .split("·")
    .map((part) => part.trim())
    .filter(Boolean);
  for (const segment of segments) {
    const match = segment.match(WORK_MACHINE_SEGMENT_RE);
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }
  return null;
}

export function setWorkMachineInNotes(
  notes: string | null | undefined,
  workMachine: string | null | undefined,
): string | null {
  const existingSegments = (notes ?? "")
    .split("·")
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !WORK_MACHINE_SEGMENT_RE.test(part));

  const cleanedMachine = workMachine?.trim().replace(/\s+/g, " ") ?? "";
  if (cleanedMachine) {
    existingSegments.push(`Mesin: ${cleanedMachine.slice(0, 40)}`);
  }

  return existingSegments.length > 0 ? existingSegments.join(" · ") : null;
}

export function stripWorkMachineFromNotes(
  notes: string | null | undefined,
): string {
  return setWorkMachineInNotes(notes, "") ?? "";
}

export function parseMachineNumberFromLabel(
  machineLabel: string | null | undefined,
): { prefix: "MJ" | "M" | null; number: string | null } {
  if (!machineLabel) return { prefix: null, number: null };
  const trimmed = machineLabel.trim().toUpperCase();
  const mjMatch = trimmed.match(/^MJ\s*(\d{1,2})$/);
  if (mjMatch) {
    const num = Number(mjMatch[1]);
    if (num >= 1 && num <= 13) return { prefix: "MJ", number: String(num) };
  }
  const mMatch = trimmed.match(/^M\s*(\d{1,2})$/);
  if (mMatch) {
    const num = Number(mMatch[1]);
    if (num >= 1 && num <= 13) return { prefix: "M", number: String(num) };
  }
  const numOnly = trimmed.match(/^(\d{1,2})$/);
  if (numOnly) {
    const num = Number(numOnly[1]);
    if (num >= 1 && num <= 13) return { prefix: null, number: String(num) };
  }
  return { prefix: null, number: null };
}

export function workMachineOptionsForRole(
  role: AttendanceRecord["attendanceRole"] | "" | undefined,
): { value: string; label: string }[] {
  if (role === "packing") {
    return Array.from({ length: 13 }, (_, idx) => ({
      value: `MJ${idx + 1}`,
      label: `MJ${idx + 1} (Mesin Jahit ${idx + 1})`,
    }));
  }
  return Array.from({ length: 13 }, (_, idx) => ({
    value: `M${idx + 1}`,
    label: `M${idx + 1} (Mesin ${idx + 1})`,
  }));
}

export interface AttendedLineMember {
  id: string;
  name: string;
  workMachine: string | null;
  productionTypeId: string | null;
  latestAt: string;
}

export interface OperationalTaskAttendanceMap {
  pallet_material: AttendedLineMember[];
  sack_folding: AttendedLineMember[];
  forklift: AttendedLineMember[];
  cleaning: AttendedLineMember[];
}

export interface ResolvedTapiocaTaskEntry {
  id: string;
  name: string;
  task: "packing" | "tumpah" | "pallet_output";
  workMachine: string | null;
  latestAt: string;
}

export interface ResolvedProductionAttendance {
  byRole: Record<AttendanceRole, AttendedLineMember[]>;
  operationalTasks: OperationalTaskAttendanceMap;
  orderedTapiocaTasks: ResolvedTapiocaTaskEntry[];
  /** Packing, Tumpah, Pallet Hasil, and legacy production_staff for this line (excludes machine_operator & line-free roles). */
  lineWorkers: AttendedLineMember[];
  /** All production-line members including machine_operator (for Penanggung Jawab selection). */
  allInLine: AttendedLineMember[];
}

function getRecordSortTimestamp(record: AttendanceRecord): string {
  return record.checkInAt ?? record.scannedAt ?? "";
}

function isNonGeneralWorkUnitRecord(record: AttendanceRecord): boolean {
  if (record.terminalId === GENERAL_ATTENDANCE_TERMINAL_ID) return false;
  if (record.divisionId === "operations" && !record.terminalId) return false;
  return true;
}

function resolveRecordProductionTypeId(
  record: AttendanceRecord,
): ProductionTypeId | null {
  if (record.productionTypeId) return record.productionTypeId;
  if (record.terminalId) {
    return getAttendanceTerminal(record.terminalId)?.productionTypeId ?? null;
  }
  return null;
}

function isSupersededTransferCorrection(
  record: AttendanceRecord,
  hasNewerWorkRecordForEmployee: boolean,
): boolean {
  if (!hasNewerWorkRecordForEmployee || !record.checkOutAt) return false;
  const notes = record.notes ?? "";
  if (!/Pindah ke /i.test(notes)) return false;
  const duration =
    typeof record.workDurationMinutes === "number"
      ? record.workDurationMinutes
      : (() => {
          const start = Date.parse(record.checkInAt ?? record.scannedAt);
          const end = Date.parse(record.checkOutAt);
          if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
          return Math.max(0, Math.floor((end - start) / 60_000));
        })();
  return duration !== null && duration <= 10;
}

/**
 * Resolves present employees for a production line report date, grouped accurately
 * by their Pembagian Kerja role (Packing, Tumpah, Pallet Hasil, Operator Mesin)
 * plus line-free operational work units (Pallet Bahan Baku, Lipat Karung, Forklift,
 * Kebersihan) for Tapioka's task-specific dropdown without polluting auto-fill.
 *
 * Processes records newest-first so newer machine assignments and mid-day transfers
 * (e.g. Packing -> Tumpah) take precedence over superseded earlier records.
 */
export function resolveProductionLineAttendance({
  attendance,
  employees,
  reportDate,
  productionTypeId,
}: {
  attendance: readonly AttendanceRecord[];
  employees: readonly Employee[];
  reportDate: string;
  productionTypeId: ProductionTypeId;
}): ResolvedProductionAttendance {
  const employeeById = new Map<string, Employee>();
  for (const emp of employees) {
    if (!emp.isTestRecord) {
      employeeById.set(emp.id, emp);
    }
  }

  const presentByRole: Record<AttendanceRole, Map<string, AttendedLineMember>> = {
    machine_operator: new Map(),
    technician: new Map(),
    packing: new Map(),
    tumpah: new Map(),
    pallet_output: new Map(),
    pallet_material: new Map(),
    production_staff: new Map(),
  };

  const operationalMaps: Record<
    keyof OperationalTaskAttendanceMap,
    Map<string, AttendedLineMember>
  > = {
    pallet_material: new Map(),
    sack_folding: new Map(),
    forklift: new Map(),
    cleaning: new Map(),
  };

  const dayRecords = attendance
    .filter(
      (record) =>
        record.workDate === reportDate &&
        (!record.attendanceStatus || record.attendanceStatus === "present") &&
        isNonGeneralWorkUnitRecord(record) &&
        employeeById.has(record.employeeId),
    )
    .sort((a, b) =>
      getRecordSortTimestamp(b).localeCompare(getRecordSortTimestamp(a)),
    );

  // Track latest work-unit timestamp per employee so short typo/transfer corrections
  // (<= 10 min closed with "Pindah ke ...") are excluded when a newer record exists.
  const latestWorkTimestampByEmployee = new Map<string, string>();
  for (const record of dayRecords) {
    const ts = getRecordSortTimestamp(record);
    const currentLatest = latestWorkTimestampByEmployee.get(record.employeeId);
    if (!currentLatest || ts > currentLatest) {
      latestWorkTimestampByEmployee.set(record.employeeId, ts);
    }
  }

  const isTapioca = isTapiocaProductionTypeId(productionTypeId);
  const isSupportedLine =
    productionTypeId === "maizena-rk" ||
    productionTypeId === "sagu" ||
    productionTypeId === "kayu-manis" ||
    isTapioca;

  const upsertNewestFirst = (
    targetMap: Map<string, AttendedLineMember>,
    emp: Employee,
    record: AttendanceRecord,
    resolvedLine: ProductionTypeId | null,
  ) => {
    const existing = targetMap.get(emp.id);
    const extractedMachine = extractWorkMachineFromNotes(record.notes);
    const ts = getRecordSortTimestamp(record);
    if (!existing) {
      targetMap.set(emp.id, {
        id: emp.id,
        name: emp.name,
        workMachine: extractedMachine ?? null,
        productionTypeId: resolvedLine,
        latestAt: ts,
      });
    } else if (!existing.workMachine && extractedMachine) {
      targetMap.set(emp.id, {
        ...existing,
        workMachine: extractedMachine,
      });
    }
  };

  // Ordered candidate tasks for Tapioka auto-fill, newest-first so an employee
  // transferred from Packing -> Tumpah is assigned to their latest role (Tumpah).
  const orderedTapiocaTasks: ResolvedTapiocaTaskEntry[] = [];
  const seenTapiocaEmployeeIds = new Set<string>();

  for (const record of dayRecords) {
    const emp = employeeById.get(record.employeeId);
    if (!emp) continue;

    const ts = getRecordSortTimestamp(record);
    const latestForEmp = latestWorkTimestampByEmployee.get(record.employeeId) ?? "";
    const hasNewer = latestForEmp > ts;
    if (isSupersededTransferCorrection(record, hasNewer)) {
      continue;
    }

    const resolvedLine = resolveRecordProductionTypeId(record);

    // 1. Line-free operational work units (used only in task-specific dropdowns, never auto-filled into line staff)
    if (
      record.terminalId === PALLET_MATERIAL_TERMINAL_ID ||
      record.attendanceRole === "pallet_material"
    ) {
      upsertNewestFirst(operationalMaps.pallet_material, emp, record, resolvedLine);
      upsertNewestFirst(presentByRole.pallet_material, emp, record, resolvedLine);
    }
    if (record.terminalId === SACK_FOLDING_TERMINAL_ID) {
      upsertNewestFirst(operationalMaps.sack_folding, emp, record, resolvedLine);
    }
    if (record.terminalId === FORKLIFT_TERMINAL_ID) {
      upsertNewestFirst(operationalMaps.forklift, emp, record, resolvedLine);
    }
    if (
      record.terminalId === CLEANING_WORK_UNIT_TERMINAL_ID ||
      record.divisionId === "cleaning"
    ) {
      upsertNewestFirst(operationalMaps.cleaning, emp, record, resolvedLine);
    }

    if (!isSupportedLine) continue;

    // 2. Production-line roles strictly scoped to this line
    const matchesLine = isTapioca
      ? isTapiocaProductionTypeId(resolvedLine)
      : productionTypeId === "maizena-rk"
        ? resolvedLine === "maizena-rk" || resolvedLine === "maizena"
        : resolvedLine === productionTypeId;

    if (
      !matchesLine ||
      !record.attendanceRole ||
      record.attendanceRole === "pallet_material" ||
      record.attendanceRole === "technician"
    ) {
      continue;
    }

    upsertNewestFirst(presentByRole[record.attendanceRole], emp, record, resolvedLine);

    if (
      isTapioca &&
      !seenTapiocaEmployeeIds.has(emp.id) &&
      (record.attendanceRole === "packing" ||
        record.attendanceRole === "tumpah" ||
        record.attendanceRole === "pallet_output" ||
        record.attendanceRole === "production_staff")
    ) {
      seenTapiocaEmployeeIds.add(emp.id);
      const task: "packing" | "tumpah" | "pallet_output" =
        record.attendanceRole === "tumpah"
          ? "tumpah"
          : record.attendanceRole === "pallet_output"
            ? "pallet_output"
            : "packing";
      orderedTapiocaTasks.push({
        id: emp.id,
        name: emp.name,
        task,
        workMachine: extractWorkMachineFromNotes(record.notes) ?? null,
        latestAt: ts,
      });
    }
  }

  const sortByName = (map: Map<string, AttendedLineMember>): AttendedLineMember[] =>
    Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));

  const byRole: Record<AttendanceRole, AttendedLineMember[]> = {
    machine_operator: sortByName(presentByRole.machine_operator),
    technician: sortByName(presentByRole.technician),
    packing: sortByName(presentByRole.packing),
    tumpah: sortByName(presentByRole.tumpah),
    pallet_output: sortByName(presentByRole.pallet_output),
    pallet_material: sortByName(presentByRole.pallet_material),
    production_staff: sortByName(presentByRole.production_staff),
  };

  const operationalTasks: OperationalTaskAttendanceMap = {
    pallet_material: sortByName(operationalMaps.pallet_material),
    sack_folding: sortByName(operationalMaps.sack_folding),
    forklift: sortByName(operationalMaps.forklift),
    cleaning: sortByName(operationalMaps.cleaning),
  };

  // Sort orderedTapiocaTasks cleanly: Packing -> Tumpah -> Pallet Hasil, then alphabetical
  const taskOrder: Record<ResolvedTapiocaTaskEntry["task"], number> = {
    packing: 0,
    tumpah: 1,
    pallet_output: 2,
  };
  orderedTapiocaTasks.sort(
    (a, b) => taskOrder[a.task] - taskOrder[b.task] || a.name.localeCompare(b.name),
  );

  const lineWorkersMap = new Map<string, AttendedLineMember>();
  for (const emp of [
    ...byRole.packing,
    ...byRole.tumpah,
    ...byRole.pallet_output,
    ...byRole.production_staff,
  ]) {
    lineWorkersMap.set(emp.id, emp);
  }
  const lineWorkers = sortByName(lineWorkersMap);

  const allInLineMap = new Map<string, AttendedLineMember>(lineWorkersMap);
  for (const emp of byRole.machine_operator) {
    allInLineMap.set(emp.id, emp);
  }
  const allInLine = sortByName(allInLineMap);

  return {
    byRole,
    operationalTasks,
    orderedTapiocaTasks,
    lineWorkers,
    allInLine,
  };
}
