import { GENERAL_ATTENDANCE_TERMINAL_ID } from "@/data/mockOperations";
import { OPERATIONAL_ROLES } from "@/lib/authRoles";
import { isDevManualToolsEnabled } from "@/lib/devToolsAccess";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  calculateEffectiveWorkDurationMinutes,
  formatWorkClock,
  getOperationalTerminalShortCode,
  getProductionLineShortCode,
  getStaffAttendanceDivision,
  setWorkMachineInNotes,
} from "@/lib/attendance";
import { mapAttendanceRow } from "@/lib/operationsMappers";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";
import type { AttendanceRow } from "@/lib/postgres/database.types";
import { isRecord, isValidDate } from "@/lib/operationsValidation";
import {
  attendanceRoleOptions,
  attendanceStatusOptions,
  usesAttendanceRole,
  type AttendanceRole,
  type AttendanceStatus,
  type DivisionId,
  type ProductionTypeId,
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

function isAttendanceRole(value: unknown): value is AttendanceRole {
  return attendanceRoleOptions.some((option) => option.value === value);
}

function parseIsoTimestamp(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.valueOf())) return null;
  return parsed.toISOString();
}

/**
 * Handles manual attendance creation:
 * 1. Developer-only terminal manual attendance (when `terminalId` is provided):
 *    Allows Developer to manually insert check-in/check-out records for ANY
 *    employee, work date, and terminal/work-unit (Absensi Awal, Lini Produksi,
 *    Pekerjaan Lainnya, Gudang, Kebersihan).
 * 2. Standard operational manual attendance for warehouse/cleaning staff.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { error: "Data absensi bukan JSON yang valid." },
      { status: 400 },
    );
  }

  // ---------------------------------------------------------------------------
  // Mode 1: Developer-only Manual Terminal Attendance (when terminalId is sent)
  // ---------------------------------------------------------------------------
  if (
    isRecord(body) &&
    typeof body.terminalId === "string" &&
    body.terminalId.trim().length > 0
  ) {
    if (!isDevManualToolsEnabled()) {
      return Response.json(
        {
          error:
            "Input manual absensi Developer dinonaktifkan pada mode Production.",
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    const devUnavailable = getOperationsApiUnavailableResponse(request, {
      allowedRoles: ["developer"],
    });
    if (devUnavailable) return devUnavailable;

    const employeeId =
      typeof body.employeeId === "string" ? body.employeeId.trim() : "";
    const terminalId = body.terminalId.trim();
    const workDate = typeof body.workDate === "string" ? body.workDate : "";
    const checkInIso = parseIsoTimestamp(body.checkInAt);
    const hasCheckOut =
      body.checkOutAt !== undefined &&
      body.checkOutAt !== null &&
      body.checkOutAt !== "";
    const checkOutIso = hasCheckOut ? parseIsoTimestamp(body.checkOutAt) : null;
    const notes =
      body.notes === undefined || body.notes === null
        ? null
        : typeof body.notes === "string" && body.notes.length <= 1000
          ? body.notes.trim() || null
          : undefined;

    if (
      !employeeId ||
      !isValidDate(workDate) ||
      !checkInIso ||
      (hasCheckOut && !checkOutIso) ||
      notes === undefined
    ) {
      return Response.json(
        { error: "Data input manual absensi tidak valid." },
        { status: 400 },
      );
    }

    try {
      const [employeeResult, terminalResult] = await Promise.all([
        query<{ employee_id: string; full_name: string; role: string }>(
          `select employee_id, full_name, role
           from public.operations_employees
           where employee_id = $1`,
          [employeeId],
        ),
        query<{
          id: string;
          division_id: DivisionId;
          production_type_id: ProductionTypeId | null;
          location: string;
        }>(
          `select id, division_id, production_type_id, location
           from public.operations_attendance_terminals
           where id = $1`,
          [terminalId],
        ),
      ]);

      const employee = employeeResult.rows[0];
      if (!employee) {
        return Response.json(
          { error: "Pegawai tidak ditemukan." },
          { status: 404 },
        );
      }

      const terminal = terminalResult.rows[0];
      if (!terminal) {
        return Response.json(
          { error: `Terminal ${terminalId} tidak ditemukan di database.` },
          { status: 404 },
        );
      }

      const isGeneralTerminal =
        terminal.id === GENERAL_ATTENDANCE_TERMINAL_ID;
      const isWorkUnitTerminal =
        terminal.division_id === "production" ||
        (terminal.division_id === "operations" && !isGeneralTerminal);

      let attendanceRole: AttendanceRole | null = null;
      if (usesAttendanceRole(terminal.production_type_id ?? undefined)) {
        if (!isAttendanceRole(body.attendanceRole)) {
          return Response.json(
            {
              error:
                "Kategori pekerjaan (Packing / Tumpah / Pallet Hasil / Pallet Bahan Baku / Operator Mesin / Teknisi) wajib dipilih untuk lini produksi ini.",
            },
            { status: 400 },
          );
        }
        attendanceRole = body.attendanceRole;
      }

      const targetCode = isGeneralTerminal
        ? "AWAL"
        : (getProductionLineShortCode(terminal.production_type_id) ??
          getOperationalTerminalShortCode(terminal.id) ??
          terminal.id);

      const resolveRowShortCode = (row: AttendanceRow): string =>
        getProductionLineShortCode(row.production_type_id) ??
        getOperationalTerminalShortCode(row.terminal_id) ??
        row.terminal_id ??
        "PRD";

      const isMorningRow = (row: AttendanceRow) =>
        row.terminal_id === GENERAL_ATTENDANCE_TERMINAL_ID ||
        (row.division_id === "operations" && !row.terminal_id);

      const closedRows: AttendanceRow[] = [];
      let autoTransferNote: string | null = null;

      if (isWorkUnitTerminal) {
        const { rows: todayShiftRows } = await query<AttendanceRow>(
          `select *
           from public.operations_attendance_records
           where employee_id = $1
             and division_id in ('production', 'operations')
             and work_date = $2
           order by coalesce(check_in_at, scanned_at) asc`,
          [employee.employee_id, workDate],
        );

        const hasMorning = todayShiftRows.some(isMorningRow);
        if (!hasMorning) {
          return Response.json(
            {
              error: `${employee.full_name} belum melakukan Absensi Awal pada tanggal ${workDate}. Catat Absensi Awal terlebih dahulu sebelum Absen Produksi.`,
            },
            { status: 400 },
          );
        }

        const openSessions = todayShiftRows.filter((item) => !item.check_out_at);
        if (openSessions.length === 0) {
          const latestClosed = [...todayShiftRows]
            .filter((item) => Boolean(item.check_out_at))
            .sort((a, b) =>
              (b.check_out_at ?? "").localeCompare(a.check_out_at ?? ""),
            )[0];
          const closedClock = latestClosed?.check_out_at
            ? ` pukul ${formatWorkClock(latestClosed.check_out_at)}`
            : "";
          return Response.json(
            {
              error: `${employee.full_name} sudah melakukan absen pulang (Check Out) pada tanggal ${workDate}${closedClock}. Tidak dapat masuk atau berpindah lini lagi.`,
            },
            { status: 409 },
          );
        }

        for (const openSession of openSessions) {
          const isClosingMorning = isMorningRow(openSession);
          const autoCloseNote = isClosingMorning
            ? `${terminal.division_id === "production" ? "Masuk lini" : "Masuk unit"} ${targetCode}`
            : `Pindah ke ${targetCode}`;
          const prevStart = openSession.check_in_at ?? openSession.scanned_at;
          const prevDuration = calculateEffectiveWorkDurationMinutes(
            prevStart,
            checkInIso,
            { terminalId: openSession.terminal_id, workDate },
          );
          const effectivePrevCloseIso =
            prevDuration !== null ? checkInIso : prevStart;
          const effectivePrevDuration = prevDuration ?? 0;

          const { rows: autoClosed } = await query<AttendanceRow>(
            `update public.operations_attendance_records
             set check_in_at = coalesce(check_in_at, scanned_at),
                 check_out_at = $2,
                 work_duration_minutes = $3,
                 attendance_status = coalesce(attendance_status, 'present'),
                 notes = case
                   when coalesce(trim(notes), '') = '' then $4
                   else trim(notes) || ' · ' || $4
                 end
             where id = $1
               and check_out_at is null
             returning *`,
            [
              openSession.id,
              effectivePrevCloseIso,
              effectivePrevDuration,
              autoCloseNote,
            ],
          );
          if (autoClosed[0]) {
            closedRows.push(autoClosed[0]);
          }
        }

        const lastClosedWorkUnit = [...closedRows]
          .reverse()
          .find((closed) => !isMorningRow(closed));
        autoTransferNote = lastClosedWorkUnit
          ? `Pindah dari ${resolveRowShortCode(lastClosedWorkUnit)}`
          : "Dari Absensi Awal";
      }

      const workMachine =
        typeof body.workMachine === "string" && body.workMachine.trim()
          ? body.workMachine.trim().slice(0, 40)
          : null;
      const baseNoteParts = [autoTransferNote, notes].filter(
        (part): part is string => Boolean(part && part.trim()),
      );
      const combinedNotes = setWorkMachineInNotes(
        baseNoteParts.length > 0 ? baseNoteParts.join(" · ") : null,
        workMachine,
      );

      let workDurationMinutes: number | null = null;
      if (checkOutIso) {
        workDurationMinutes = calculateEffectiveWorkDurationMinutes(
          checkInIso,
          checkOutIso,
          { terminalId: terminal.id, workDate },
        );
        if (workDurationMinutes === null) {
          return Response.json(
            { error: "Jam pulang tidak boleh lebih awal dari jam masuk." },
            { status: 400 },
          );
        }
      }

      const { rows } = await query<AttendanceRow>(
        `insert into public.operations_attendance_records (
          employee_id,
          division_id,
          production_type_id,
          terminal_id,
          attendance_role,
          attendance_status,
          notes,
          work_date,
          scanned_at,
          check_in_at,
          check_out_at,
          work_duration_minutes,
          method
        ) values ($1, $2, $3, $4, $5, 'present', $6, $7, $8, $8, $9, $10, 'manual')
        returning *`,
        [
          employee.employee_id,
          terminal.division_id,
          terminal.production_type_id,
          terminal.id,
          attendanceRole,
          combinedNotes,
          workDate,
          checkInIso,
          checkOutIso,
          workDurationMinutes,
        ],
      );

      const row = rows[0];
      if (!row) {
        console.error("PostgreSQL dev manual attendance insert returned no row.");
        return Response.json(
          { error: "Absensi manual gagal disimpan." },
          { status: 503 },
        );
      }

      return Response.json({
        success: true,
        record: mapAttendanceRow(row),
        ...(closedRows.length > 0
          ? { closedRecords: closedRows.map(mapAttendanceRow) }
          : {}),
      });
    } catch (error) {
      if (isPostgresErrorCode(error, "23505")) {
        return Response.json(
          {
            error:
              "Catatan absensi untuk pegawai, divisi, dan tanggal ini sudah tercatat.",
          },
          { status: 409 },
        );
      }
      console.error("PostgreSQL dev manual attendance request failed", error);
      return Response.json(
        { error: "Koneksi database absensi gagal." },
        { status: 503 },
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Mode 2: Standard Manual Attendance (Warehouse & Cleaning divisions)
  // ---------------------------------------------------------------------------
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: OPERATIONAL_ROLES,
  });
  if (unavailable) return unavailable;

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
    return Response.json(
      { error: "Data absensi manual tidak valid." },
      { status: 400 },
    );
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
      return Response.json(
        { error: "Pegawai tidak ditemukan." },
        { status: 404 },
      );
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
      return Response.json(
        { error: "Absensi manual gagal disimpan." },
        { status: 503 },
      );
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
    return Response.json(
      { error: "Koneksi database absensi gagal." },
      { status: 503 },
    );
  }
}
