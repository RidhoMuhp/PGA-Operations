import {
  attendanceStatusOptions,
  type AttendanceRecord,
  type DivisionId,
  type ProductionTypeId,
  type StaffAttendanceDivision,
} from "@/types/operations";

/**
 * Standard operational work hours (WIB / Asia/Jakarta):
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
  timeZone: "Asia/Jakarta",
  label: "08:00 – 17:00 WIB (toleransi terlambat 15 menit s/d 08:15)",
} as const;

export const productionLineShortCodes: Record<ProductionTypeId, string> = {
  sagu: "SG",
  "tapioka-1kg": "TP-1K",
  "tapioka-500gr": "TP-500",
  "tapioka-200gr": "TP-200",
  "tapioka-2kg": "TP-2K",
  maizena: "MZ",
  "maizena-rk": "MZ-RK",
};

export const divisionShortCodes: Record<DivisionId, string> = {
  production: "PRD",
  warehouse: "GDG",
  operations: "AWAL",
  cleaning: "KBR",
};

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
  record: Pick<AttendanceRecord, "divisionId" | "productionTypeId">,
): string {
  return (
    getProductionLineShortCode(record.productionTypeId) ??
    divisionShortCodes[record.divisionId] ??
    "OPS"
  );
}

/**
 * Extracts minutes since midnight (0..1439) in Asia/Jakarta (WIB) timezone.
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

/**
 * Groups attendance records into one chronological daily summary per employee,
 * preserving line transfer routes (e.g. `SG (08:05–10:30) → TP-1K (10:30–17:00)`),
 * total duration across lines, and 08:00–17:00 (+15m tolerance) punctuality.
 */
export function buildDailyEmployeeAttendanceSummaries(
  records: readonly AttendanceRecord[],
): DailyEmployeeAttendanceSummary[] {
  const grouped = new Map<string, AttendanceRecord[]>();
  for (const record of records) {
    const key = `${record.employeeId}::${record.workDate}`;
    const list = grouped.get(key);
    if (list) list.push(record);
    else grouped.set(key, [record]);
  }

  const summaries: DailyEmployeeAttendanceSummary[] = [];

  for (const [key, groupRecords] of grouped.entries()) {
    const sorted = [...groupRecords].sort((a, b) =>
      getAttendanceCheckInAt(a).localeCompare(getAttendanceCheckInAt(b)),
    );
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

    const productionSegments = segments.filter(
      (seg) => seg.record.divisionId === "production" && isAttendancePresent(seg.record),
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
    const firstCheckInAt = getAttendanceCheckInAt(firstPresent);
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

    const punctuality = present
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
      transferCount: Math.max(0, productionSegments.length - 1),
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
  >,
): number | null {
  if (
    typeof record.workDurationMinutes === "number" &&
    Number.isFinite(record.workDurationMinutes) &&
    record.workDurationMinutes >= 0
  ) {
    return record.workDurationMinutes;
  }
  if (!record.checkOutAt) return null;
  return calculateWorkDurationMinutes(
    getAttendanceCheckInAt(record),
    record.checkOutAt,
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
    "divisionId" | "attendanceStatus" | "checkOutAt" | "method" | "notes"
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
    if (record.checkOutAt) {
      if (trimmedNotes && /(?:^|·\s*)(?:Masuk lini|Pindah ke)\s+/i.test(trimmedNotes)) {
        return {
          label: "Masuk Lini",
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
      label: "Absensi Awal",
      tone: "info",
      detail: trimmedNotes ?? "Menunggu pembagian lini / pulang",
    };
  }

  return {
    label: record.method === "manual" ? "Absen Manual" : "Absen Barcode",
    tone: "neutral",
    detail: trimmedNotes,
  };
}
