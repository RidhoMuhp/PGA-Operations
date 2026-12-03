import { OPERATIONAL_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { getStaffAttendanceDivision } from "@/lib/attendance";
import { mapAttendanceRow } from "@/lib/operationsMappers";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";
import type { AttendanceRow } from "@/lib/postgres/database.types";
import { isRecord, isValidDate } from "@/lib/operationsValidation";
import {
  attendanceStatusOptions,
  type AttendanceStatus,
  type StaffAttendanceDivision,
} from "@/types/operations";

export const runtime = "nodejs";

function isStaffAttendanceDivision(
  value: unknown,
): value is StaffAttendanceDivision {
  return value === "warehouse" || value === "cleaning";
}

function isAttendanceStatus(value: unknown): value is AttendanceStatus {
  return attendanceStatusOptions.some((option) => option.value === value);
}

/** Creates one manual warehouse/cleaning attendance record for an employee and date. */
export async function POST(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: OPERATIONAL_ROLES,
  });
  if (unavailable) return unavailable;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Data absensi bukan JSON yang valid." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    typeof body.employeeId !== "string" ||
    !body.employeeId.trim() ||
    !isStaffAttendanceDivision(body.divisionId) ||
    !isValidDate(body.workDate) ||
    !isAttendanceStatus(body.attendanceStatus) ||
    (body.notes !== undefined &&
      (typeof body.notes !== "string" || body.notes.length > 1000))
  ) {
    return Response.json({ error: "Data absensi manual tidak valid." }, { status: 400 });
  }

  try {
    const { rows: employeeRows } = await query<{
      employee_id: string;
      full_name: string;
      role: string;
    }>(
      `select employee_id, full_name, role
       from public.operations_employees
       where employee_id = $1`,
      [body.employeeId.trim()],
    );
    const employee = employeeRows[0];
    if (!employee) {
      return Response.json({ error: "Pegawai tidak ditemukan." }, { status: 404 });
    }
    if (getStaffAttendanceDivision(employee.role) !== body.divisionId) {
      return Response.json(
        { error: "Pegawai tidak terdaftar untuk absensi divisi ini." },
        { status: 403 },
      );
    }

    const { rows } = await query<AttendanceRow>(
      `insert into public.operations_attendance_records (
        employee_id, division_id, attendance_status, notes, work_date, method
      ) values ($1, $2, $3, $4, $5, 'manual')
      returning *`,
      [
        employee.employee_id,
        body.divisionId,
        body.attendanceStatus,
        typeof body.notes === "string" ? body.notes.trim() || null : null,
        body.workDate,
      ],
    );
    const row = rows[0];
    if (!row) {
      console.error("PostgreSQL manual attendance insert returned no row.");
      return Response.json({ error: "Absensi manual gagal disimpan." }, { status: 503 });
    }
    return Response.json({ success: true, record: mapAttendanceRow(row) });
  } catch (error) {
    if (isPostgresErrorCode(error, "23505")) {
      return Response.json(
        { error: "Absensi pegawai untuk divisi dan tanggal ini sudah tercatat." },
        { status: 409 },
      );
    }
    console.error("PostgreSQL manual attendance request failed", error);
    return Response.json({ error: "Koneksi database absensi gagal." }, { status: 503 });
  }
}
