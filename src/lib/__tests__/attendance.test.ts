import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDailyEmployeeAttendanceSummaries,
  buildEmployeeAttendanceChecklist,
  calculateEffectiveWorkDurationMinutes,
  calculateWorkDurationMinutes,
  evaluateCheckInPunctuality,
  evaluateCheckOutTiming,
  extractWorkMachineFromNotes,
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendancePresenceLabel,
  getAttendanceRemarkInfo,
  getProductionAttendanceCompletionStatus,
  getProductionLineShortCode,
  isAttendancePresent,
  isProductionStaffRole,
  parseMachineNumberFromLabel,
  resolveProductionLineAttendance,
  setWorkMachineInNotes,
} from "@/lib/attendance";
import { mapAttendanceRow } from "@/lib/operationsMappers";
import type { AttendanceRow } from "@/lib/postgres/database.types";
import { usesAttendanceRole } from "@/types/operations";

const mockQuery = vi.fn();

vi.mock("@/lib/operationsApiAccess", () => ({
  getOperationsApiUnavailableResponse: () => null,
}));

vi.mock("@/lib/postgres/db", () => ({
  query: (...args: unknown[]) => mockQuery(...args),
  isPostgresErrorCode: (error: unknown, code: string) =>
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === code,
}));

describe("attendance domain helpers", () => {
  it("calculates raw work duration without deducting break time", () => {
    expect(
      calculateWorkDurationMinutes(
        "2026-11-30T00:00:00.000Z",
        "2026-11-30T08:30:00.000Z",
      ),
    ).toBe(510);
    expect(formatWorkDuration(510)).toBe("8 jam 30 menit");
  });

  it("handles midday / early checkout as HADIR and complete with exact duration", () => {
    const record = {
      divisionId: "production" as const,
      attendanceStatus: "present" as const,
      scannedAt: "2026-11-30T00:00:00.000Z",
      checkInAt: "2026-11-30T00:00:00.000Z",
      checkOutAt: "2026-11-30T05:00:00.000Z",
      workDurationMinutes: 300,
    };

    expect(getAttendancePresenceLabel(record)).toBe("Hadir");
    expect(getProductionAttendanceCompletionStatus(record)).toBe("complete");
    expect(formatWorkDuration(getAttendanceDurationMinutes(record))).toBe(
      "5 jam",
    );
  });

  it("keeps incomplete sessions (no check-out) as HADIR and Belum Lengkap", () => {
    const record = {
      divisionId: "production" as const,
      attendanceStatus: "present" as const,
      scannedAt: "2026-11-30T00:00:00.000Z",
      checkInAt: "2026-11-30T00:00:00.000Z",
      checkOutAt: undefined,
    };

    expect(getAttendancePresenceLabel(record)).toBe("Hadir");
    expect(getProductionAttendanceCompletionStatus(record)).toBe("incomplete");
    expect(getAttendanceDurationMinutes(record)).toBeNull();
    expect(formatWorkDuration(null)).toBe("—");
  });

  it("rejects check-out earlier than check-in and formats short durations", () => {
    expect(
      calculateWorkDurationMinutes(
        "2026-11-30T05:00:00.000Z",
        "2026-11-30T04:59:00.000Z",
      ),
    ).toBeNull();
    expect(formatWorkDuration(0)).toBe("< 1 menit");
    expect(formatWorkDuration(45)).toBe("45 menit");
  });

  it("preserves full compatibility with legacy attendance rows without check-in/out columns", () => {
    const legacyRow: AttendanceRow = {
      id: "33333333-3333-4333-8333-333333333333",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "machine_operator",
      attendance_status: null,
      notes: null,
      session_id: "TERM-SAGU-01:2026-11-29",
      work_date: "2026-11-29",
      scanned_at: "2026-11-29T00:05:00.000Z",
      method: "barcode",
      reviewed_at: null,
    };

    const mapped = mapAttendanceRow(legacyRow);
    expect(mapped.checkInAt).toBeUndefined();
    expect(mapped.checkOutAt).toBeUndefined();
    expect(getAttendanceCheckInAt(mapped)).toBe("2026-11-29T00:05:00.000Z");
    expect(getAttendancePresenceLabel(mapped)).toBe("Hadir");
    expect(getProductionAttendanceCompletionStatus(mapped)).toBe("incomplete");
  });

  it("enables attendance roles for Sagu, Maizena RK, and all Tapioka production lines", () => {
    expect(usesAttendanceRole("sagu")).toBe(true);
    expect(usesAttendanceRole("maizena-rk")).toBe(true);
    expect(usesAttendanceRole("tapioka-1kg")).toBe(true);
    expect(usesAttendanceRole("tapioka-200gr")).toBe(true);
    expect(usesAttendanceRole("tapioka-500gr")).toBe(true);
    expect(usesAttendanceRole("tapioka-2kg")).toBe(true);
    expect(usesAttendanceRole("maizena")).toBe(false);
    expect(usesAttendanceRole(null)).toBe(false);
    expect(usesAttendanceRole(undefined)).toBe(false);
  });

  it("identifies production staff roles separately from warehouse and cleaning staff", () => {
    expect(isProductionStaffRole("Operator Produksi")).toBe(true);
    expect(isProductionStaffRole("Staff Produksi")).toBe(true);
    expect(isProductionStaffRole("Petugas Gudang")).toBe(false);
    expect(isProductionStaffRole("Warehouse Staff")).toBe(false);
    expect(isProductionStaffRole("Petugas Kebersihan")).toBe(false);
    expect(isProductionStaffRole("Cleaning Service")).toBe(false);
  });

  it("maps short production line codes and enforces 08:00-17:00 WITA (+15m tolerance) punctuality rules", () => {
    expect(getProductionLineShortCode("sagu")).toBe("SG");
    expect(getProductionLineShortCode("tapioka-1kg")).toBe("TP-1K");
    expect(getProductionLineShortCode("tapioka-500gr")).toBe("TP-500");
    expect(getProductionLineShortCode("tapioka-200gr")).toBe("TP-200");
    expect(getProductionLineShortCode("tapioka-2kg")).toBe("TP-2K");
    expect(getProductionLineShortCode("maizena")).toBe("MZ");
    expect(getProductionLineShortCode("maizena-rk")).toBe("MZ-RK");

    // 08:00 WITA (00:00 UTC) & 08:15 WITA (00:15 UTC) -> Tepat Waktu
    expect(evaluateCheckInPunctuality("2026-12-05T00:00:00.000Z")).toEqual({
      status: "on_time",
      lateMinutes: 0,
      label: "Tepat Waktu",
    });
    expect(evaluateCheckInPunctuality("2026-12-05T00:15:00.000Z")).toEqual({
      status: "on_time",
      lateMinutes: 0,
      label: "Tepat Waktu",
    });
    // 08:16 WITA (00:16 UTC) -> Terlambat 16 menit
    expect(evaluateCheckInPunctuality("2026-12-05T00:16:00.000Z")).toEqual({
      status: "late",
      lateMinutes: 16,
      label: "Terlambat 16 menit",
    });
    // 09:05 WITA (01:05 UTC) -> Terlambat 1 jam 5 menit
    expect(evaluateCheckInPunctuality("2026-12-05T01:05:00.000Z")).toEqual({
      status: "late",
      lateMinutes: 65,
      label: "Terlambat 1 jam 5 menit",
    });

    // Check-out vs 17:00 WITA (09:00 UTC)
    expect(evaluateCheckOutTiming("2026-12-05T08:30:00.000Z")).toEqual({
      status: "early",
      diffMinutes: 30,
      label: "Pulang Awal (-30 menit)",
    });
    expect(evaluateCheckOutTiming("2026-12-05T09:00:00.000Z")).toEqual({
      status: "on_time",
      diffMinutes: 0,
      label: "Selesai Tepat Waktu",
    });
    expect(evaluateCheckOutTiming("2026-12-05T09:30:00.000Z")).toEqual({
      status: "overtime",
      diffMinutes: 30,
      label: "Lembur (+30 menit)",
    });
  });

  it("aggregates multi-line daily transfer routes (SG -> TP-1K -> SG) without flagging midday transfers as late", () => {
    const summaries = buildDailyEmployeeAttendanceSummaries([
      {
        id: "r1",
        employeeId: "EMP-001",
        divisionId: "production",
        productionTypeId: "sagu",
        terminalId: "TERM-SAGU-01",
        workDate: "2026-12-05",
        scannedAt: "2026-12-05T00:05:00.000Z", // 08:05 WITA
        checkInAt: "2026-12-05T00:05:00.000Z",
        checkOutAt: "2026-12-05T02:30:00.000Z", // 10:30 WITA
        workDurationMinutes: 145,
        notes: "Pindah ke TP-1K",
        method: "barcode",
      },
      {
        id: "r2",
        employeeId: "EMP-001",
        divisionId: "production",
        productionTypeId: "tapioka-1kg",
        terminalId: "TERM-TAPIOKA-1KG-01",
        workDate: "2026-12-05",
        scannedAt: "2026-12-05T02:30:00.000Z", // 10:30 WITA
        checkInAt: "2026-12-05T02:30:00.000Z",
        checkOutAt: "2026-12-05T05:30:00.000Z", // 13:30 WITA
        workDurationMinutes: 180,
        notes: "Pindah dari SG · Pindah ke SG",
        method: "barcode",
      },
      {
        id: "r3",
        employeeId: "EMP-001",
        divisionId: "production",
        productionTypeId: "sagu",
        terminalId: "TERM-SAGU-01",
        workDate: "2026-12-05",
        scannedAt: "2026-12-05T05:30:00.000Z", // 13:30 WITA
        checkInAt: "2026-12-05T05:30:00.000Z",
        checkOutAt: "2026-12-05T09:00:00.000Z", // 17:00 WITA
        workDurationMinutes: 210,
        notes: "Pindah dari TP-1K",
        method: "barcode",
      },
    ]);

    expect(summaries).toHaveLength(1);
    const day = summaries[0];
    expect(day.routeShort).toBe("SG → TP-1K → SG");
    expect(day.routeDetailed).toBe(
      "SG (08:05–10:30) → TP-1K (10:30–13:30) → SG (13:30–17:00)",
    );
    expect(day.transferCount).toBe(2);
    expect(day.totalDurationMinutes).toBe(535);
    expect(day.punctuality?.status).toBe("on_time");
    expect(day.checkOutTiming?.status).toBe("on_time");
    expect(day.hasOpenProductionSession).toBe(false);
  });

  it("always places AWAL first in daily route (AWAL -> KBR) even on identical 08:00 WITA timestamps", () => {
    const [summary] = buildDailyEmployeeAttendanceSummaries([
      // KBR appears BEFORE AWAL in input array with the exact same 08:00 WITA check-in
      {
        id: "kbr-1",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-CLEANING-OPS-01",
        workDate: "2026-12-19",
        scannedAt: "2026-12-19T00:00:00.000Z", // 08:00 WITA
        checkInAt: "2026-12-19T00:00:00.000Z",
        checkOutAt: "2026-12-19T09:00:00.000Z", // 17:00 WITA
        workDurationMinutes: 540,
        method: "manual",
      },
      {
        id: "awal-1",
        employeeId: "EMP-001",
        divisionId: "operations",
        terminalId: "TERM-GENERAL-01",
        workDate: "2026-12-19",
        scannedAt: "2026-12-19T00:00:00.000Z", // 08:00 WITA
        checkInAt: "2026-12-19T00:00:00.000Z",
        checkOutAt: "2026-12-19T09:00:00.000Z", // 17:00 WITA
        workDurationMinutes: 540,
        method: "manual",
      },
    ]);

    expect(summary.routeShort).toBe("AWAL → KBR");
    expect(summary.routeDetailed).toBe(
      "AWAL (08:00–17:00) → KBR (08:00–17:00)",
    );
    expect(summary.punctuality?.status).toBe("on_time");
  });

  it("separates Hadir vs Tidak Hadir status from Keterangan (Sakit, Izin, Cuti, Alpa, Belum Lengkap, Sudah Pulang)", () => {
    expect(isAttendancePresent({ attendanceStatus: undefined })).toBe(true);
    expect(isAttendancePresent({ attendanceStatus: "present" })).toBe(true);
    expect(isAttendancePresent({ attendanceStatus: "sick" })).toBe(false);
    expect(isAttendancePresent({ attendanceStatus: "permission" })).toBe(false);
    expect(isAttendancePresent({ attendanceStatus: "absent" })).toBe(false);

    expect(
      getAttendanceRemarkInfo({
        divisionId: "production",
        attendanceStatus: "present",
        checkOutAt: undefined,
        method: "barcode",
      }),
    ).toEqual({
      label: "Belum Lengkap",
      tone: "warning",
      detail: "Belum absen pulang",
    });

    expect(
      getAttendanceRemarkInfo({
        divisionId: "production",
        attendanceStatus: "present",
        checkOutAt: "2026-11-30T08:00:00.000Z",
        method: "barcode",
      }),
    ).toEqual({
      label: "Sudah Pulang",
      tone: "info",
      detail: undefined,
    });

    expect(
      getAttendanceRemarkInfo({
        divisionId: "warehouse",
        attendanceStatus: "sick",
        checkOutAt: undefined,
        method: "manual",
        notes: "Demam",
      }),
    ).toEqual({
      label: "Sakit",
      tone: "warning",
      detail: "Demam",
    });

    expect(
      getAttendanceRemarkInfo({
        divisionId: "warehouse",
        attendanceStatus: "permission",
        checkOutAt: undefined,
        method: "manual",
        notes: "Urusan keluarga",
      }),
    ).toEqual({
      label: "Izin",
      tone: "info",
      detail: "Urusan keluarga",
    });

    expect(
      getAttendanceRemarkInfo({
        divisionId: "cleaning",
        attendanceStatus: "permission",
        checkOutAt: undefined,
        method: "manual",
        notes: "Cuti tahunan",
      }),
    ).toEqual({
      label: "Cuti",
      tone: "violet",
      detail: "Cuti tahunan",
    });

    expect(
      getAttendanceRemarkInfo({
        divisionId: "cleaning",
        attendanceStatus: "absent",
        checkOutAt: undefined,
        method: "manual",
        notes: "Alpa",
      }),
    ).toEqual({
      label: "Alpa",
      tone: "danger",
      detail: undefined,
    });
  });
});

