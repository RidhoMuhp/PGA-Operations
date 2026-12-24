import { GENERAL_ATTENDANCE_TERMINAL_ID } from "@/data/mockOperations";
import { OPERATIONAL_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  calculateEffectiveWorkDurationMinutes,
  getOperationalTerminalShortCode,
  getProductionLineShortCode,
  getStaffAttendanceDivision,
  setWorkMachineInNotes,
} from "@/lib/attendance";
import { mapAttendanceRow } from "@/lib/operationsMappers";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";
import type { AttendanceRow, TerminalRow } from "@/lib/postgres/database.types";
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
    const updatesStaffStatus = body.attendanceStatus !== undefined;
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
      updatesStaffStatus &&
      current.division_id !== "warehouse" &&
      current.division_id !== "cleaning"
    ) {
      return Response.json(
        {
          error:
            "Status kehadiran hanya dapat diubah untuk absensi Gudang/Kebersihan.",
        },
        { status: 400 },
      );
    }
    const hasCheckOutField = "checkOutAt" in body;
    const isTimedShiftRecord =
      current.division_id === "production" ||
      current.division_id === "operations";
    const isMorningTerminal =
      current.terminal_id === GENERAL_ATTENDANCE_TERMINAL_ID;

    if (hasCheckOutField && !isTimedShiftRecord) {
      return Response.json(
        {
          error:
            "Waktu pulang hanya berlaku untuk absensi Produksi atau Absensi Awal.",
        },
        { status: 400 },
      );
    }

    // Resolve optional terminal/position change on non-AWAL timed records
    let nextDivisionId = current.division_id;
    let nextProductionTypeId = current.production_type_id;
    let nextTerminalId = current.terminal_id;
    const requestedTerminalId =
      typeof body.terminalId === "string" ? body.terminalId.trim() : "";

    if (requestedTerminalId && requestedTerminalId !== current.terminal_id) {
      if (!isTimedShiftRecord || isMorningTerminal) {
        return Response.json(
          {
            error:
              "Perubahan posisi kerja hanya berlaku untuk catatan Absen Produksi & Unit Kerja.",
          },
          { status: 400 },
        );
      }
      if (requestedTerminalId === GENERAL_ATTENDANCE_TERMINAL_ID) {
        return Response.json(
          {
            error:
              "Catatan Absen Produksi tidak dapat dipindahkan menjadi Absensi Awal.",
          },
          { status: 400 },
        );
      }

      const { rows: targetTerminalRows } = await query<TerminalRow>(
        `select * from public.operations_attendance_terminals
         where id = $1 and is_active = true`,
        [requestedTerminalId],
      );
      const targetTerminal = targetTerminalRows[0];
      if (
        !targetTerminal ||
        (targetTerminal.division_id !== "production" &&
          targetTerminal.division_id !== "operations")
      ) {
        return Response.json(
          { error: "Posisi / terminal kerja tujuan tidak ditemukan atau tidak aktif." },
          { status: 400 },
        );
      }
      nextDivisionId = targetTerminal.division_id;
      nextProductionTypeId = targetTerminal.production_type_id;
      nextTerminalId = targetTerminal.id;
    }

    const nextUsesRole = usesAttendanceRole(nextProductionTypeId);
    let nextAttendanceRole: AttendanceRole | null = nextUsesRole
      ? current.attendance_role
      : null;

    if (attendanceRole !== undefined) {
      if (!isAttendanceRole(attendanceRole)) {
        return Response.json(
          { error: "Kategori pekerjaan tidak valid." },
          { status: 400 },
        );
      }
      if (!nextUsesRole) {
        return Response.json(
          { error: "Kategori pekerjaan hanya berlaku untuk Lini Produksi." },
          { status: 400 },
        );
      }
      nextAttendanceRole = attendanceRole;
    }

    if (nextUsesRole && !nextAttendanceRole) {
      return Response.json(
        {
          error:
            "Kategori pekerjaan (Packing / Tumpah / Pallet Hasil / Pallet Bahan Baku / Operator Mesin / Teknisi) wajib dipilih untuk Lini Produksi ini.",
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

    // Optional atomic transfer: close current record at transferAt and create destination session
    const transferTo = isRecord(body.transferTo) ? body.transferTo : null;
    let transferTerminal: TerminalRow | null = null;
    let transferRole: AttendanceRole | null = null;
    let transferAtIso: string | null = null;
    let transferDestCheckOutIso: string | null = null;
    let transferDestDuration: number | null = null;
    let transferDestMachine: string | null = null;

    if (transferTo) {
      if (!isTimedShiftRecord || isMorningTerminal) {
        return Response.json(
          {
            error:
              "Perpindahan posisi hanya dapat dicatat dari catatan Absen Produksi & Unit Kerja.",
          },
          { status: 400 },
        );
      }

      const destTerminalId =
        typeof transferTo.terminalId === "string"
          ? transferTo.terminalId.trim()
          : "";
      if (!destTerminalId || destTerminalId === GENERAL_ATTENDANCE_TERMINAL_ID) {
        return Response.json(
          { error: "Posisi tujuan perpindahan wajib dipilih." },
          { status: 400 },
        );
      }

      const { rows: destRows } = await query<TerminalRow>(
        `select * from public.operations_attendance_terminals
         where id = $1 and is_active = true`,
        [destTerminalId],
      );
      transferTerminal = destRows[0] ?? null;
      if (
        !transferTerminal ||
        (transferTerminal.division_id !== "production" &&
          transferTerminal.division_id !== "operations")
      ) {
        return Response.json(
          { error: "Posisi tujuan perpindahan tidak ditemukan atau tidak aktif." },
          { status: 400 },
        );
      }

      if (usesAttendanceRole(transferTerminal.production_type_id)) {
        if (!isAttendanceRole(transferTo.attendanceRole)) {
          return Response.json(
            {
              error:
                "Pekerjaan produksi pada posisi tujuan wajib dipilih (Packing / Tumpah / Pallet Hasil / Pallet Bahan Baku / Operator Mesin / Teknisi).",
            },
            { status: 400 },
          );
        }
        transferRole = transferTo.attendanceRole;
      }

      if (
        typeof transferTo.transferAt !== "string" ||
        !Number.isFinite(Date.parse(transferTo.transferAt))
      ) {
        return Response.json(
          { error: "Waktu perpindahan tidak valid." },
          { status: 400 },
        );
      }
      transferAtIso = new Date(transferTo.transferAt).toISOString();

      const originDuration = calculateEffectiveWorkDurationMinutes(
        nextCheckInAt ?? nextScannedAtIso,
        transferAtIso,
        { terminalId: nextTerminalId, workDate: body.workDate },
      );
      if (originDuration === null) {
        return Response.json(
          { error: "Waktu pindah tidak boleh lebih awal dari waktu masuk posisi asal." },
          { status: 400 },
        );
      }

      nextCheckOutAt = transferAtIso;
      nextWorkDurationMinutes = originDuration;

      if (
        transferTo.checkOutAt !== undefined &&
        transferTo.checkOutAt !== null &&
        transferTo.checkOutAt !== ""
      ) {
        if (
          typeof transferTo.checkOutAt !== "string" ||
          !Number.isFinite(Date.parse(transferTo.checkOutAt))
        ) {
          return Response.json(
            { error: "Format waktu pulang posisi tujuan tidak valid." },
            { status: 400 },
          );
        }
        transferDestCheckOutIso = new Date(transferTo.checkOutAt).toISOString();
        transferDestDuration = calculateEffectiveWorkDurationMinutes(
          transferAtIso,
          transferDestCheckOutIso,
          { terminalId: transferTerminal.id, workDate: body.workDate },
        );
        if (transferDestDuration === null) {
          return Response.json(
            {
              error:
                "Waktu pulang posisi tujuan tidak boleh lebih awal dari waktu pindah.",
            },
            { status: 400 },
          );
        }
      }

      transferDestMachine =
        typeof transferTo.workMachine === "string" &&
        transferTo.workMachine.trim()
          ? transferTo.workMachine.trim().slice(0, 40)
          : null;
    } else if (isTimedShiftRecord) {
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
          { terminalId: nextTerminalId, workDate: body.workDate },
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
      current.method === "barcode" && nextTerminalId
        ? `${nextTerminalId}:${body.workDate}`
        : current.session_id;

    let originNotes =
      body.notes !== undefined ? body.notes.trim() || null : current.notes;

    const originShortCode =
      getProductionLineShortCode(nextProductionTypeId) ??
      getOperationalTerminalShortCode(nextTerminalId) ??
      nextTerminalId ??
      "PRD";

    if (transferTerminal && transferAtIso) {
      const destShortCode =
        getProductionLineShortCode(transferTerminal.production_type_id) ??
        getOperationalTerminalShortCode(transferTerminal.id) ??
        transferTerminal.id;
      const transferOutTag = `Pindah ke ${destShortCode}`;
      if (!originNotes) {
        originNotes = transferOutTag;
      } else if (!originNotes.toLowerCase().includes(transferOutTag.toLowerCase())) {
        originNotes = `${originNotes} · ${transferOutTag}`;
      }
    }

    const { rows: updatedRows } =
      isTimedShiftRecord
        ? await query<AttendanceRow>(
            `update public.operations_attendance_records
             set employee_id = $1,
                 division_id = $2,
                 production_type_id = $3,
                 terminal_id = $4,
                 work_date = $5,
                 scanned_at = $6,
                 session_id = $7,
                 attendance_role = $8,
                 check_in_at = $9,
                 check_out_at = $10,
                 work_duration_minutes = $11,
                 notes = $12
             where id = $13 and reviewed_at is null
             returning *`,
            [
              employee.employee_id,
              nextDivisionId,
              nextProductionTypeId,
              nextTerminalId,
              body.workDate,
              nextScannedAtIso,
              sessionId,
              nextAttendanceRole,
              nextCheckInAt,
              nextCheckOutAt,
              nextWorkDurationMinutes,
              originNotes,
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
              nextAttendanceRole,
              body.attendanceStatus !== undefined
                ? body.attendanceStatus
                : current.attendance_status,
              originNotes,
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

    let createdRecord = null;
    if (transferTerminal && transferAtIso) {
      const destNotes = setWorkMachineInNotes(
        `Pindah dari ${originShortCode}`,
        transferDestMachine,
      );
      const { rows: insertedTransferRows } = await query<AttendanceRow>(
        `insert into public.operations_attendance_records (
          employee_id,
          division_id,
          production_type_id,
          terminal_id,
          attendance_role,
          attendance_status,
          notes,
          session_id,
          work_date,
          scanned_at,
          check_in_at,
          check_out_at,
          work_duration_minutes,
          method
        ) values ($1, $2, $3, $4, $5, 'present', $6, $7, $8, $9, $9, $10, $11, 'manual')
        returning *`,
        [
          employee.employee_id,
          transferTerminal.division_id,
          transferTerminal.production_type_id,
          transferTerminal.id,
          transferRole,
          destNotes,
          `${transferTerminal.id}:${body.workDate}`,
          body.workDate,
          transferAtIso,
          transferDestCheckOutIso,
          transferDestDuration,
        ],
      );
      if (insertedTransferRows[0]) {
        createdRecord = mapAttendanceRow(insertedTransferRows[0]);
      }
    }

    return Response.json({
      record: mapAttendanceRow(updated),
      ...(createdRecord ? { createdRecord } : {}),
    });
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

function stripAutoCloseTransitionNote(
  notes: string | null | undefined,
): string | null {
  if (!notes) return null;
  const parts = notes
    .split("·")
    .map((part) => part.trim())
    .filter(
      (part) =>
        part.length > 0 &&
        !/^(?:Masuk lini|Masuk unit|Pindah ke)\s+/i.test(part),
    );
  return parts.length > 0 ? parts.join(" · ") : null;
}

function hasAutoCloseTransitionNote(notes: string | null | undefined): boolean {
  if (!notes) return false;
  return (
    /(?:^|·\s*)(?:Masuk lini|Masuk unit|Pindah ke)\s+/i.test(notes) &&
    !/Pulang via/i.test(notes)
  );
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
    const { rows } = await query<AttendanceRow>(
      "select * from public.operations_attendance_records where id = $1",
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

    // Lindungi integritas periode payroll yang sudah disetujui/dibayarkan,
    // sekaligus bersihkan referensi draft/calculated yang belum terkunci agar hapus absensi tidak terblokir FK.
    try {
      const { rows: lockedPayrollRows } = await query<{ period_code: string }>(
        `select distinct p.period_code
         from public.payroll_periods p
         where (p.is_locked = true or p.status in ('approved', 'paid'))
           and (
             exists (
               select 1
               from public.payroll_daily_entries d
               where d.period_id = p.id
                 and d.attendance_record_id = $1
             )
             or exists (
               select 1
               from public.payroll_piecework_participants pp
               join public.payroll_piecework_batches b on b.id = pp.batch_id
               where b.period_id = p.id
                 and pp.attendance_record_id = $1
             )
           )
         limit 1`,
        [id],
      );
      if (lockedPayrollRows[0]) {
        return Response.json(
          {
            error: `Catatan absensi sudah terkunci pada periode penggajian ${lockedPayrollRows[0].period_code} (disetujui/dibayarkan) sehingga tidak dapat dihapus.`,
          },
          { status: 409 },
        );
      }

      // Hapus / lepaskan referensi pada periode payroll yang belum terkunci (draft/calculated/reviewed)
      await query(
        `delete from public.payroll_daily_entries
         where attendance_record_id = $1`,
        [id],
      );
      await query(
        `update public.payroll_piecework_participants
         set attendance_record_id = null
         where attendance_record_id = $1`,
        [id],
      );
    } catch (payrollRefError) {
      // Abaikan jika tabel modul Penggajian belum terpasang (42P01)
      if (!isPostgresErrorCode(payrollRefError, "42P01")) {
        throw payrollRefError;
      }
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

    // Jika catatan posisi produksi / unit kerja dihapus, buka kembali sesi sebelumnya
    // (Absensi Awal / lini sebelumnya) yang otomatis ditutup saat masuk posisi tersebut,
    // agar pegawai TIDAK dianggap sudah Absen Pulang dan bisa langsung diabsen ke posisi baru.
    let reopenedRecord = null;
    const isDeletedMorningSession =
      current.terminal_id === GENERAL_ATTENDANCE_TERMINAL_ID ||
      (current.division_id === "operations" && !current.terminal_id);
    const isDeletedWorkUnitSession =
      (current.division_id === "production" ||
        current.division_id === "operations") &&
      !isDeletedMorningSession;

    if (isDeletedWorkUnitSession) {
      const { rows: remainingRows } = await query<AttendanceRow>(
        `select * from public.operations_attendance_records
         where employee_id = $1
           and division_id in ('production', 'operations')
           and work_date = $2
         order by coalesce(check_out_at, check_in_at, scanned_at) desc`,
        [current.employee_id, current.work_date],
      );

      const hasOpenSession = remainingRows.some((row) => !row.check_out_at);
      if (!hasOpenSession && remainingRows.length > 0) {
        const latestClosed = remainingRows[0];
        const shouldReopen =
          !latestClosed.reviewed_at &&
          (current.check_out_at === null ||
            hasAutoCloseTransitionNote(latestClosed.notes));

        if (shouldReopen) {
          const cleanedNotes = stripAutoCloseTransitionNote(latestClosed.notes);
          const { rows: reopenedRows } = await query<AttendanceRow>(
            `update public.operations_attendance_records
             set check_out_at = null,
                 work_duration_minutes = null,
                 notes = $2
             where id = $1
               and reviewed_at is null
             returning *`,
            [latestClosed.id, cleanedNotes],
          );
          if (reopenedRows[0]) {
            reopenedRecord = mapAttendanceRow(reopenedRows[0]);
          }
        }
      }
    }

    return Response.json({
      success: true,
      ...(reopenedRecord ? { reopenedRecord } : {}),
    });
  } catch (error) {
    if (isPostgresErrorCode(error, "23503")) {
      return Response.json(
        {
          error:
            "Catatan absensi masih terhubung dengan transaksi lain sehingga tidak dapat dihapus.",
        },
        { status: 409 },
      );
    }
    console.error("PostgreSQL attendance delete failed", error);
    return Response.json(
      { error: "Catatan absensi gagal dihapus." },
      { status: 503 },
    );
  }
}
