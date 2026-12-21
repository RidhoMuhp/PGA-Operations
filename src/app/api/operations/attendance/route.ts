import { OPERATIONAL_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  isOperationsAuthEnforced,
  isTrustedOperationsRequestOrigin,
} from "@/lib/operationsAuth";
import {
  evaluateCheckInPunctuality,
  evaluateCheckOutTiming,
  formatWorkClock,
  formatWorkDuration,
  getOperationalTerminalShortCode,
  getProductionLineShortCode,
  getStaffAttendanceDivision,
  setWorkMachineInNotes,
} from "@/lib/attendance";
import { GENERAL_ATTENDANCE_TERMINAL_ID } from "@/data/mockOperations";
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
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    const unavailable = getOperationsApiUnavailableResponse(request, {
      allowedRoles: OPERATIONAL_ROLES,
    });
    if (unavailable) return unavailable;
    return Response.json(
      { error: "Request scan bukan JSON yang valid." },
      { status: 400 },
    );
  }

  const candidateTerminalId =
    isRecord(body) && typeof body.terminalId === "string"
      ? body.terminalId.trim()
      : "";
  const isPublicGeneralAttendance =
    candidateTerminalId === GENERAL_ATTENDANCE_TERMINAL_ID;

  if (isPublicGeneralAttendance) {
    if (
      isOperationsAuthEnforced() &&
      !isTrustedOperationsRequestOrigin(request)
    ) {
      return Response.json(
        { error: "Permintaan absensi awal lintas origin ditolak." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }
    const unavailable = getOperationsApiUnavailableResponse(request, {
      allowPublicWrite: true,
    });
    if (unavailable) return unavailable;
  } else {
    const unavailable = getOperationsApiUnavailableResponse(request, {
      allowedRoles: OPERATIONAL_ROLES,
    });
    if (unavailable) return unavailable;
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
    const isGeneralTerminal =
      terminal.id === GENERAL_ATTENDANCE_TERMINAL_ID;
    const isOperationalWorkUnit =
      terminal.division_id === "operations" &&
      terminal.production_type_id === null &&
      !isGeneralTerminal;
    const isWorkUnitTerminal = isProductionTerminal || isOperationalWorkUnit;
    const supportsCheckInOut = isWorkUnitTerminal || isGeneralTerminal;

    if (!supportsCheckInOut && attendanceType === "check_out") {
      return Response.json(
        {
          error:
            "Absen pulang (Check Out) hanya berlaku untuk terminal Absensi Center (Apel Pagi, Produksi, atau Unit Kerja).",
        },
        { status: 400 },
      );
    }

    const requiresAttendanceRole =
      attendanceType !== "check_out" &&
      usesAttendanceRole(terminal.production_type_id);
    if (
      (requiresAttendanceRole && !isAttendanceRole(body.attendanceRole)) ||
      (!requiresAttendanceRole &&
        attendanceType !== "check_out" &&
        body.attendanceRole !== undefined) ||
      (attendanceType === "check_out" &&
        body.attendanceRole !== undefined &&
        !isAttendanceRole(body.attendanceRole))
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
    const workMachine =
      typeof body.workMachine === "string" && body.workMachine.trim()
        ? body.workMachine.trim().slice(0, 40)
        : null;
    const roleLabel = attendanceRoleOptions.find(
      (option) => option.value === attendanceRole,
    )?.label;
    const machineSuffix = workMachine ? ` (${workMachine})` : "";
    const roleSuffix = roleLabel
      ? ` sebagai ${roleLabel.toLocaleLowerCase()}${machineSuffix}`
      : machineSuffix;
    const sessionId = `${terminal.id}:${workDate}`;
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

    if (supportsCheckInOut && attendanceType === "check_out") {
      const { rows: todayShiftRows } = await query<AttendanceRow>(
        `select * from public.operations_attendance_records
         where employee_id = $1
           and division_id in ('production', 'operations')
           and work_date = $2
         order by coalesce(check_in_at, scanned_at) asc`,
        [employee.employee_id, workDate],
      );

      if (todayShiftRows.length === 0) {
        return Response.json(
          {
            success: false,
            error: `${employee.full_name} belum memiliki catatan absen masuk di Apel Pagi, lini produksi, atau unit kerja hari ini. Lakukan absen masuk terlebih dahulu.`,
          },
          { status: 404 },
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
          ? ` pukul ${formatClock(latestClosed.check_out_at)}`
          : "";
        return Response.json(
          {
            success: false,
            error: `${employee.full_name} sudah melakukan absen pulang (Check Out) hari ini${closedClock}. Scan duplikat tidak disimpan.`,
          },
          { status: 409 },
        );
      }

      const crossLineNote = `Pulang via ${targetCode}`;
      const { rows: updatedRows } = await query<AttendanceRow>(
        `update public.operations_attendance_records
         set check_in_at = coalesce(check_in_at, scanned_at),
             check_out_at = now(),
             work_duration_minutes = greatest(
               0,
               floor(
                 extract(
                   epoch from (
                     now() - greatest(
                       coalesce(check_in_at, scanned_at),
                       case
                         when terminal_id = 'TERM-GENERAL-01'
                           then (work_date::timestamp + interval '8 hours') at time zone 'Asia/Makassar'
                         else coalesce(check_in_at, scanned_at)
                       end
                     )
                   )
                 ) / 60
               )::integer
             ),
             attendance_status = coalesce(attendance_status, 'present'),
             notes = case
               when terminal_id is distinct from $3 then
                 case
                   when coalesce(trim(notes), '') = '' then $4
                   else trim(notes) || ' · ' || $4
                 end
               else notes
             end
         where employee_id = $1
           and division_id in ('production', 'operations')
           and work_date = $2
           and check_out_at is null
         returning *`,
        [employee.employee_id, workDate, terminal.id, crossLineNote],
      );

      if (updatedRows.length === 0) {
        return Response.json(
          {
            success: false,
            error: `${employee.full_name} sudah melakukan absen pulang (Check Out) pada semua sesi hari ini.`,
          },
          { status: 409 },
        );
      }

      const sortedUpdated = [...updatedRows].sort((a, b) =>
        (a.check_in_at ?? a.scanned_at).localeCompare(
          b.check_in_at ?? b.scanned_at,
        ),
      );
      const primary =
        sortedUpdated.find((row) => row.terminal_id === terminal.id) ??
        sortedUpdated[sortedUpdated.length - 1];

      const closedLineCodes = Array.from(
        new Set(sortedUpdated.map(resolveRowShortCode)),
      );
      const isSameLineOnly =
        closedLineCodes.length === 1 && closedLineCodes[0] === targetCode;

      const durationText = formatWorkDuration(primary.work_duration_minutes);
      const checkOutTiming = primary.check_out_at
        ? evaluateCheckOutTiming(primary.check_out_at)
        : null;
      const timingSuffix =
        checkOutTiming && checkOutTiming.status !== "on_time"
          ? ` · ${checkOutTiming.label}`
          : "";

      const summaryMessage = isSameLineOnly
        ? `${employee.full_name} tercatat PULANG di ${targetCode} (${terminal.id}) · Durasi kerja: ${durationText}${timingSuffix}.`
        : `${employee.full_name} tercatat PULANG via ${targetCode} — semua sesi aktif (${closedLineCodes.join(", ")}) otomatis dicatat keluar · Durasi: ${durationText}${timingSuffix}.`;

      const mappedClosedRecords = sortedUpdated.map(mapAttendanceRow);
      return Response.json({
        success: true,
        message: summaryMessage,
        record: mapAttendanceRow(primary),
        closedRecords: mappedClosedRecords,
      });
    }

    if (isGeneralTerminal) {
      duplicateMessage = `${employee.full_name} sudah melakukan Absensi Awal hari ini. Scan duplikat tidak disimpan.`;

      const { rows: existingGeneralRows } = await query<AttendanceRow>(
        `select * from public.operations_attendance_records
         where employee_id = $1
           and terminal_id = $2
           and work_date = $3
         order by coalesce(check_in_at, scanned_at) asc
         limit 1`,
        [employee.employee_id, GENERAL_ATTENDANCE_TERMINAL_ID, workDate],
      );
      const existingGeneral = existingGeneralRows[0];
      if (existingGeneral) {
        const firstClock = formatWorkClock(
          existingGeneral.check_in_at ?? existingGeneral.scanned_at,
        );
        return Response.json(
          {
            success: false,
            message: `${employee.full_name} sudah melakukan Absensi Awal hari ini pukul ${firstClock}. Scan duplikat tidak disimpan.`,
          },
          { status: 409 },
        );
      }

      const { rows } = await query<AttendanceRow>(
        `insert into public.operations_attendance_records (
          employee_id, division_id, production_type_id, terminal_id, attendance_role,
          attendance_status, notes, session_id, work_date, check_in_at, method
        ) values ($1, 'operations', null, $2, null, 'present', null, $3, $4, now(), 'barcode')
        returning *`,
        [employee.employee_id, terminal.id, sessionId, workDate],
      );
      const row = rows[0];
      if (!row) {
        console.error("PostgreSQL general attendance insert returned no row.");
        return Response.json(
          { error: "Absensi awal gagal disimpan ke database." },
          { status: 503 },
        );
      }

      const checkInAt = row.check_in_at ?? row.scanned_at;
      const inClock = formatWorkClock(checkInAt);
      const punctuality = evaluateCheckInPunctuality(checkInAt);
      const punctualityText =
        punctuality?.status === "late"
          ? ` · ${punctuality.label} (batas toleransi 08:15)`
          : punctuality
            ? " · Tepat Waktu"
            : "";

      return Response.json({
        success: true,
        message: `${employee.full_name} tercatat HADIR (Absensi Awal) pukul ${inClock}${punctualityText}. Siap dibagi ke unit kerja.`,
        record: mapAttendanceRow(row),
      });
    }

    duplicateMessage = isWorkUnitTerminal
      ? `${employee.full_name} sudah melakukan absen masuk (Check In) di terminal ${targetCode} hari ini${roleSuffix}. Scan duplikat tidak disimpan.`
      : `${employee.full_name} sudah memindai barcode di terminal ini hari ini${roleSuffix}. Scan duplikat tidak disimpan.`;

    if (isWorkUnitTerminal) {
      const { rows: todayShiftRows } = await query<AttendanceRow>(
        `select * from public.operations_attendance_records
         where employee_id = $1
           and division_id in ('production', 'operations')
           and work_date = $2
         order by coalesce(check_in_at, scanned_at) asc`,
        [employee.employee_id, workDate],
      );

      const isMorningRow = (row: AttendanceRow) =>
        row.terminal_id === GENERAL_ATTENDANCE_TERMINAL_ID ||
        (row.division_id === "operations" && !row.terminal_id);

      const hasGeneralMorning = todayShiftRows.some(isMorningRow);
      if (!hasGeneralMorning) {
        return Response.json(
          {
            success: false,
            error: `${employee.full_name} belum melakukan Absensi Awal hari ini. Wajib Absensi Awal terlebih dahulu sebelum Absen Produksi.`,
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
            success: false,
            error: `${employee.full_name} sudah melakukan absen pulang (Check Out) hari ini${closedClock}. Tidak dapat melakukan absen masuk atau berpindah lini lagi pada tanggal yang sama.`,
          },
          { status: 409 },
        );
      }

      const sameTerminalOpen = openSessions.find(
        (item) =>
          item.terminal_id === terminal.id &&
          (item.production_type_id ?? null) === (terminal.production_type_id ?? null) &&
          (item.attendance_role ?? null) === attendanceRole,
      );
      if (sameTerminalOpen) {
        return Response.json(
          {
            success: false,
            message: duplicateMessage,
          },
          { status: 409 },
        );
      }

      const otherOpenSessions = openSessions;
      const closedRows: AttendanceRow[] = [];
      for (const openSession of otherOpenSessions) {
        const isClosingMorning =
          openSession.terminal_id === GENERAL_ATTENDANCE_TERMINAL_ID ||
          (openSession.division_id === "operations" && !openSession.terminal_id);
        const autoCloseNote = isClosingMorning
          ? `${isProductionTerminal ? "Masuk lini" : "Masuk unit"} ${targetCode}`
          : `Pindah ke ${targetCode}`;
        const { rows: autoClosed } = await query<AttendanceRow>(
          `update public.operations_attendance_records
           set check_in_at = coalesce(check_in_at, scanned_at),
               check_out_at = now(),
               work_duration_minutes = greatest(
                 0,
                 floor(
                   extract(
                     epoch from (
                       now() - greatest(
                         coalesce(check_in_at, scanned_at),
                         case
                           when terminal_id = 'TERM-GENERAL-01'
                             then (work_date::timestamp + interval '8 hours') at time zone 'Asia/Makassar'
                           else coalesce(check_in_at, scanned_at)
                         end
                       )
                     )
                   ) / 60
                 )::integer
               ),
               attendance_status = coalesce(attendance_status, 'present'),
               notes = case
                 when coalesce(trim(notes), '') = '' then $2
                 else trim(notes) || ' · ' || $2
               end
           where id = $1
             and check_out_at is null
           returning *`,
          [openSession.id, autoCloseNote],
        );
        if (autoClosed[0]) {
          closedRows.push(autoClosed[0]);
        }
      }

      const lastClosedWorkUnit = [...closedRows]
        .reverse()
        .find((closed) => !isMorningRow(closed));
      const closedGeneralMorning = closedRows.find(isMorningRow);
      const earliestGeneralMorning =
        closedGeneralMorning ?? todayShiftRows.find(isMorningRow);

      const previousCode = lastClosedWorkUnit
        ? resolveRowShortCode(lastClosedWorkUnit)
        : null;
      const transferInNote = setWorkMachineInNotes(
        previousCode
          ? `Pindah dari ${previousCode}`
          : earliestGeneralMorning
            ? "Dari Absensi Awal"
            : null,
        workMachine,
      );

      const { rows } = await query<AttendanceRow>(
        `insert into public.operations_attendance_records (
          employee_id, division_id, production_type_id, terminal_id, attendance_role,
          attendance_status, notes, session_id, work_date, check_in_at, method
        ) values ($1, $2, $3, $4, $5, 'present', $6, $7, $8, now(), 'barcode')
        returning *`,
        [
          employee.employee_id,
          terminal.division_id,
          terminal.production_type_id,
          terminal.id,
          attendanceRole,
          transferInNote,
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

      const mappedRecord = mapAttendanceRow(row);
      const mappedClosedRecords = closedRows.map(mapAttendanceRow);

      let successMessage: string;
      if (lastClosedWorkUnit && previousCode) {
        const outClock = lastClosedWorkUnit.check_out_at
          ? formatWorkClock(lastClosedWorkUnit.check_out_at)
          : formatWorkClock(row.check_in_at ?? row.scanned_at);
        const prevDuration = formatWorkDuration(
          lastClosedWorkUnit.work_duration_minutes,
        );
        successMessage = `${employee.full_name} tercatat PINDAH dari ${previousCode} (keluar ${outClock} · ${prevDuration}) → MASUK ${targetCode}${roleSuffix}.`;
      } else if (earliestGeneralMorning) {
        const awalCheckIn =
          earliestGeneralMorning.check_in_at ?? earliestGeneralMorning.scanned_at;
        const awalClock = formatWorkClock(awalCheckIn);
        const awalPunctuality = evaluateCheckInPunctuality(awalCheckIn);
        const awalPunctualityText =
          awalPunctuality?.status === "late"
            ? ` · ${awalPunctuality.label}`
            : awalPunctuality
              ? " · Tepat Waktu"
              : "";
        successMessage = `${employee.full_name} tercatat MASUK ${targetCode}${roleSuffix} (dari Absensi Awal ${awalClock}${awalPunctualityText}).`;
      } else if (todayShiftRows.length === 0) {
        const punctuality = evaluateCheckInPunctuality(
          row.check_in_at ?? row.scanned_at,
        );
        const punctualityText =
          punctuality?.status === "late"
            ? ` · ${punctuality.label} (batas toleransi 08:15)`
            : punctuality
              ? " · Tepat Waktu"
              : "";
        successMessage = `${employee.full_name} tercatat HADIR (Masuk)${roleSuffix} di ${targetCode} (${terminal.id})${punctualityText}.`;
      } else {
        successMessage = `${employee.full_name} tercatat HADIR (Masuk)${roleSuffix} di ${targetCode} (${terminal.id}).`;
      }

      return Response.json({
        success: true,
        message: successMessage,
        record: mappedRecord,
        ...(mappedClosedRecords.length > 0
          ? { closedRecords: mappedClosedRecords }
          : {}),
      });
    }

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
