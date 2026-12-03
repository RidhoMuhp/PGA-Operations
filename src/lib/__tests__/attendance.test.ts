import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  calculateWorkDurationMinutes,
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendancePresenceLabel,
  getAttendanceRemarkInfo,
  getProductionAttendanceCompletionStatus,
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
});
