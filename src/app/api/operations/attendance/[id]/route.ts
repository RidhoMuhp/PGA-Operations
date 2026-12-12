import { OPERATIONAL_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  calculateEffectiveWorkDurationMinutes,
  getStaffAttendanceDivision,
} from "@/lib/attendance";
import { mapAttendanceRow } from "@/lib/operationsMappers";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";
import type { AttendanceRow } from "@/lib/postgres/database.types";
import { isRecord, isValidDate } from "@/lib/operationsValidation";
import {
  attendanceStatusOptions,
  attendanceRoleOptions,
  type AttendanceStatus,
  type AttendanceRole,
  usesAttendanceRole,
} from "@/types/operations";

export const runtime = "nodejs";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isAttendanceRole(value: unknown): value is AttendanceRole {
  return attendanceRoleOptions.some((option) => option.value === value);
}

function isAttendanceStatus(value: unknown): value is AttendanceStatus {
  return attendanceStatusOptions.some((option) => option.value === value);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: OPERATIONAL_ROLES,
  });
  if (unavailable) return unavailable;

  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return Response.json(
      { error: "ID catatan absensi tidak valid." },
      { status: 400 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Data perubahan absensi bukan JSON yang valid." },
      { status: 400 },
    );
  }

  if (
    !isRecord(body) ||
    typeof body.employeeId !== "string" ||
    !body.employeeId.trim() ||
    !isValidDate(body.workDate) ||
    typeof body.scannedAt !== "string" ||
    !Number.isFinite(Date.parse(body.scannedAt))
  ) {
    return Response.json(
      { error: "Pegawai, tanggal kerja, atau waktu scan tidak valid." },
      { status: 400 },
    );
  }

  try {
    const { rows: currentRows } = await query<AttendanceRow>(
      "select * from public.operations_attendance_records where id = $1",
      [id],
    );
    const current = currentRows[0];
    if (!current) {
      return Response.json(
        { error: "Catatan absensi tidak ditemukan." },
        { status: 404 },
      );
    }
    if (current.reviewed_at) {
      return Response.json(
        { error: "Catatan absensi yang sudah ditinjau tidak dapat diedit." },
        { status: 409 },
      );
    }

    const attendanceRole = body.attendanceRole;
    const updatesStaffAttendance =
      body.attendanceStatus !== undefined || body.notes !== undefined;
    if (
      (body.attendanceStatus !== undefined &&
        !isAttendanceStatus(body.attendanceStatus)) ||
      (body.notes !== undefined &&
        (typeof body.notes !== "string" || body.notes.length > 1000))
    ) {
      return Response.json(
        { error: "Status atau keterangan absensi tidak valid." },
        { status: 400 },
      );
    }
    if (
      updatesStaffAttendance &&
      current.division_id !== "warehouse" &&
      current.division_id !== "cleaning"
    ) {
      return Response.json(
        {
          error:
            "Status dan keterangan hanya dapat diubah untuk absensi Gudang/Kebersihan.",
        },
        { status: 400 },
      );
    }
    if (
      (attendanceRole !== undefined && !isAttendanceRole(attendanceRole)) ||
      (attendanceRole !== undefined &&
        !usesAttendanceRole(current.production_type_id))
    ) {
      return Response.json(
        { error: "Kategori absensi tidak valid untuk terminal ini." },
        { status: 400 },
      );
    }

    const hasCheckOutField = "checkOutAt" in body;
    const isTimedShiftRecord =
      current.division_id === "production" ||
      current.division_id === "operations";
    if (hasCheckOutField && !isTimedShiftRecord) {
      return Response.json(
        {
          error:
            "Waktu pulang hanya berlaku untuk absensi Produksi atau Absensi Awal.",
        },
        { status: 400 },
      );
    }

    const nextScannedAtIso = new Date(body.scannedAt).toISOString();
    let nextCheckInAt: string | null = isTimedShiftRecord
      ? nextScannedAtIso
      : (current.check_in_at ?? null);
    let nextCheckOutAt: string | null = current.check_out_at ?? null;
    let nextWorkDurationMinutes: number | null =
      current.work_duration_minutes ?? null;

    if (isTimedShiftRecord) {
      if (hasCheckOutField) {
        if (body.checkOutAt === null || body.checkOutAt === "") {
          nextCheckOutAt = null;
          nextWorkDurationMinutes = null;
        } else if (
          typeof body.checkOutAt === "string" &&
          Number.isFinite(Date.parse(body.checkOutAt))
        ) {
          nextCheckOutAt = new Date(body.checkOutAt).toISOString();
        } else {
          return Response.json(
            { error: "Format waktu pulang tidak valid." },
            { status: 400 },
          );
        }
      }

      if (nextCheckOutAt) {
        const computed = calculateEffectiveWorkDurationMinutes(
          nextCheckInAt ?? nextScannedAtIso,
          nextCheckOutAt,
          { terminalId: current.terminal_id, workDate: body.workDate },
        );
        if (computed === null) {
          return Response.json(
            { error: "Waktu pulang tidak boleh lebih awal dari waktu masuk." },
            { status: 400 },
          );
        }
        nextWorkDurationMinutes = computed;
      } else {
        nextWorkDurationMinutes = null;
      }
    } else {
      nextCheckInAt = current.check_in_at ?? null;
    }

    const { rows: employeeRows } = await query<{
      employee_id: string;
      role: string;
    }>(
      "select employee_id, role from public.operations_employees where employee_id = $1",
      [body.employeeId.trim()],
    );
    const employee = employeeRows[0];
    if (!employee) {
      return Response.json(
        { error: "Pegawai tidak ditemukan." },
        { status: 400 },
      );
    }
    if (
      (current.division_id === "warehouse" ||
        current.division_id === "cleaning") &&
      getStaffAttendanceDivision(employee.role) !== current.division_id
    ) {
      return Response.json(
        { error: "Pegawai tidak terdaftar untuk divisi absensi ini." },
        { status: 403 },
      );
    }

    const sessionId =
      current.method === "barcode" && current.terminal_id
        ? `${current.terminal_id}:${body.workDate}`
        : current.session_id;

    const { rows: updatedRows } =
      isTimedShiftRecord
        ? await query<AttendanceRow>(
            `update public.operations_attendance_records
             set employee_id = $1, work_date = $2, scanned_at = $3, session_id = $4,
                 attendance_role = $5, check_in_at = $6, check_out_at = $7,
                 work_duration_minutes = $8
             where id = $9 and reviewed_at is null
             returning *`,
            [
              employee.employee_id,
              body.workDate,
              nextScannedAtIso,
              sessionId,
              attendanceRole !== undefined
                ? attendanceRole
                : current.attendance_role,
              nextCheckInAt,
              nextCheckOutAt,
              nextWorkDurationMinutes,
              id,
            ],
          )
        : await query<AttendanceRow>(
            `update public.operations_attendance_records
             set employee_id = $1, work_date = $2, scanned_at = $3, session_id = $4,
                 attendance_role = $5, attendance_status = $6, notes = $7
             where id = $8 and reviewed_at is null
             returning *`,
            [
              employee.employee_id,
              body.workDate,
              nextScannedAtIso,
              sessionId,
              attendanceRole !== undefined
                ? attendanceRole
                : current.attendance_role,
              body.attendanceStatus !== undefined
                ? body.attendanceStatus
                : current.attendance_status,
              body.notes !== undefined
                ? body.notes.trim() || null
                : current.notes,
              id,
            ],
          );

    const updated = updatedRows[0];
    if (!updated) {
      return Response.json(
        {
          error:
            "Catatan absensi berubah atau sudah ditinjau. Muat ulang sebelum mencoba lagi.",
        },
        { status: 409 },
      );
    }

    return Response.json({ record: mapAttendanceRow(updated) });
  } catch (error) {
    if (isPostgresErrorCode(error, "23505")) {
      return Response.json(
        {
          error:
            "Pegawai sudah memiliki catatan absensi pada divisi, terminal, dan tanggal tersebut.",
        },
        { status: 409 },
      );
    }
    if (isPostgresErrorCode(error, "42703")) {
      return Response.json(
        {
          error:
            "Skema absensi masuk/pulang belum dimigrasi di database. Jalankan migrasi 20261130_production_attendance_checkin_checkout.sql terlebih dahulu.",
        },
        { status: 503 },
      );
    }
    console.error("PostgreSQL attendance update failed", error);
    return Response.json(
      { error: "Koneksi database absensi gagal." },
      { status: 503 },
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: OPERATIONAL_ROLES,
  });
  if (unavailable) return unavailable;

  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return Response.json(
      { error: "ID catatan absensi tidak valid." },
      { status: 400 },
    );
  }

  try {
    const { rows } = await query<{ id: string; reviewed_at: string | null }>(
      "select id, reviewed_at from public.operations_attendance_records where id = $1",
      [id],
    );
    const current = rows[0];
    if (!current) {
      return Response.json(
        { error: "Catatan absensi tidak ditemukan." },
        { status: 404 },
      );
    }
    if (current.reviewed_at) {
      return Response.json(
        { error: "Catatan absensi yang sudah ditinjau tidak dapat dihapus." },
        { status: 409 },
      );
    }

    const { rows: deleted } = await query<{ id: string }>(
      `delete from public.operations_attendance_records
       where id = $1 and reviewed_at is null
       returning id`,
      [id],
    );
    if (!deleted[0]) {
      return Response.json(
        {
          error:
            "Catatan absensi berubah atau sudah ditinjau. Muat ulang sebelum mencoba lagi.",
        },
        { status: 409 },
      );
    }
    return Response.json({ success: true });
  } catch (error) {
    console.error("PostgreSQL attendance delete failed", error);
    return Response.json(
      { error: "Catatan absensi gagal dihapus." },
      { status: 503 },
    );
  }
}