describe("POST /api/operations/attendance Check-In / Check-Out flow", () => {
  const employeeRow = {
    employee_id: "EMP-001",
    barcode: "PGA-0001",
    full_name: "Siti Rahmawati",
    role: "Operator Produksi",
    is_test_record: false,
    created_at: "2026-11-01T00:00:00.000Z",
  };

  const saguTerminal = {
    id: "TERM-SAGU-01",
    division_id: "production",
    production_type_id: "sagu",
    location: "Area Produksi Sagu",
    is_active: true,
  };

  const warehouseTerminal = {
    id: "TERM-WAREHOUSE-01",
    division_id: "warehouse",
    production_type_id: null,
    location: "Area Gudang",
    is_active: true,
  };

  beforeEach(() => {
    mockQuery.mockReset();
  });

  async function postAttendance(payload: Record<string, unknown>) {
    const { POST } = await import("@/app/api/operations/attendance/route");
    return POST(
      new Request("http://localhost/api/operations/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    );
  }

  it("records Production CHECK IN as HADIR with check_in_at after Absensi Awal", async () => {
    const morningRow: AttendanceRow = {
      id: "00000000-aaaa-4aaa-8aaa-000000000001",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-GENERAL-01",
      attendance_role: null,
      attendance_status: "present",
      notes: null,
      session_id: "TERM-GENERAL-01:2026-11-30",
      work_date: "2026-11-30",
      scanned_at: "2026-11-30T00:50:00.000Z",
      check_in_at: "2026-11-30T00:50:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const closedMorningRow: AttendanceRow = {
      ...morningRow,
      check_out_at: "2026-11-30T01:00:00.000Z",
      work_duration_minutes: 0,
      notes: "Masuk lini SG",
    };

    const insertedRow: AttendanceRow = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "machine_operator",
      attendance_status: "present",
      notes: "Dari Absensi Awal",
      session_id: "TERM-SAGU-01:2026-11-30",
      work_date: "2026-11-30",
      scanned_at: "2026-11-30T01:00:00.000Z",
      check_in_at: "2026-11-30T01:00:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [saguTerminal] })
      .mockResolvedValueOnce({ rows: [morningRow] }) // todayShiftRows (open Absensi Awal)
      .mockResolvedValueOnce({ rows: [closedMorningRow] }) // auto-close AWAL
      .mockResolvedValueOnce({ rows: [insertedRow] });

    const response = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-SAGU-01",
      attendanceRole: "machine_operator",
      attendanceType: "check_in",
      workDate: "2026-11-30",
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toContain("MASUK SG");
    expect(body.record.checkInAt).toBe("2026-11-30T01:00:00.000Z");
    expect(body.record.attendanceStatus).toBe("present");
  });

  it("rejects duplicate CHECK IN for the same session with 409", async () => {
    const morningRow: AttendanceRow = {
      id: "00000000-aaaa-4aaa-8aaa-000000000002",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-GENERAL-01",
      attendance_role: null,
      attendance_status: "present",
      notes: null,
      session_id: "TERM-GENERAL-01:2026-11-30",
      work_date: "2026-11-30",
      scanned_at: "2026-11-30T00:50:00.000Z",
      check_in_at: "2026-11-30T00:50:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const closedMorningRow: AttendanceRow = {
      ...morningRow,
      check_out_at: "2026-11-30T01:00:00.000Z",
      work_duration_minutes: 0,
      notes: "Masuk lini SG",
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [saguTerminal] })
      .mockResolvedValueOnce({ rows: [morningRow] }) // todayShiftRows (open Absensi Awal)
      .mockResolvedValueOnce({ rows: [closedMorningRow] }) // auto-close AWAL
      .mockRejectedValueOnce({ code: "23505" });

    const response = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-SAGU-01",
      attendanceRole: "machine_operator",
      attendanceType: "check_in",
      workDate: "2026-11-30",
    });
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.message).toContain("sudah melakukan absen masuk");
  });

  it("blocks CHECK IN / line transfer after employee has already completed Absen Pulang (Check Out) today", async () => {
    const closedMorningRow: AttendanceRow = {
      id: "00000000-aaaa-4aaa-8aaa-000000000099",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-GENERAL-01",
      attendance_role: null,
      attendance_status: "present",
      notes: "Masuk lini SG",
      session_id: "TERM-GENERAL-01:2026-12-21",
      work_date: "2026-12-21",
      scanned_at: "2026-12-21T00:00:00.000Z",
      check_in_at: "2026-12-21T00:00:00.000Z",
      check_out_at: "2026-12-21T00:10:00.000Z",
      work_duration_minutes: 10,
      method: "barcode",
      reviewed_at: null,
    };

    const checkedOutSaguRow: AttendanceRow = {
      id: "00000000-aaaa-4aaa-8aaa-000000000098",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "machine_operator",
      attendance_status: "present",
      notes: "Dari Absensi Awal",
      session_id: "TERM-SAGU-01:2026-12-21",
      work_date: "2026-12-21",
      scanned_at: "2026-12-21T00:10:00.000Z",
      check_in_at: "2026-12-21T00:10:00.000Z",
      check_out_at: "2026-12-21T09:00:00.000Z",
      work_duration_minutes: 530,
      method: "barcode",
      reviewed_at: null,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [saguTerminal] })
      .mockResolvedValueOnce({ rows: [closedMorningRow, checkedOutSaguRow] });

    const response = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-SAGU-01",
      attendanceRole: "technician",
      attendanceType: "check_in",
      workDate: "2026-12-21",
    });
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error).toContain("sudah melakukan absen pulang");
  });

  it("rejects CHECK OUT when no matching CHECK IN exists for employee/date/category/terminal", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [saguTerminal] })
      .mockResolvedValueOnce({ rows: [] });

    const response = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-SAGU-01",
      attendanceRole: "technician",
      attendanceType: "check_out",
      workDate: "2026-11-30",
    });
    const body = await response.json();

    expect(response.status).toBe(404);
    expect(body.success).toBe(false);
    expect(body.error).toContain("belum memiliki catatan absen masuk");
  });

  it("records CHECK OUT and returns calculated duration for matching session", async () => {
    const openRow: AttendanceRow = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "machine_operator",
      attendance_status: "present",
      notes: null,
      session_id: "TERM-SAGU-01:2026-11-30",
      work_date: "2026-11-30",
      scanned_at: "2026-11-30T00:00:00.000Z",
      check_in_at: "2026-11-30T00:00:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const closedRow: AttendanceRow = {
      ...openRow,
      check_out_at: "2026-11-30T05:15:00.000Z",
      work_duration_minutes: 315,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [saguTerminal] })
      .mockResolvedValueOnce({ rows: [openRow] })
      .mockResolvedValueOnce({ rows: [closedRow] });

    const response = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-SAGU-01",
      attendanceRole: "machine_operator",
      attendanceType: "check_out",
      workDate: "2026-11-30",
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toContain("PULANG");
    expect(body.message).toContain("5 jam 15 menit");
    expect(body.record.checkOutAt).toBe("2026-11-30T05:15:00.000Z");
    expect(body.record.workDurationMinutes).toBe(315);
    expect(body.record.attendanceStatus).toBe("present");
  });

  it("rejects duplicate CHECK OUT for the same session with 409", async () => {
    const alreadyClosedRow: AttendanceRow = {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "machine_operator",
      attendance_status: "present",
      notes: null,
      session_id: "TERM-SAGU-01:2026-11-30",
      work_date: "2026-11-30",
      scanned_at: "2026-11-30T00:00:00.000Z",
      check_in_at: "2026-11-30T00:00:00.000Z",
      check_out_at: "2026-11-30T05:15:00.000Z",
      work_duration_minutes: 315,
      method: "barcode",
      reviewed_at: null,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [saguTerminal] })
      .mockResolvedValueOnce({ rows: [alreadyClosedRow] });

    const response = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-SAGU-01",
      attendanceRole: "machine_operator",
      attendanceType: "check_out",
      workDate: "2026-11-30",
    });
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.success).toBe(false);
    expect(body.error).toContain("sudah melakukan absen pulang");
  });

  it("keeps warehouse barcode attendance unchanged and rejects check_out on non-production terminal", async () => {
    const warehouseEmployee = {
      ...employeeRow,
      employee_id: "EMP-006",
      barcode: "PGA-0006",
      full_name: "Rina Marlina",
      role: "Petugas Gudang",
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [warehouseEmployee] })
      .mockResolvedValueOnce({ rows: [warehouseTerminal] });

    const rejected = await postAttendance({
      barcode: "PGA-0006",
      terminalId: "TERM-WAREHOUSE-01",
      attendanceType: "check_out",
      workDate: "2026-11-30",
    });
    expect(rejected.status).toBe(400);

    const warehouseRow: AttendanceRow = {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      employee_id: "EMP-006",
      division_id: "warehouse",
      production_type_id: null,
      terminal_id: "TERM-WAREHOUSE-01",
      attendance_role: null,
      attendance_status: "present",
      notes: null,
      session_id: "TERM-WAREHOUSE-01:2026-11-30",
      work_date: "2026-11-30",
      scanned_at: "2026-11-30T00:10:00.000Z",
      method: "barcode",
      reviewed_at: null,
    };
    mockQuery
      .mockResolvedValueOnce({ rows: [warehouseEmployee] })
      .mockResolvedValueOnce({ rows: [warehouseTerminal] })
      .mockResolvedValueOnce({ rows: [warehouseRow] });

    const ok = await postAttendance({
      barcode: "PGA-0006",
      terminalId: "TERM-WAREHOUSE-01",
      workDate: "2026-11-30",
    });
    expect(ok.status).toBe(200);
  });

  it("requires attendanceRole for Tapioka terminals and records attendance when provided", async () => {
    const tapiokaTerminal = {
      id: "TERM-TAPIOKA-1KG-01",
      division_id: "production",
      production_type_id: "tapioka-1kg",
      location: "Area Produksi Tapioka 1 KG",
      is_active: true,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [tapiokaTerminal] });

    const missingRoleResponse = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-TAPIOKA-1KG-01",
      attendanceType: "check_in",
      workDate: "2026-11-30",
    });
    const missingRoleBody = await missingRoleResponse.json();
    expect(missingRoleResponse.status).toBe(400);
    expect(missingRoleBody.error).toContain("Kategori absensi wajib dipilih");

    const insertedTapiokaRow: AttendanceRow = {
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "tapioka-1kg",
      terminal_id: "TERM-TAPIOKA-1KG-01",
      attendance_role: "production_staff",
      attendance_status: "present",
      notes: null,
      session_id: "TERM-TAPIOKA-1KG-01:2026-11-30",
      work_date: "2026-11-30",
      scanned_at: "2026-11-30T00:00:00.000Z",
      check_in_at: "2026-11-30T00:00:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const morningTapiokaRow: AttendanceRow = {
      id: "00000000-cccc-4ccc-8ccc-000000000003",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-GENERAL-01",
      attendance_role: null,
      attendance_status: "present",
      notes: null,
      session_id: "TERM-GENERAL-01:2026-11-30",
      work_date: "2026-11-30",
      scanned_at: "2026-11-30T00:50:00.000Z",
      check_in_at: "2026-11-30T00:50:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const closedMorningTapiokaRow: AttendanceRow = {
      ...morningTapiokaRow,
      check_out_at: "2026-11-30T01:00:00.000Z",
      work_duration_minutes: 0,
      notes: "Masuk lini TP-1K",
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [tapiokaTerminal] })
      .mockResolvedValueOnce({ rows: [morningTapiokaRow] }) // todayShiftRows (open Absensi Awal)
      .mockResolvedValueOnce({ rows: [closedMorningTapiokaRow] }) // auto-close AWAL
      .mockResolvedValueOnce({ rows: [insertedTapiokaRow] });

    const validResponse = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-TAPIOKA-1KG-01",
      attendanceRole: "production_staff",
      attendanceType: "check_in",
      workDate: "2026-11-30",
    });
    const validBody = await validResponse.json();
    expect(validResponse.status).toBe(200);
    expect(validBody.success).toBe(true);
    expect(validBody.record.attendanceRole).toBe("production_staff");
  });

  it("auto checks out active SG session and opens TP-1K session when transferring production lines", async () => {
    const tapiokaTerminal = {
      id: "TERM-TAPIOKA-1KG-01",
      division_id: "production",
      production_type_id: "tapioka-1kg",
      location: "Area Produksi Tapioka 1 KG",
      is_active: true,
    };

    const openSaguRow: AttendanceRow = {
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "production_staff",
      attendance_status: "present",
      notes: null,
      session_id: "TERM-SAGU-01:2026-12-05",
      work_date: "2026-12-05",
      scanned_at: "2026-12-05T01:00:00.000Z",
      check_in_at: "2026-12-05T01:00:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const closedSaguRow: AttendanceRow = {
      ...openSaguRow,
      check_out_at: "2026-12-05T03:30:00.000Z",
      work_duration_minutes: 150,
      notes: "Pindah ke TP-1K",
    };

    const newTapiokaRow: AttendanceRow = {
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "tapioka-1kg",
      terminal_id: "TERM-TAPIOKA-1KG-01",
      attendance_role: "production_staff",
      attendance_status: "present",
      notes: "Pindah dari SG",
      session_id: "TERM-TAPIOKA-1KG-01:2026-12-05",
      work_date: "2026-12-05",
      scanned_at: "2026-12-05T03:30:00.000Z",
      check_in_at: "2026-12-05T03:30:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const closedMorningRow: AttendanceRow = {
      id: "00000000-dddd-4ddd-8ddd-000000000004",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-GENERAL-01",
      attendance_role: null,
      attendance_status: "present",
      notes: "Masuk lini SG",
      session_id: "TERM-GENERAL-01:2026-12-05",
      work_date: "2026-12-05",
      scanned_at: "2026-12-05T00:50:00.000Z",
      check_in_at: "2026-12-05T00:50:00.000Z",
      check_out_at: "2026-12-05T01:00:00.000Z",
      work_duration_minutes: 0,
      method: "barcode",
      reviewed_at: null,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [tapiokaTerminal] })
      .mockResolvedValueOnce({ rows: [closedMorningRow, openSaguRow] }) // todayShiftRows
      .mockResolvedValueOnce({ rows: [closedSaguRow] }) // auto-close SG
      .mockResolvedValueOnce({ rows: [newTapiokaRow] }); // insert TP-1K

    const response = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-TAPIOKA-1KG-01",
      attendanceRole: "production_staff",
      attendanceType: "check_in",
      workDate: "2026-12-05",
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toContain("PINDAH dari SG");
    expect(body.message).toContain("MASUK TP-1K");
    expect(body.record.notes).toBe("Pindah dari SG");
    expect(body.closedRecords).toHaveLength(1);
    expect(body.closedRecords[0].notes).toBe("Pindah ke TP-1K");
    expect(body.closedRecords[0].workDurationMinutes).toBe(150);
  });

  it("closes all open production sessions across divisions with 1x check-out without requiring attendanceRole", async () => {
    const tapiokaTerminal = {
      id: "TERM-TAPIOKA-1KG-01",
      division_id: "production",
      production_type_id: "tapioka-1kg",
      location: "Area Produksi Tapioka 1 KG",
      is_active: true,
    };

    const openSaguRow: AttendanceRow = {
      id: "11111111-aaaa-4aaa-8aaa-111111111111",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "machine_operator",
      attendance_status: "present",
      notes: null,
      session_id: "TERM-SAGU-01:2026-12-07",
      work_date: "2026-12-07",
      scanned_at: "2026-12-07T01:00:00.000Z",
      check_in_at: "2026-12-07T01:00:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const openMaizenaRow: AttendanceRow = {
      id: "22222222-bbbb-4bbb-8bbb-222222222222",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "maizena",
      terminal_id: "TERM-MAIZENA-01",
      attendance_role: "production_staff",
      attendance_status: "present",
      notes: "Pindah dari SG",
      session_id: "TERM-MAIZENA-01:2026-12-07",
      work_date: "2026-12-07",
      scanned_at: "2026-12-07T04:00:00.000Z",
      check_in_at: "2026-12-07T04:00:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const closedSaguRow: AttendanceRow = {
      ...openSaguRow,
      check_out_at: "2026-12-07T10:00:00.000Z",
      work_duration_minutes: 540,
      notes: "Pulang via TP-1K",
    };

    const closedMaizenaRow: AttendanceRow = {
      ...openMaizenaRow,
      check_out_at: "2026-12-07T10:00:00.000Z",
      work_duration_minutes: 360,
      notes: "Pindah dari SG · Pulang via TP-1K",
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [tapiokaTerminal] })
      .mockResolvedValueOnce({ rows: [openSaguRow, openMaizenaRow] }) // todayProductionRows
      .mockResolvedValueOnce({ rows: [closedSaguRow, closedMaizenaRow] }); // universal check-out UPDATE

    // Notice: no attendanceRole passed even though TP-1K normally requires it on check-in
    const response = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-TAPIOKA-1KG-01",
      attendanceType: "check_out",
      workDate: "2026-12-07",
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.message).toContain("PULANG via TP-1K");
    expect(body.message).toContain("SG, MZ");
    expect(body.closedRecords).toHaveLength(2);
    expect(body.closedRecords[0].checkOutAt).toBe("2026-12-07T10:00:00.000Z");
    expect(body.closedRecords[1].checkOutAt).toBe("2026-12-07T10:00:00.000Z");
    expect(body.record.id).toBe(closedMaizenaRow.id);

    // Subsequent duplicate check-out scan returns 409 across all production lines
    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [tapiokaTerminal] })
      .mockResolvedValueOnce({ rows: [closedSaguRow, closedMaizenaRow] });

    const duplicateRes = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-TAPIOKA-1KG-01",
      attendanceType: "check_out",
      workDate: "2026-12-07",
    });
    expect(duplicateRes.status).toBe(409);
  });

  it("recognizes chained transfer-out notes like 'Pindah dari SG · Pindah ke MZ'", () => {
    const info = getAttendanceRemarkInfo({
      divisionId: "production",
      attendanceStatus: "present",
      checkOutAt: "2026-12-07T06:00:00.000Z",
      method: "barcode",
      notes: "Pindah dari SG · Pindah ke MZ",
    });
    expect(info.label).toBe("Pindah Lini");
  });

  it("supports general morning attendance (TERM-GENERAL-01) before 08:00 -> production line assignment -> 1x check-out", async () => {
    const generalTerminal = {
      id: "TERM-GENERAL-01",
      division_id: "operations",
      production_type_id: null,
      location: "Absensi Awal — Seluruh Pegawai (Apel Pagi)",
      is_active: true,
    };
    const saguTerminal = {
      id: "TERM-SAGU-01",
      division_id: "production",
      production_type_id: "sagu",
      location: "Area Produksi Sagu",
      is_active: true,
    };

    const morningOpenRow: AttendanceRow = {
      id: "33333333-aaaa-4aaa-8aaa-333333333333",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-GENERAL-01",
      attendance_role: null,
      attendance_status: "present",
      notes: null,
      session_id: "TERM-GENERAL-01:2026-12-10",
      work_date: "2026-12-10",
      scanned_at: "2026-12-09T23:50:00.000Z", // 07:50 WITA (Tepat Waktu)
      check_in_at: "2026-12-09T23:50:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    // 1. Scan Absensi Awal at 07:50 WITA (no role needed)
    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [generalTerminal] })
      .mockResolvedValueOnce({ rows: [] }) // no existing general morning check-in
      .mockResolvedValueOnce({ rows: [morningOpenRow] });

    const morningRes = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-GENERAL-01",
      attendanceType: "check_in",
      workDate: "2026-12-10",
    });
    const morningBody = await morningRes.json();
    expect(morningRes.status).toBe(200);
    expect(morningBody.success).toBe(true);
    expect(morningBody.message).toContain("Absensi Awal");
    expect(morningBody.message).toContain("Tepat Waktu");

    // 2. Assigned to Sagu at 08:25 WITA -> auto-closes Absensi Awal, preserves 07:50 punctuality!
    const morningClosedRow: AttendanceRow = {
      ...morningOpenRow,
      check_out_at: "2026-12-10T00:25:00.000Z", // 08:25 WITA
      work_duration_minutes: 35,
      notes: "Masuk lini SG",
    };
    const saguAssignedRow: AttendanceRow = {
      id: "44444444-bbbb-4bbb-8bbb-444444444444",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "machine_operator",
      attendance_status: "present",
      notes: "Dari Absensi Awal",
      session_id: "TERM-SAGU-01:2026-12-10",
      work_date: "2026-12-10",
      scanned_at: "2026-12-10T00:25:00.000Z",
      check_in_at: "2026-12-10T00:25:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [saguTerminal] })
      .mockResolvedValueOnce({ rows: [morningOpenRow] }) // todayShiftRows includes operations
      .mockResolvedValueOnce({ rows: [morningClosedRow] }) // auto-close AWAL
      .mockResolvedValueOnce({ rows: [saguAssignedRow] }); // insert SG

    const assignRes = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-SAGU-01",
      attendanceRole: "machine_operator",
      attendanceType: "check_in",
      workDate: "2026-12-10",
    });
    const assignBody = await assignRes.json();
    expect(assignRes.status).toBe(200);
    expect(assignBody.message).toContain("MASUK SG");
    expect(assignBody.message).toContain("dari Absensi Awal 07:50");
    expect(assignBody.message).toContain("Tepat Waktu");
    expect(assignBody.record.notes).toBe("Dari Absensi Awal");
    expect(assignBody.closedRecords).toHaveLength(1);
    expect(assignBody.closedRecords[0].notes).toBe("Masuk lini SG");

    // 3. Daily summary computes AWAL -> SG route, 07:50 on-time punctuality, 0 production transfers, full duration
    const saguClosedAt17: AttendanceRow = {
      ...saguAssignedRow,
      check_out_at: "2026-12-10T09:00:00.000Z", // 17:00 WITA
      work_duration_minutes: 515,
    };
    const [daily] = buildDailyEmployeeAttendanceSummaries([
      mapAttendanceRow(morningClosedRow),
      mapAttendanceRow(saguClosedAt17),
    ]);
    expect(daily.routeShort).toBe("AWAL → SG");
    expect(daily.routeDetailed).toBe("AWAL (07:50–08:25) → SG (08:25–17:00)");
    expect(daily.transferCount).toBe(0); // AWAL -> SG is initial assignment, not a mid-day production line transfer
    expect(daily.punctuality?.status).toBe("on_time");
    expect(daily.totalDurationMinutes).toBe(550);
    expect(daily.hasOpenProductionSession).toBe(false);
  });

  it("supports operational work-unit transfers (AWAL -> Press Plastik -> Helper Gudang -> 1x Check-Out)", async () => {
    const pressTerminal = {
      id: "TERM-PLASTIC-PRESS-01",
      division_id: "operations",
      production_type_id: null,
      location: "Press Plastik",
      is_active: true,
    };
    const helperTerminal = {
      id: "TERM-HELPER-GUDANG-01",
      division_id: "operations",
      production_type_id: null,
      location: "Helper Gudang",
      is_active: true,
    };

    const morningOpenRow: AttendanceRow = {
      id: "55555555-aaaa-4aaa-8aaa-555555555555",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-GENERAL-01",
      attendance_role: null,
      attendance_status: "present",
      notes: null,
      session_id: "TERM-GENERAL-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-11T23:55:00.000Z", // 07:55 WITA
      check_in_at: "2026-12-11T23:55:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    const morningClosedRow: AttendanceRow = {
      ...morningOpenRow,
      check_out_at: "2026-12-12T00:15:00.000Z", // 08:15 WITA
      work_duration_minutes: 20,
      notes: "Masuk unit PRS",
    };

    const pressOpenRow: AttendanceRow = {
      id: "66666666-bbbb-4bbb-8bbb-666666666666",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-PLASTIC-PRESS-01",
      attendance_role: null,
      attendance_status: "present",
      notes: "Dari Absensi Awal",
      session_id: "TERM-PLASTIC-PRESS-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-12T00:15:00.000Z",
      check_in_at: "2026-12-12T00:15:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    // 1. Enter Press Plastik from Apel Pagi (no role required)
    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [pressTerminal] })
      .mockResolvedValueOnce({ rows: [morningOpenRow] })
      .mockResolvedValueOnce({ rows: [morningClosedRow] })
      .mockResolvedValueOnce({ rows: [pressOpenRow] });

    const pressRes = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-PLASTIC-PRESS-01",
      attendanceType: "check_in",
      workDate: "2026-12-12",
    });
    const pressBody = await pressRes.json();
    expect(pressRes.status).toBe(200);
    expect(pressBody.message).toContain("MASUK PRS");
    expect(pressBody.closedRecords[0].notes).toBe("Masuk unit PRS");

    // 2. Transfer from Press Plastik to Helper Gudang
    const pressClosedRow: AttendanceRow = {
      ...pressOpenRow,
      check_out_at: "2026-12-12T05:00:00.000Z", // 13:00 WITA
      work_duration_minutes: 285,
      notes: "Dari Absensi Awal · Pindah ke HLP-GDG",
    };
    const helperOpenRow: AttendanceRow = {
      id: "77777777-cccc-4ccc-8ccc-777777777777",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-HELPER-GUDANG-01",
      attendance_role: null,
      attendance_status: "present",
      notes: "Pindah dari PRS",
      session_id: "TERM-HELPER-GUDANG-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-12T05:00:00.000Z",
      check_in_at: "2026-12-12T05:00:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [helperTerminal] })
      .mockResolvedValueOnce({ rows: [morningClosedRow, pressOpenRow] })
      .mockResolvedValueOnce({ rows: [pressClosedRow] })
      .mockResolvedValueOnce({ rows: [helperOpenRow] });

    const transferRes = await postAttendance({
      barcode: "PGA-0001",
      terminalId: "TERM-HELPER-GUDANG-01",
      attendanceType: "check_in",
      workDate: "2026-12-12",
    });
    const transferBody = await transferRes.json();
    expect(transferRes.status).toBe(200);
    expect(transferBody.message).toContain("PINDAH dari PRS");
    expect(transferBody.message).toContain("MASUK HLP-GDG");

    // 3. Daily summary route shows AWAL -> PRS -> HLP-GDG with 1 transfer
    const helperClosedAt17: AttendanceRow = {
      ...helperOpenRow,
      check_out_at: "2026-12-12T09:00:00.000Z", // 17:00 WITA
      work_duration_minutes: 240,
    };
    const [daily] = buildDailyEmployeeAttendanceSummaries([
      mapAttendanceRow(morningClosedRow),
      mapAttendanceRow(pressClosedRow),
      mapAttendanceRow(helperClosedAt17),
    ]);
    expect(daily.routeShort).toBe("AWAL → PRS → HLP-GDG");
    expect(daily.routeDetailed).toBe(
      "AWAL (07:55–08:15) → PRS (08:15–13:00) → HLP-GDG (13:00–17:00)",
    );
    expect(daily.transferCount).toBe(1);
    expect(daily.totalDurationMinutes).toBe(545);
    expect(daily.punctuality?.status).toBe("on_time");
  });

  it("never marks employee late when entering a production line at 09:00 after Absensi Awal at 07:50 (even when filtered to production only)", () => {
    const morningRecord = mapAttendanceRow({
      id: "88888888-aaaa-4aaa-8aaa-888888888888",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-GENERAL-01",
      attendance_role: null,
      attendance_status: "present",
      notes: "Masuk lini SG",
      session_id: "TERM-GENERAL-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-12T00:00:00.000Z", // 08:00 WITA
      check_in_at: "2026-12-12T00:00:00.000Z",
      check_out_at: "2026-12-12T01:00:00.000Z", // 09:00 WITA
      work_duration_minutes: 60,
      method: "barcode",
      reviewed_at: null,
    });

    const lateLineEntryRecord = mapAttendanceRow({
      id: "99999999-bbbb-4bbb-8bbb-999999999999",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "production_staff",
      attendance_status: "present",
      notes: "Dari Absensi Awal",
      session_id: "TERM-SAGU-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-12T01:00:00.000Z", // 09:00 WITA
      check_in_at: "2026-12-12T01:00:00.000Z",
      check_out_at: "2026-12-12T09:00:00.000Z", // 17:00 WITA
      work_duration_minutes: 480,
      method: "barcode",
      reviewed_at: null,
    });

    // 1. Unfiltered view: on_time from 08:00 and total duration includes Absensi Awal (60 + 480 = 540m)
    const [fullDay] = buildDailyEmployeeAttendanceSummaries([
      morningRecord,
      lateLineEntryRecord,
    ]);
    expect(fullDay.punctuality?.status).toBe("on_time");
    expect(fullDay.firstCheckInAt).toBe("2026-12-12T00:00:00.000Z");
    expect(fullDay.totalDurationMinutes).toBe(540);

    // 2. Filtered to Production only WITH context: still on_time from 08:00 AWAL (NOT late!)
    const [filteredWithContext] = buildDailyEmployeeAttendanceSummaries(
      [lateLineEntryRecord],
      [morningRecord, lateLineEntryRecord],
    );
    expect(filteredWithContext.punctuality?.status).toBe("on_time");
    expect(filteredWithContext.firstCheckInAt).toBe("2026-12-12T00:00:00.000Z");

    // 3. Filtered to Production only WITHOUT context: recognized as continuation, NEVER falsely marked late
    const [filteredAlone] = buildDailyEmployeeAttendanceSummaries([
      lateLineEntryRecord,
    ]);
    expect(filteredAlone.punctuality).toBeNull();
  });

  it("counts Absensi Awal work duration starting from 08:00 WITA (07:40 -> 09:00 = 60 min) and uses exact scan times on unit transfers", () => {
    // Scanned Absensi Awal at 07:40 WITA (23:40 prev UTC), assigned to line at 09:00 WITA (01:00 UTC) -> 08:00-09:00 = 60 min (1 hour)
    expect(
      calculateEffectiveWorkDurationMinutes(
        "2026-12-11T23:40:00.000Z", // 07:40 WITA
        "2026-12-12T01:00:00.000Z", // 09:00 WITA
        { terminalId: "TERM-GENERAL-01", workDate: "2026-12-12" },
      ),
    ).toBe(60);

    // Scanned Absensi Awal at 07:40 WITA, assigned to line at 07:55 WITA (before 08:00) -> 0 min
    expect(
      calculateEffectiveWorkDurationMinutes(
        "2026-12-11T23:40:00.000Z", // 07:40 WITA
        "2026-12-11T23:55:00.000Z", // 07:55 WITA
        { terminalId: "TERM-GENERAL-01", workDate: "2026-12-12" },
      ),
    ).toBe(0);

    // Scanned Absensi Awal at 08:10 WITA -> assigned at 09:00 WITA -> exact 50 min
    expect(
      calculateEffectiveWorkDurationMinutes(
        "2026-12-12T00:10:00.000Z", // 08:10 WITA
        "2026-12-12T01:00:00.000Z", // 09:00 WITA
        { terminalId: "TERM-GENERAL-01", workDate: "2026-12-12" },
      ),
    ).toBe(50);

    // Full workday: AWAL (07:40->09:00 = 1h) + SG (09:00->13:00 = 4h) + TP-1K (13:00->17:00 = 4h) = 9h (540m)
    const awalRec = mapAttendanceRow({
      id: "aaaa1111-aaaa-4aaa-8aaa-aaaaaaaa1111",
      employee_id: "EMP-001",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-GENERAL-01",
      attendance_role: null,
      attendance_status: "present",
      notes: "Masuk lini SG",
      session_id: "TERM-GENERAL-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-11T23:40:00.000Z", // 07:40 WITA
      check_in_at: "2026-12-11T23:40:00.000Z",
      check_out_at: "2026-12-12T01:00:00.000Z", // 09:00 WITA
      work_duration_minutes: null, // computed dynamically via getAttendanceDurationMinutes
      method: "barcode",
      reviewed_at: null,
    });
    const saguRec = mapAttendanceRow({
      id: "bbbb2222-bbbb-4bbb-8bbb-bbbbbbbb2222",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "sagu",
      terminal_id: "TERM-SAGU-01",
      attendance_role: "production_staff",
      attendance_status: "present",
      notes: "Dari Absensi Awal · Pindah ke TP-1K",
      session_id: "TERM-SAGU-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-12T01:00:00.000Z", // 09:00 WITA
      check_in_at: "2026-12-12T01:00:00.000Z",
      check_out_at: "2026-12-12T05:00:00.000Z", // 13:00 WITA
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    });
    const tpRec = mapAttendanceRow({
      id: "cccc3333-cccc-4ccc-8ccc-cccccccc3333",
      employee_id: "EMP-001",
      division_id: "production",
      production_type_id: "tapioka-1kg",
      terminal_id: "TERM-TAPIOKA-1KG-01",
      attendance_role: "production_staff",
      attendance_status: "present",
      notes: "Pindah dari SG",
      session_id: "TERM-TAPIOKA-1KG-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-12T05:00:00.000Z", // 13:00 WITA
      check_in_at: "2026-12-12T05:00:00.000Z",
      check_out_at: "2026-12-12T09:00:00.000Z", // 17:00 WITA
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    });

    expect(getAttendanceDurationMinutes(awalRec)).toBe(60);
    expect(getAttendanceDurationMinutes(saguRec)).toBe(240);
    expect(getAttendanceDurationMinutes(tpRec)).toBe(240);

    const [summary] = buildDailyEmployeeAttendanceSummaries([awalRec, saguRec, tpRec]);
    expect(summary.totalDurationMinutes).toBe(540); // 1h + 4h + 4h = 9h
    expect(summary.punctuality?.status).toBe("on_time");
    expect(summary.transferCount).toBe(1);
  });

  it("maps Kebersihan (TERM-CLEANING-OPS-01) and Lipat Karung (TERM-SACK-FOLDING-01) codes and routes accurately", () => {
    const kebersihanRec = mapAttendanceRow({
      id: "dddd4444-dddd-4ddd-8ddd-dddddddd4444",
      employee_id: "EMP-002",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-CLEANING-OPS-01",
      attendance_role: null,
      attendance_status: "present",
      notes: "Pindah ke LPT-KRG",
      session_id: "TERM-CLEANING-OPS-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-12T01:00:00.000Z", // 08:00 WIB
      check_in_at: "2026-12-12T01:00:00.000Z",
      check_out_at: "2026-12-12T05:00:00.000Z", // 12:00 WIB
      work_duration_minutes: 240,
      method: "barcode",
      reviewed_at: null,
    });
    const lipatKarungRec = mapAttendanceRow({
      id: "eeee5555-eeee-4eee-8eee-eeeeeeee5555",
      employee_id: "EMP-002",
      division_id: "operations",
      production_type_id: null,
      terminal_id: "TERM-SACK-FOLDING-01",
      attendance_role: null,
      attendance_status: "present",
      notes: "Pindah dari KBR",
      session_id: "TERM-SACK-FOLDING-01:2026-12-12",
      work_date: "2026-12-12",
      scanned_at: "2026-12-12T05:00:00.000Z", // 12:00 WIB
      check_in_at: "2026-12-12T05:00:00.000Z",
      check_out_at: "2026-12-12T10:00:00.000Z", // 17:00 WIB
      work_duration_minutes: 300,
      method: "barcode",
      reviewed_at: null,
    });

    const [summary] = buildDailyEmployeeAttendanceSummaries([
      kebersihanRec,
      lipatKarungRec,
    ]);
    expect(summary.routeShort).toBe("KBR → LPT-KRG");
    expect(summary.transferCount).toBe(1);
    expect(summary.totalDurationMinutes).toBe(540);
  });

  it("detects hadir, tidak_hadir, belum_dibagi, and belum_absen employees while excluding test records", () => {
    const employees = [
      { id: "EMP-001", barcode: "PGA-0001", name: "Andi", role: "Staff Produksi" },
      { id: "EMP-002", barcode: "PGA-0002", name: "Budi", role: "Operator Mesin" },
      { id: "EMP-003", barcode: "PGA-0003", name: "Candra", role: "Petugas Gudang" },
      { id: "EMP-004", barcode: "PGA-0004", name: "Dewi", role: "Staff Produksi" },
      {
        id: "EMP-999",
        barcode: "PGA-0999",
        name: "Pegawai Uji Coba",
        role: "Staff Produksi",
        isTestRecord: true,
      },
    ];

    const records = [
      // Andi: Absensi Awal + Sagu -> hadir + hasMorningCheckIn + hasWorkUnitAssignment
      mapAttendanceRow({
        id: "11110000-1111-4111-8111-111111110001",
        employee_id: "EMP-001",
        division_id: "operations",
        production_type_id: null,
        terminal_id: "TERM-GENERAL-01",
        attendance_role: null,
        attendance_status: "present",
        notes: "Masuk lini SG",
        session_id: "TERM-GENERAL-01:2026-12-12",
        work_date: "2026-12-12",
        scanned_at: "2026-12-12T00:50:00.000Z",
        check_in_at: "2026-12-12T00:50:00.000Z",
        check_out_at: "2026-12-12T02:00:00.000Z",
        work_duration_minutes: 60,
        method: "barcode",
        reviewed_at: null,
      }),
      mapAttendanceRow({
        id: "11110000-1111-4111-8111-111111110002",
        employee_id: "EMP-001",
        division_id: "production",
        production_type_id: "sagu",
        terminal_id: "TERM-SAGU-01",
        attendance_role: "production_staff",
        attendance_status: "present",
        notes: "Dari Absensi Awal",
        session_id: "TERM-SAGU-01:2026-12-12",
        work_date: "2026-12-12",
        scanned_at: "2026-12-12T02:00:00.000Z",
        check_in_at: "2026-12-12T02:00:00.000Z",
        check_out_at: null,
        work_duration_minutes: null,
        method: "barcode",
        reviewed_at: null,
      }),
      // Budi: only Absensi Awal -> hadir + hasMorningCheckIn, NOT yet assigned to work unit
      mapAttendanceRow({
        id: "22220000-2222-4222-8222-222222220001",
        employee_id: "EMP-002",
        division_id: "operations",
        production_type_id: null,
        terminal_id: "TERM-GENERAL-01",
        attendance_role: null,
        attendance_status: "present",
        notes: null,
        session_id: "TERM-GENERAL-01:2026-12-12",
        work_date: "2026-12-12",
        scanned_at: "2026-12-12T00:55:00.000Z",
        check_in_at: "2026-12-12T00:55:00.000Z",
        check_out_at: null,
        work_duration_minutes: null,
        method: "barcode",
        reviewed_at: null,
      }),
      // Candra: manual Sakit -> tidak_hadir
      mapAttendanceRow({
        id: "33330000-3333-4333-8333-333333330001",
        employee_id: "EMP-003",
        division_id: "warehouse",
        production_type_id: null,
        terminal_id: null,
        attendance_role: null,
        attendance_status: "sick",
        notes: "Demam",
        session_id: null,
        work_date: "2026-12-12",
        scanned_at: "2026-12-12T01:00:00.000Z",
        check_in_at: null,
        check_out_at: null,
        work_duration_minutes: null,
        method: "manual",
        reviewed_at: null,
      }),
      // Dewi: no record at all -> belum_absen
    ];

    const checklist = buildEmployeeAttendanceChecklist(
      employees,
      records,
      "2026-12-12",
    );

    expect(checklist).toHaveLength(4); // test employee excluded
    const byId = new Map(checklist.map((item) => [item.employee.id, item]));

    expect(byId.get("EMP-001")).toMatchObject({
      status: "hadir",
      hasAttended: true,
      hasMorningCheckIn: true,
      hasWorkUnitAssignment: true,
    });
    expect(byId.get("EMP-002")).toMatchObject({
      status: "hadir",
      hasAttended: true,
      hasMorningCheckIn: true,
      hasWorkUnitAssignment: false,
    });
    expect(byId.get("EMP-003")).toMatchObject({
      status: "tidak_hadir",
      statusLabel: "Sakit",
      hasAttended: true,
    });
    expect(byId.get("EMP-004")).toMatchObject({
      status: "belum_absen",
      statusLabel: "Belum Absen",
      hasAttended: false,
      hasMorningCheckIn: false,
      hasWorkUnitAssignment: false,
    });
  });

  it("extracts, updates, and parses flexible work machine assignments inside attendance notes", () => {
    const withMachine = setWorkMachineInNotes("Dari Absensi Awal", "MJ3");
    expect(withMachine).toBe("Dari Absensi Awal · Mesin: MJ3");
    expect(extractWorkMachineFromNotes(withMachine)).toBe("MJ3");
    expect(parseMachineNumberFromLabel("MJ3")).toEqual({
      prefix: "MJ",
      number: "3",
    });

    const afterTransfer = `${withMachine} · Pindah ke KBR`;
    expect(extractWorkMachineFromNotes(afterTransfer)).toBe("MJ3");

    const updated = setWorkMachineInNotes(afterTransfer, "M4");
    expect(updated).toBe("Dari Absensi Awal · Pindah ke KBR · Mesin: M4");
    expect(extractWorkMachineFromNotes(updated)).toBe("M4");
    expect(parseMachineNumberFromLabel("M4")).toEqual({
      prefix: "M",
      number: "4",
    });

    const cleared = setWorkMachineInNotes(updated, "");
    expect(cleared).toBe("Dari Absensi Awal · Pindah ke KBR");
    expect(extractWorkMachineFromNotes(cleared)).toBeNull();
  });

  it("resolves line attendance accurately by role, honors Packing -> Tumpah transfers, keeps line-free tasks isolated, and excludes operators from lineWorkers", () => {
    const employees = [
      { id: "EMP-001", barcode: "PGA-0001", name: "Andi Tumpah", role: "Tumpah" },
      { id: "EMP-002", barcode: "PGA-0002", name: "Budi Pindah", role: "Packing" },
      { id: "EMP-003", barcode: "PGA-0003", name: "Citra Packing", role: "Packing" },
      { id: "EMP-004", barcode: "PGA-0004", name: "Dedi Operator", role: "Operator Mesin" },
      { id: "EMP-005", barcode: "PGA-0005", name: "Eko Pallet BB", role: "Pallet Bahan Baku" },
      { id: "EMP-006", barcode: "PGA-0006", name: "Fajar Sagu", role: "Tumpah" },
    ];

    const records = [
      // EMP-001: Tumpah Tapioka 1 kg on M3
      {
        id: "r1",
        employeeId: "EMP-001",
        divisionId: "production" as const,
        productionTypeId: "tapioka-1kg" as const,
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "tumpah" as const,
        attendanceStatus: "present" as const,
        notes: "Dari Absensi Awal · Mesin: M3",
        workDate: "2026-12-30",
        scannedAt: "2026-12-30T00:05:00.000Z",
        checkInAt: "2026-12-30T00:05:00.000Z",
        method: "barcode" as const,
      },
      // EMP-002: Initially scanned Packing at 08:00, immediately transferred to Tumpah at 08:04 (4 min correction)
      {
        id: "r2-old",
        employeeId: "EMP-002",
        divisionId: "production" as const,
        productionTypeId: "tapioka-1kg" as const,
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "packing" as const,
        attendanceStatus: "present" as const,
        notes: "Dari Absensi Awal · Mesin: MJ1 · Pindah ke TP-1K",
        workDate: "2026-12-30",
        scannedAt: "2026-12-30T00:00:00.000Z",
        checkInAt: "2026-12-30T00:00:00.000Z",
        checkOutAt: "2026-12-30T00:04:00.000Z",
        workDurationMinutes: 4,
        method: "barcode" as const,
      },
      {
        id: "r2-new",
        employeeId: "EMP-002",
        divisionId: "production" as const,
        productionTypeId: "tapioka-1kg" as const,
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "tumpah" as const,
        attendanceStatus: "present" as const,
        notes: "Pindah dari TP-1K · Mesin: M5",
        workDate: "2026-12-30",
        scannedAt: "2026-12-30T00:04:00.000Z",
        checkInAt: "2026-12-30T00:04:00.000Z",
        method: "barcode" as const,
      },
      // EMP-003: Packing Tapioka 500 gr on MJ2
      {
        id: "r3",
        employeeId: "EMP-003",
        divisionId: "production" as const,
        productionTypeId: "tapioka-500gr" as const,
        terminalId: "TERM-TAPIOKA-500G-01",
        attendanceRole: "packing" as const,
        attendanceStatus: "present" as const,
        notes: "Dari Absensi Awal · Mesin: MJ2",
        workDate: "2026-12-30",
        scannedAt: "2026-12-30T00:02:00.000Z",
        checkInAt: "2026-12-30T00:02:00.000Z",
        method: "barcode" as const,
      },
      // EMP-004: Operator Mesin Tapioka
      {
        id: "r4",
        employeeId: "EMP-004",
        divisionId: "production" as const,
        productionTypeId: "tapioka-1kg" as const,
        terminalId: "TERM-TAPIOKA-1KG-01",
        attendanceRole: "machine_operator" as const,
        attendanceStatus: "present" as const,
        notes: "Mesin: M1",
        workDate: "2026-12-30",
        scannedAt: "2026-12-30T00:01:00.000Z",
        checkInAt: "2026-12-30T00:01:00.000Z",
        method: "barcode" as const,
      },
      // EMP-005: Pallet Bahan Baku (line-free operational terminal)
      {
        id: "r5",
        employeeId: "EMP-005",
        divisionId: "operations" as const,
        terminalId: "TERM-PALLET-MATERIAL-01",
        attendanceStatus: "present" as const,
        workDate: "2026-12-30",
        scannedAt: "2026-12-30T00:03:00.000Z",
        checkInAt: "2026-12-30T00:03:00.000Z",
        method: "barcode" as const,
      },
      // EMP-006: Tumpah Sagu (must NOT leak into Tapioka)
      {
        id: "r6",
        employeeId: "EMP-006",
        divisionId: "production" as const,
        productionTypeId: "sagu" as const,
        terminalId: "TERM-SAGU-01",
        attendanceRole: "tumpah" as const,
        attendanceStatus: "present" as const,
        workDate: "2026-12-30",
        scannedAt: "2026-12-30T00:06:00.000Z",
        checkInAt: "2026-12-30T00:06:00.000Z",
        method: "barcode" as const,
      },
    ];

    const tapioca = resolveProductionLineAttendance({
      attendance: records,
      employees,
      reportDate: "2026-12-30",
      productionTypeId: "tapioka-1kg",
    });

    // Tumpah dropdown has BOTH Andi and Budi (and NOT Fajar from Sagu!)
    expect(tapioca.byRole.tumpah.map((e) => e.name)).toEqual([
      "Andi Tumpah",
      "Budi Pindah",
    ]);
    // Budi's 4-min superseded Packing correction does NOT ghost-appear in Packing
    expect(tapioca.byRole.packing.map((e) => e.name)).toEqual(["Citra Packing"]);
    // Auto-fill assigns Budi to Tumpah (M5), never stolen by Packing!
    expect(tapioca.orderedTapiocaTasks).toEqual([
      expect.objectContaining({ name: "Citra Packing", task: "packing", workMachine: "MJ2" }),
      expect.objectContaining({ name: "Andi Tumpah", task: "tumpah", workMachine: "M3" }),
      expect.objectContaining({ name: "Budi Pindah", task: "tumpah", workMachine: "M5" }),
    ]);
    // lineWorkers excludes Operator Mesin (EMP-004) and Pallet BB (EMP-005)
    expect(tapioca.lineWorkers.map((e) => e.name)).toEqual([
      "Andi Tumpah",
      "Budi Pindah",
      "Citra Packing",
    ]);
    // Operational task dropdown exposes Pallet BB only when Pallet BB task is selected
    expect(tapioca.operationalTasks.pallet_material.map((e) => e.name)).toEqual([
      "Eko Pallet BB",
    ]);

    const sagu = resolveProductionLineAttendance({
      attendance: records,
      employees,
      reportDate: "2026-12-30",
      productionTypeId: "sagu",
    });
    expect(sagu.byRole.tumpah.map((e) => e.name)).toEqual(["Fajar Sagu"]);
    expect(sagu.lineWorkers.map((e) => e.name)).toEqual(["Fajar Sagu"]);
  });
});
