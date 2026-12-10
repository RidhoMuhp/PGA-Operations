import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildDailyEmployeeAttendanceSummaries,
  calculateWorkDurationMinutes,
  evaluateCheckInPunctuality,
  evaluateCheckOutTiming,
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendancePresenceLabel,
  getAttendanceRemarkInfo,
  getProductionAttendanceCompletionStatus,
  getProductionLineShortCode,
  isAttendancePresent,
  isProductionStaffRole,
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

  it("maps short production line codes and enforces 08:00-17:00 WIB (+15m tolerance) punctuality rules", () => {
    expect(getProductionLineShortCode("sagu")).toBe("SG");
    expect(getProductionLineShortCode("tapioka-1kg")).toBe("TP-1K");
    expect(getProductionLineShortCode("tapioka-500gr")).toBe("TP-500");
    expect(getProductionLineShortCode("tapioka-200gr")).toBe("TP-200");
    expect(getProductionLineShortCode("tapioka-2kg")).toBe("TP-2K");
    expect(getProductionLineShortCode("maizena")).toBe("MZ");
    expect(getProductionLineShortCode("maizena-rk")).toBe("MZ-RK");

    // 08:00 WIB (01:00 UTC) & 08:15 WIB (01:15 UTC) -> Tepat Waktu
    expect(evaluateCheckInPunctuality("2026-12-05T01:00:00.000Z")).toEqual({
      status: "on_time",
      lateMinutes: 0,
      label: "Tepat Waktu",
    });
    expect(evaluateCheckInPunctuality("2026-12-05T01:15:00.000Z")).toEqual({
      status: "on_time",
      lateMinutes: 0,
      label: "Tepat Waktu",
    });
    // 08:16 WIB (01:16 UTC) -> Terlambat 16 menit
    expect(evaluateCheckInPunctuality("2026-12-05T01:16:00.000Z")).toEqual({
      status: "late",
      lateMinutes: 16,
      label: "Terlambat 16 menit",
    });
    // 09:05 WIB (02:05 UTC) -> Terlambat 1 jam 5 menit
    expect(evaluateCheckInPunctuality("2026-12-05T02:05:00.000Z")).toEqual({
      status: "late",
      lateMinutes: 65,
      label: "Terlambat 1 jam 5 menit",
    });

    // Check-out vs 17:00 WIB (10:00 UTC)
    expect(evaluateCheckOutTiming("2026-12-05T09:30:00.000Z")).toEqual({
      status: "early",
      diffMinutes: 30,
      label: "Pulang Awal (-30 menit)",
    });
    expect(evaluateCheckOutTiming("2026-12-05T10:00:00.000Z")).toEqual({
      status: "on_time",
      diffMinutes: 0,
      label: "Selesai Tepat Waktu",
    });
    expect(evaluateCheckOutTiming("2026-12-05T10:30:00.000Z")).toEqual({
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
        scannedAt: "2026-12-05T01:05:00.000Z", // 08:05 WIB
        checkInAt: "2026-12-05T01:05:00.000Z",
        checkOutAt: "2026-12-05T03:30:00.000Z", // 10:30 WIB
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
        scannedAt: "2026-12-05T03:30:00.000Z", // 10:30 WIB
        checkInAt: "2026-12-05T03:30:00.000Z",
        checkOutAt: "2026-12-05T06:30:00.000Z", // 13:30 WIB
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
        scannedAt: "2026-12-05T06:30:00.000Z", // 13:30 WIB
        checkInAt: "2026-12-05T06:30:00.000Z",
        checkOutAt: "2026-12-05T10:00:00.000Z", // 17:00 WIB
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

  it("records Production CHECK IN as HADIR with check_in_at", async () => {
    const insertedRow: AttendanceRow = {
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

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [saguTerminal] })
      .mockResolvedValueOnce({ rows: [] }) // todayProductionRows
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
    expect(body.message).toContain("HADIR (Masuk)");
    expect(body.record.checkInAt).toBe("2026-11-30T00:00:00.000Z");
    expect(body.record.attendanceStatus).toBe("present");
  });

  it("rejects duplicate CHECK IN for the same session with 409", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [saguTerminal] })
      .mockResolvedValueOnce({ rows: [] }) // todayProductionRows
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

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [tapiokaTerminal] })
      .mockResolvedValueOnce({ rows: [] }) // todayProductionRows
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

    mockQuery
      .mockResolvedValueOnce({ rows: [employeeRow] })
      .mockResolvedValueOnce({ rows: [tapiokaTerminal] })
      .mockResolvedValueOnce({ rows: [openSaguRow] }) // todayProductionRows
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
      scanned_at: "2026-12-10T00:50:00.000Z", // 07:50 WIB (Tepat Waktu)
      check_in_at: "2026-12-10T00:50:00.000Z",
      check_out_at: null,
      work_duration_minutes: null,
      method: "barcode",
      reviewed_at: null,
    };

    // 1. Scan Absensi Awal at 07:50 WIB (no role needed)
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

    // 2. Assigned to Sagu at 08:25 WIB -> auto-closes Absensi Awal, preserves 07:50 punctuality!
    const morningClosedRow: AttendanceRow = {
      ...morningOpenRow,
      check_out_at: "2026-12-10T01:25:00.000Z", // 08:25 WIB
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
      scanned_at: "2026-12-10T01:25:00.000Z",
      check_in_at: "2026-12-10T01:25:00.000Z",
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
      check_out_at: "2026-12-10T10:00:00.000Z", // 17:00 WIB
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
});
