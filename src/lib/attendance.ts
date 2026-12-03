import {
  attendanceStatusOptions,
  type AttendanceRecord,
  type StaffAttendanceDivision,
} from "@/types/operations";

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

  return {
    label: record.method === "manual" ? "Absen Manual" : "Absen Barcode",
    tone: "neutral",
    detail: trimmedNotes,
  };
}
