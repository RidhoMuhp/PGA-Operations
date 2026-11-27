import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { getStaffAttendanceDivision } from "@/lib/attendance";
import { mapAttendanceRow } from "@/lib/operationsMappers";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";
import type {
  AttendanceRow,
  EmployeeRow,
  TerminalRow,
} from "@/lib/postgres/database.types";
import { isRecord, isValidDate } from "@/lib/operationsValidation";
import {
  attendanceRoleOptions,
  type AttendanceRole,
  usesAttendanceRole,
} from "@/types/operations";

export const runtime = "nodejs";

function isAttendanceRole(value: unknown): value is AttendanceRole {
  return attendanceRoleOptions.some((option) => option.value === value);
}

export async function POST(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request);
  if (unavailable) return unavailable;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Request scan bukan JSON yang valid." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return Response.json({ error: "Data scan tidak valid." }, { status: 400 });
  }

  const barcode = typeof body.barcode === "string" ? body.barcode.trim().toLocaleUpperCase() : "";
  const terminalId = typeof body.terminalId === "string" ? body.terminalId.trim() : "";
  const workDate = body.workDate;
  if (!barcode || !terminalId || !isValidDate(workDate)) {
    return Response.json({ error: "Barcode, terminal, atau tanggal scan tidak valid." }, { status: 400 });
  }

  let duplicateMessage =
    "Pegawai sudah memindai barcode di terminal ini hari ini. Scan duplikat tidak disimpan.";

  try {
    const [employeeResult, terminalResult] = await Promise.all([
      query<EmployeeRow>(
        "select * from public.operations_employees where barcode = $1",
        [barcode],
      ),
      query<TerminalRow>(
        "select * from public.operations_attendance_terminals where id = $1 and is_active = true",
        [terminalId],
      ),
    ]);
    const employee = employeeResult.rows[0];
    const terminal = terminalResult.rows[0];

    if (!employee) {
      return Response.json({ error: "Barcode pegawai tidak ditemukan." }, { status: 404 });
    }
    if (!terminal) {
      return Response.json({ error: "Terminal absensi tidak aktif atau tidak terdaftar." }, { status: 404 });
    }
    if (
      (terminal.division_id === "warehouse" || terminal.division_id === "cleaning") &&
      getStaffAttendanceDivision(employee.role) !== terminal.division_id
    ) {
      return Response.json(
        { error: "Pegawai tidak terdaftar untuk terminal divisi ini." },
        { status: 403 },
      );
    }

    const requiresAttendanceRole = usesAttendanceRole(terminal.production_type_id);
    if (
      (requiresAttendanceRole && !isAttendanceRole(body.attendanceRole)) ||
      (!requiresAttendanceRole && body.attendanceRole !== undefined)
    ) {
      return Response.json(
        { error: "Kategori absensi wajib dipilih untuk terminal Sagu atau Maizena RK." },
        { status: 400 },
      );
    }

    const attendanceRole = isAttendanceRole(body.attendanceRole)
      ? body.attendanceRole
      : null;
    const roleLabel = attendanceRoleOptions.find(
      (option) => option.value === attendanceRole,
    )?.label;
    duplicateMessage = `${employee.full_name} sudah memindai barcode di terminal ini hari ini${roleLabel ? ` sebagai ${roleLabel.toLocaleLowerCase()}` : ""}. Scan duplikat tidak disimpan.`;
    const sessionId = `${terminal.id}:${workDate}`;
    const { rows } = await query<AttendanceRow>(
      `insert into public.operations_attendance_records (
        employee_id, division_id, production_type_id, terminal_id, attendance_role,
        attendance_status, session_id, work_date, method
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, 'barcode')
      returning *`,
      [
        employee.employee_id,
        terminal.division_id,
        terminal.production_type_id,
        terminal.id,
        attendanceRole,
        terminal.division_id === "warehouse" || terminal.division_id === "cleaning"
          ? "present"
          : null,
        sessionId,
        workDate,
      ],
    );
    const row = rows[0];
    if (!row) {
      console.error("PostgreSQL attendance insert returned no row.");
      return Response.json({ error: "Scan gagal disimpan ke database." }, { status: 503 });
    }

    return Response.json({
      success: true,
      message: roleLabel
        ? `${employee.full_name} tercatat sebagai ${roleLabel.toLocaleLowerCase()} di terminal ${terminal.id}.`
        : `${employee.full_name} tercatat di terminal ${terminal.id}.`,
      record: mapAttendanceRow(row),
    });
  } catch (error) {
    if (isPostgresErrorCode(error, "23505")) {
      return Response.json(
        {
          success: false,
          message: duplicateMessage,
        },
        { status: 409 },
      );
    }
    console.error("PostgreSQL attendance request failed", error);
    return Response.json({ error: "Koneksi database absensi gagal." }, { status: 503 });
  }
}
