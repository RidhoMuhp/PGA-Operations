import { OPERATIONAL_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  formatWorkDuration,
  getStaffAttendanceDivision,
} from "@/lib/attendance";
import { mapAttendanceRow } from "@/lib/operationsMappers";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";
import type {
  AttendanceRow,
  EmployeeRow,
  TerminalRow,
} from "@/lib/postgres/database.types";
import { isRecord, isValidDate } from "@/lib/operationsValidation";
import {
  attendanceEventOptions,
  attendanceRoleOptions,
  type AttendanceEventType,
  type AttendanceRole,
  usesAttendanceRole,
} from "@/types/operations";

export const runtime = "nodejs";

function isAttendanceRole(value: unknown): value is AttendanceRole {
  return attendanceRoleOptions.some((option) => option.value === value);
}

function isAttendanceEventType(value: unknown): value is AttendanceEventType {
  return attendanceEventOptions.some((option) => option.value === value);
}

function formatClock(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export async function POST(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: OPERATIONAL_ROLES,
  });
  if (unavailable) return unavailable;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Request scan bukan JSON yang valid." },
      { status: 400 },
    );
  }

  if (!isRecord(body)) {
    return Response.json({ error: "Data scan tidak valid." }, { status: 400 });
  }

  const barcode =
    typeof body.barcode === "string"
      ? body.barcode.trim().toLocaleUpperCase()
      : "";
  const terminalId =
    typeof body.terminalId === "string" ? body.terminalId.trim() : "";
  const workDate = body.workDate;
  if (!barcode || !terminalId || !isValidDate(workDate)) {
    return Response.json(
      { error: "Barcode, terminal, atau tanggal scan tidak valid." },
      { status: 400 },
    );
  }

  if (
    body.attendanceType !== undefined &&
    !isAttendanceEventType(body.attendanceType)
  ) {
    return Response.json(
      { error: "Jenis absensi tidak valid. Pilih Masuk atau Pulang." },
      { status: 400 },
    );
  }
  const attendanceType: AttendanceEventType =
    body.attendanceType ?? "check_in";

  let duplicateMessage =
    "Pegawai sudah melakukan absen masuk di terminal ini hari ini. Scan duplikat tidak disimpan.";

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
      return Response.json(
        { error: "Barcode pegawai tidak ditemukan." },
        { status: 404 },
      );
    }
    if (!terminal) {
      return Response.json(
        { error: "Terminal absensi tidak aktif atau tidak terdaftar." },
        { status: 404 },
      );
    }
    if (
      (terminal.division_id === "warehouse" ||
        terminal.division_id === "cleaning") &&
      getStaffAttendanceDivision(employee.role) !== terminal.division_id
    ) {
      return Response.json(
        { error: "Pegawai tidak terdaftar untuk terminal divisi ini." },
        { status: 403 },
      );
    }

    const isProductionTerminal = terminal.division_id === "production";
    if (!isProductionTerminal && attendanceType === "check_out") {
      return Response.json(
        { error: "Absen pulang (Check Out) hanya berlaku untuk terminal Produksi." },
        { status: 400 },
      );
    }

    const requiresAttendanceRole = usesAttendanceRole(
      terminal.production_type_id,
    );
    if (
      (requiresAttendanceRole && !isAttendanceRole(body.attendanceRole)) ||
      (!requiresAttendanceRole && body.attendanceRole !== undefined)
    ) {
      return Response.json(
        {
          error:
            "Kategori absensi wajib dipilih untuk terminal produksi ini.",
        },
        { status: 400 },
      );
    }

    const attendanceRole = isAttendanceRole(body.attendanceRole)
      ? body.attendanceRole
      : null;
    const roleLabel = attendanceRoleOptions.find(
      (option) => option.value === attendanceRole,
    )?.label;
    const roleSuffix = roleLabel
      ? ` sebagai ${roleLabel.toLocaleLowerCase()}`
      : "";
    const sessionId = `${terminal.id}:${workDate}`;

    if (isProductionTerminal && attendanceType === "check_out") {
      const { rows: existingRows } = await query<AttendanceRow>(
        `select * from public.operations_attendance_records
         where employee_id = $1
           and division_id = 'production'
           and production_type_id = $2
           and terminal_id = $3
           and session_id = $4
           and coalesce(attendance_role, '') = coalesce($5, '')
           and method = 'barcode'
         limit 1`,
        [
          employee.employee_id,
          terminal.production_type_id,
          terminal.id,
          sessionId,
          attendanceRole,
        ],
      );
      const existing = existingRows[0];
      if (!existing) {
        return Response.json(
          {
            success: false,
            error: `${employee.full_name} belum memiliki catatan absen masuk di terminal ${terminal.id} hari ini${roleSuffix}. Lakukan absen masuk terlebih dahulu.`,
          },
          { status: 404 },
        );
      }
      if (existing.check_out_at) {
        return Response.json(
          {
            success: false,
            error: `${employee.full_name} sudah melakukan absen pulang (Check Out) pada sesi ini pukul ${formatClock(existing.check_out_at)}${roleSuffix}. Scan duplikat tidak disimpan.`,
          },
          { status: 409 },
        );
      }

      const { rows: updatedRows } = await query<AttendanceRow>(
        `update public.operations_attendance_records
         set check_in_at = coalesce(check_in_at, scanned_at),
             check_out_at = now(),
             work_duration_minutes = floor(
               extract(epoch from (now() - coalesce(check_in_at, scanned_at))) / 60
             )::integer,
             attendance_status = coalesce(attendance_status, 'present')
         where id = $1
           and check_out_at is null
         returning *`,
        [existing.id],
      );
      const updated = updatedRows[0];
      if (!updated) {
        return Response.json(
          {
            success: false,
            error: `${employee.full_name} sudah melakukan absen pulang (Check Out) pada sesi ini${roleSuffix}.`,
          },
          { status: 409 },
        );
      }

      const durationText = formatWorkDuration(updated.work_duration_minutes);
      return Response.json({
        success: true,
        message: `${employee.full_name} tercatat PULANG${roleSuffix} di terminal ${terminal.id} · Durasi kerja: ${durationText}.`,
        record: mapAttendanceRow(updated),
      });
    }

    duplicateMessage = isProductionTerminal
      ? `${employee.full_name} sudah melakukan absen masuk (Check In) di terminal ini hari ini${roleSuffix}. Scan duplikat tidak disimpan.`
      : `${employee.full_name} sudah memindai barcode di terminal ini hari ini${roleSuffix}. Scan duplikat tidak disimpan.`;

    const { rows } = isProductionTerminal
      ? await query<AttendanceRow>(
          `insert into public.operations_attendance_records (
            employee_id, division_id, production_type_id, terminal_id, attendance_role,
            attendance_status, session_id, work_date, check_in_at, method
          ) values ($1, $2, $3, $4, $5, 'present', $6, $7, now(), 'barcode')
          returning *`,
          [
            employee.employee_id,
            terminal.division_id,
            terminal.production_type_id,
            terminal.id,
            attendanceRole,
            sessionId,
            workDate,
          ],
        )
      : await query<AttendanceRow>(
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
            terminal.division_id === "warehouse" ||
            terminal.division_id === "cleaning"
              ? "present"
              : null,
            sessionId,
            workDate,
          ],
        );

    const row = rows[0];
    if (!row) {
      console.error("PostgreSQL attendance insert returned no row.");
      return Response.json(
        { error: "Scan gagal disimpan ke database." },
        { status: 503 },
      );
    }

    return Response.json({
      success: true,
      message: isProductionTerminal
        ? `${employee.full_name} tercatat HADIR (Masuk)${roleSuffix} di terminal ${terminal.id}.`
        : roleLabel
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
    if (isPostgresErrorCode(error, "23514")) {
      return Response.json(
        {
          success: false,
          error:
            "Waktu pulang tidak boleh lebih awal dari waktu masuk yang tercatat.",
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
    console.error("PostgreSQL attendance request failed", error);
    return Response.json(
      { error: "Koneksi database absensi gagal." },
      { status: 503 },
    );
  }
}
