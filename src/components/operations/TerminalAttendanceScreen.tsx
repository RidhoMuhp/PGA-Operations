"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Clock3, Pencil, Trash2, UserPlus, Users } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import AttendanceBarcodeScanner from "@/components/operations/AttendanceBarcodeScanner";
import AttendanceRecordDialog from "@/components/operations/AttendanceRecordDialog";
import DevManualAttendanceModal from "@/components/operations/DevManualAttendanceModal";
import ExportActionBar from "@/components/operations/ExportActionBar";
import { useOperations } from "@/components/operations/OperationsProvider";
import { canRoleAccessPath, OPERATIONAL_ROLES } from "@/lib/authRoles";
import {
  buildEmployeeAttendanceChecklist,
  evaluateCheckInPunctuality,
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendancePresenceLabel,
  getOperationalTerminalShortCode,
  getProductionAttendanceCompletionStatus,
  getProductionLineShortCode,
} from "@/lib/attendance";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  controlBaseClass,
  Pagination,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import {
  divisionName,
  GENERAL_ATTENDANCE_TERMINAL_ID,
  getLocalDateString,
  isGeneralAttendanceTerminal,
  isOperationalWorkUnitTerminal,
  productionTypes,
} from "@/data/mockOperations";
import {
  attendanceRoleOptions,
  usesAttendanceRole,
  type AttendanceRecord,
  type AttendanceRole,
  type AttendanceTerminal,
} from "@/types/operations";

function formatTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

function formatDateTime(value: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(value);
}

function getAttendanceRoleLabel(role?: AttendanceRole) {
  return (
    attendanceRoleOptions.find((option) => option.value === role)?.label ?? "—"
  );
}

const PAGE_SIZE = 15;

export default function TerminalAttendanceScreen({
  terminal,
}: {
  terminal: AttendanceTerminal;
}) {
  const { data, ready, updateAttendanceRecord, deleteAttendanceRecord } =
    useOperations();
  const { authEnforced, authenticated, role, devManualToolsEnabled } =
    useAuthSession();
  const activeRole = authenticated ? role : null;
  const isDeveloper = authenticated && role === "developer";
  const showDevManual = isDeveloper && devManualToolsEnabled;
  const [devManualOpen, setDevManualOpen] = useState(false);
  const canManageRecords =
    !authEnforced ||
    (authenticated && Boolean(role && OPERATIONAL_ROLES.includes(role)));
  const canAccessAttendanceCenter = canRoleAccessPath(activeRole, "/attendance");
  const [now, setNow] = useState<Date | null>(null);
  const [summaryDate, setSummaryDate] = useState(() => getLocalDateString());
  const [summaryTab, setSummaryTab] = useState<"recorded" | "unrecorded">(
    "recorded",
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(
    null,
  );
  const [deletingRecordId, setDeletingRecordId] = useState("");
  const [actionFeedback, setActionFeedback] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  const isProductionTerminal = terminal.divisionId === "production";
  const isGeneralTerminal = isGeneralAttendanceTerminal(terminal);
  const isOperationalWorkUnit = isOperationalWorkUnitTerminal(terminal);
  const isWorkUnitTerminal = isProductionTerminal || isOperationalWorkUnit;
  const supportsCheckInOut = isWorkUnitTerminal || isGeneralTerminal;
  const categorizedAttendance = usesAttendanceRole(terminal.productionTypeId);

  const productionType = productionTypes.find(
    (type) => type.id === terminal.productionTypeId,
  );
  const terminalTitle = isGeneralTerminal
    ? "Absensi Awal — Seluruh Pegawai"
    : isOperationalWorkUnit
      ? `Absensi ${terminal.location}`
      : (productionType?.name ?? `Absensi ${divisionName[terminal.divisionId]}`);
  const today = now ? getLocalDateString(now) : summaryDate;

  const todayRecords = useMemo(
    () =>
      data.attendance
        .filter(
          (record) =>
            record.terminalId === terminal.id && record.workDate === today,
        )
        .sort((a, b) =>
          (b.checkOutAt ?? b.checkInAt ?? b.scannedAt).localeCompare(
            a.checkOutAt ?? a.checkInAt ?? a.scannedAt,
          ),
        ),
    [data.attendance, terminal.id, today],
  );
  const todayScans = todayRecords.filter((record) => record.method === "barcode");
  const latestSuccessfulScan = todayScans[0];
  const todayCheckedOutCount = todayScans.filter((record) =>
    Boolean(record.checkOutAt),
  ).length;

  const dateRecords = useMemo(
    () =>
      data.attendance
        .filter(
          (record) =>
            record.terminalId === terminal.id && record.workDate === summaryDate,
        )
        .sort((a, b) =>
          getAttendanceCheckInAt(b).localeCompare(getAttendanceCheckInAt(a)),
        ),
    [data.attendance, summaryDate, terminal.id],
  );

  const summaryRecords = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return dateRecords.filter((record) => {
      const employee = data.employees.find(
        (item) => item.id === record.employeeId,
      );
      return (
        !query ||
        employee?.name.toLocaleLowerCase().includes(query) ||
        employee?.id.toLocaleLowerCase().includes(query)
      );
    });
  }, [data.employees, dateRecords, search]);

  const scannedEmployeeCount = new Set(
    todayScans.map((record) => record.employeeId),
  ).size;

  const todayChecklist = useMemo(
    () =>
      isGeneralTerminal
        ? buildEmployeeAttendanceChecklist(data.employees, data.attendance, today)
        : [],
    [data.attendance, data.employees, isGeneralTerminal, today],
  );
  const activeEmployeeCount = todayChecklist.length;
  const todayUnrecordedCount = todayChecklist.filter(
    (item) => !item.hasMorningCheckIn,
  ).length;

  const summaryUnrecordedEmployees = useMemo(() => {
    if (!isGeneralTerminal) return [];
    const query = search.trim().toLocaleLowerCase();
    return buildEmployeeAttendanceChecklist(
      data.employees,
      data.attendance,
      summaryDate,
    )
      .filter((item) => !item.hasMorningCheckIn)
      .filter(({ employee }) => {
        if (!query) return true;
        return [employee.name, employee.id, employee.barcode, employee.role]
          .join(" ")
          .toLocaleLowerCase()
          .includes(query);
      });
  }, [data.attendance, data.employees, isGeneralTerminal, search, summaryDate]);

  // For Absensi Awal (TERM-GENERAL-01), map each employee's assigned work units (production + operational work units)
  const assignedLinesByEmployee = useMemo(() => {
    const map = new Map<string, string[]>();
    if (!isGeneralTerminal) return map;
    for (const record of data.attendance) {
      if (record.workDate !== summaryDate) continue;
      const isAssignedWorkUnit =
        record.divisionId === "production" ||
        (record.divisionId === "operations" &&
          record.terminalId !== GENERAL_ATTENDANCE_TERMINAL_ID);
      if (!isAssignedWorkUnit) continue;

      const code =
        getProductionLineShortCode(record.productionTypeId) ??
        getOperationalTerminalShortCode(record.terminalId) ??
        record.productionTypeId ??
        record.terminalId;
      if (!code) continue;
      const list = map.get(record.employeeId) ?? [];
      if (!list.includes(code)) list.push(code);
      map.set(record.employeeId, list);
    }
    return map;
  }, [data.attendance, isGeneralTerminal, summaryDate]);

  const todayAssignedEmployeeCount = useMemo(() => {
    if (!isGeneralTerminal) return 0;
    const assignedToday = new Set(
      data.attendance
        .filter(
          (record) =>
            record.workDate === today &&
            (record.divisionId === "production" ||
              (record.divisionId === "operations" &&
                record.terminalId !== GENERAL_ATTENDANCE_TERMINAL_ID)),
        )
        .map((record) => record.employeeId),
    );
    return new Set(
      todayRecords
        .filter((record) => record.method === "barcode")
        .map((record) => record.employeeId)
        .filter((employeeId) => assignedToday.has(employeeId)),
    ).size;
  }, [data.attendance, isGeneralTerminal, today, todayRecords]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    const immediate = window.setTimeout(() => setNow(new Date()), 0);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, []);

  const removeAttendanceRecord = async (record: AttendanceRecord) => {
    if (
      record.reviewedAt ||
      deletingRecordId ||
      !window.confirm(
        "Hapus catatan absensi ini? Data yang dihapus tidak dapat dikembalikan.",
      )
    ) {
      return;
    }

    setDeletingRecordId(record.id);
    try {
      await deleteAttendanceRecord(record.id);
      setActionFeedback({
        success: true,
        message: "Catatan absensi berhasil dihapus.",
      });
    } catch (error) {
      setActionFeedback({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Catatan absensi gagal dihapus.",
      });
    } finally {
      setDeletingRecordId("");
    }
  };

  const latestEmployee = latestSuccessfulScan
    ? data.employees.find(
        (employee) => employee.id === latestSuccessfulScan.employeeId,
      )
    : undefined;
  const latestDuration = latestSuccessfulScan
    ? getAttendanceDurationMinutes(latestSuccessfulScan)
    : null;
  const testEmployee = data.employees.find((employee) => employee.isTestRecord);

  const showUnrecordedTab = isGeneralTerminal && summaryTab === "unrecorded";
  const activeTotalItems = showUnrecordedTab
    ? summaryUnrecordedEmployees.length
    : summaryRecords.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRecords = summaryRecords.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const paginatedUnrecorded = summaryUnrecordedEmployees.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const tableColSpan = isWorkUnitTerminal
    ? categorizedAttendance
      ? 8
      : 7
    : isGeneralTerminal
      ? 7
      : categorizedAttendance
        ? 7
        : 6;

  const terminalShortCode =
    getProductionLineShortCode(terminal.productionTypeId) ??
    getOperationalTerminalShortCode(terminal.id);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href={canAccessAttendanceCenter ? "/attendance" : "/home"}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          {canAccessAttendanceCenter
            ? "Kembali ke Absensi Center"
            : "Kembali ke Home"}
        </Link>
      </div>

      <header className="rounded-xl bg-navy-900 p-5 text-white shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-brand-300">
            Terminal Absensi · {terminal.id}
          </p>
          {isGeneralTerminal ? (
            <span className="rounded-md border border-emerald-400/40 bg-emerald-500/20 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-emerald-200">
              Kode: AWAL · Apel Pagi
            </span>
          ) : (
            isWorkUnitTerminal &&
            terminalShortCode && (
              <span className="rounded-md border border-brand-400/40 bg-brand-500/20 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-brand-200">
                Kode: {terminalShortCode}
              </span>
            )
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {terminalTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {isGeneralTerminal
                ? "Absensi datang seluruh pegawai sebelum jam 08:00 WITA (toleransi 15 menit s/d 08:15) sebelum pembagian kerja · 1× scan pulang menutup semua sesi aktif."
                : `${terminal.location}${
                    isWorkUnitTerminal
                      ? " · Jam kerja 08:00–17:00 WITA (toleransi s/d 08:15 · pindah unit otomatis Check-Out sesi lama · 1× scan pulang menutup semua sesi aktif)"
                      : ""
                  }`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {showDevManual && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setDevManualOpen(true)}
              >
                <UserPlus size={14} />
                Input Manual (Dev)
              </Button>
            )}
            <p
              aria-live="off"
              className="tabular inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-100"
            >
              <Clock3 size={14} className="text-slate-300" aria-hidden="true" />
              {now ? formatDateTime(now) : "Memuat waktu..."}
            </p>
          </div>
        </div>
      </header>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(290px,0.65fr)]">
        <AttendanceBarcodeScanner
          key={terminal.id}
          terminal={terminal}
          testEmployee={isDeveloper ? testEmployee : undefined}
        />

        <div className="space-y-4">
          <Card className="border-emerald-200 bg-emerald-50/70">
            <CardContent className="p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-lg border border-emerald-200 bg-white text-emerald-700">
                  <Users size={19} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-emerald-950">
                    Pegawai hadir hari ini
                  </p>
                  <p className="tabular text-xs text-emerald-700">
                    {ready ? today : "Menyiapkan data..."}
                  </p>
                </div>
              </div>
              <p className="tabular mt-4 text-4xl font-semibold tracking-tight text-emerald-950">
                {ready ? scannedEmployeeCount : "—"}
                {isGeneralTerminal && ready && activeEmployeeCount > 0 && (
                  <span className="ml-1.5 text-base font-medium text-emerald-700">
                    / {activeEmployeeCount}
                  </span>
                )}
              </p>
              {isGeneralTerminal && ready && (
                <div className="tabular mt-2 space-y-1 text-xs text-emerald-800">
                  <p>
                    Sudah masuk unit:{" "}
                    <strong>{todayAssignedEmployeeCount}</strong> · Belum dibagi:{" "}
                    <strong>
                      {Math.max(0, scannedEmployeeCount - todayAssignedEmployeeCount)}
                    </strong>
                  </p>
                  <p className="text-amber-800">
                    Belum absen awal:{" "}
                    <strong>{todayUnrecordedCount}</strong> pegawai
                  </p>
                </div>
              )}
              {isWorkUnitTerminal && ready && (
                <p className="tabular mt-2 text-xs text-emerald-800">
                  Sudah pulang / pindah: <strong>{todayCheckedOutCount}</strong> ·
                  Sedang aktif:{" "}
                  <strong>
                    {Math.max(0, todayScans.length - todayCheckedOutCount)}
                  </strong>
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Scan terakhir berhasil
              </p>
              {latestSuccessfulScan && latestEmployee ? (
                <div className="mt-3 space-y-1.5">
                  <p className="text-base font-semibold text-slate-900">
                    {latestEmployee.name}
                  </p>
                  <p className="font-mono text-xs text-slate-500">
                    {latestEmployee.id}
                  </p>
                  {supportsCheckInOut ? (
                    <div className="tabular space-y-1 pt-1.5 text-xs text-slate-700">
                      <p>
                        {isGeneralTerminal ? "Datang:" : "Masuk:"}{" "}
                        <strong className="text-emerald-700">
                          {formatTime(
                            getAttendanceCheckInAt(latestSuccessfulScan),
                          )}
                        </strong>
                      </p>
                      <p>
                        {isGeneralTerminal ? "Masuk lini / Pulang:" : "Pulang:"}{" "}
                        <strong
                          className={
                            latestSuccessfulScan.checkOutAt
                              ? "text-blue-700"
                              : "text-amber-700"
                          }
                        >
                          {latestSuccessfulScan.checkOutAt
                            ? formatTime(latestSuccessfulScan.checkOutAt)
                            : isGeneralTerminal
                              ? "Menunggu pembagian lini"
                              : "Belum pulang"}
                        </strong>
                      </p>
                      {latestDuration !== null && (
                        <p>
                          Durasi:{" "}
                          <strong className="text-slate-900">
                            {formatWorkDuration(latestDuration)}
                          </strong>
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="tabular pt-2 text-sm font-semibold text-emerald-700">
                      {formatTime(latestSuccessfulScan.scannedAt)}
                    </p>
                  )}
                  {latestSuccessfulScan.attendanceRole && (
                    <div className="pt-1">
                      <Badge tone="neutral">
                        {getAttendanceRoleLabel(
                          latestSuccessfulScan.attendanceRole,
                        )}
                      </Badge>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">
                  {ready
                    ? "Belum ada scan berhasil hari ini."
                    : "Menyiapkan data scan..."}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      {actionFeedback && (
        <Alert tone={actionFeedback.success ? "success" : "danger"}>
          {actionFeedback.message}
        </Alert>
      )}

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">
                Ringkasan Kehadiran Terminal
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {ready
                  ? showUnrecordedTab
                    ? `${summaryUnrecordedEmployees.length} pegawai belum absen awal · ${summaryDate}`
                    : `${summaryRecords.length} catatan · terminal ${terminal.id}`
                  : "Memuat data..."}
              </p>
            </div>
            {isGeneralTerminal && (
              <div
                className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs"
                role="tablist"
                aria-label="Status absensi pegawai"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={!showUnrecordedTab}
                  onClick={() => {
                    setSummaryTab("recorded");
                    setPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    !showUnrecordedTab
                      ? "bg-navy-900 text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Sudah Absen ({summaryRecords.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={showUnrecordedTab}
                  onClick={() => {
                    setSummaryTab("unrecorded");
                    setPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    showUnrecordedTab
                      ? "bg-amber-600 text-white"
                      : summaryUnrecordedEmployees.length > 0
                        ? "text-amber-700 hover:bg-amber-50"
                        : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Belum Absen ({summaryUnrecordedEmployees.length})
                </button>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="attendance-summary-date"
              type="date"
              value={summaryDate}
              onChange={(event) => {
                setSummaryDate(event.target.value);
                setPage(1);
              }}
              aria-label="Tanggal ringkasan"
              className={`${controlBaseClass} min-h-10 sm:w-44`}
            />
            <SearchInput
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Cari nama atau ID..."
              aria-label="Cari pegawai di ringkasan absensi"
              className="w-full sm:w-56"
            />
            {canManageRecords && (
              <ExportActionBar
                module="attendance"
                filters={{
                  date: summaryDate,
                  division: terminal.divisionId,
                  productionType: terminal.productionTypeId ?? undefined,
                  search,
                }}
              />
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          {showUnrecordedTab ? (
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Pegawai</th>
                  <th className="px-4 py-3">Barcode</th>
                  <th className="px-4 py-3">Jabatan</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!ready ? (
                  <TableLoadingRow
                    colSpan={4}
                    label="Memuat daftar pegawai..."
                  />
                ) : paginatedUnrecorded.length > 0 ? (
                  paginatedUnrecorded.map(({ employee, hasAttended, statusLabel }) => (
                    <tr
                      key={employee.id}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">
                          {employee.name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {employee.id}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {employee.barcode}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {employee.role}
                      </td>
                      <td className="px-4 py-3">
                        {hasAttended ? (
                          <Badge tone="info" dot>
                            Sudah absen di unit ({statusLabel})
                          </Badge>
                        ) : (
                          <Badge tone="warning" dot>
                            Belum Absen
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <TableEmptyRow
                    colSpan={4}
                    title="Semua pegawai sudah melakukan Absensi Awal"
                    description="Tidak ada pegawai aktif yang belum scan pada tanggal ini."
                  />
                )}
              </tbody>
            </table>
          ) : (
          <table
            className={`w-full ${
              isWorkUnitTerminal
                ? categorizedAttendance
                  ? "min-w-[920px]"
                  : "min-w-[820px]"
                : categorizedAttendance
                  ? "min-w-[780px]"
                  : "min-w-[680px]"
            } text-left text-sm`}
          >
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Pegawai</th>
                {categorizedAttendance && (
                  <th className="px-4 py-3">Kategori</th>
                )}
                {isWorkUnitTerminal ? (
                  <>
                    <th className="px-4 py-3">Jam Masuk</th>
                    <th className="px-4 py-3">Jam Pulang</th>
                    <th className="px-4 py-3">Durasi Kerja</th>
                    <th className="px-4 py-3">Kehadiran</th>
                    <th className="px-4 py-3">Kelengkapan</th>
                  </>
                ) : isGeneralTerminal ? (
                  <>
                    <th className="px-4 py-3">Jabatan</th>
                    <th className="px-4 py-3">Jam Datang</th>
                    <th className="px-4 py-3">Ketepatan (08:00)</th>
                    <th className="px-4 py-3">Masuk Lini / Pulang</th>
                    <th className="px-4 py-3">Status Pembagian</th>
                  </>
                ) : (
                  <>
                    <th className="px-4 py-3">Divisi</th>
                    <th className="px-4 py-3">Terminal</th>
                    <th className="px-4 py-3">Tanggal & waktu</th>
                    <th className="px-4 py-3">Sumber</th>
                  </>
                )}
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow
                  colSpan={tableColSpan}
                  label="Memuat data absensi..."
                />
              ) : paginatedRecords.length ? (
                paginatedRecords.map((record) => {
                  const employee = data.employees.find(
                    (item) => item.id === record.employeeId,
                  );
                  const checkInAt = getAttendanceCheckInAt(record);
                  const durationMinutes = getAttendanceDurationMinutes(record);
                  const completion =
                    getProductionAttendanceCompletionStatus(record);

                  return (
                    <tr
                      key={record.id}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">
                          {employee?.name ?? "Pegawai"}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {employee?.id ?? record.employeeId}
                        </p>
                      </td>
                      {categorizedAttendance && (
                        <td className="px-4 py-3 text-slate-600">
                          {getAttendanceRoleLabel(record.attendanceRole)}
                        </td>
                      )}
                      {isWorkUnitTerminal ? (
                        <>
                          <td className="tabular px-4 py-3 font-medium text-slate-800">
                            {formatTime(checkInAt)}
                          </td>
                          <td className="tabular px-4 py-3 text-slate-700">
                            {record.checkOutAt
                              ? formatTime(record.checkOutAt)
                              : "—"}
                          </td>
                          <td className="tabular px-4 py-3 text-slate-700">
                            {formatWorkDuration(durationMinutes)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone="success" dot>
                              {getAttendancePresenceLabel(record)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="space-y-0.5">
                              <Badge
                                tone={
                                  completion === "complete" ? "info" : "warning"
                                }
                                dot
                              >
                                {completion === "complete"
                                  ? "Lengkap"
                                  : "Belum Lengkap"}
                              </Badge>
                              {record.notes && (
                                <p className="text-[11px] text-slate-500">
                                  {record.notes}
                                </p>
                              )}
                            </div>
                          </td>
                        </>
                      ) : isGeneralTerminal ? (
                        (() => {
                          const punctuality =
                            evaluateCheckInPunctuality(checkInAt);
                          const assignedLines =
                            assignedLinesByEmployee.get(record.employeeId) ?? [];
                          return (
                            <>
                              <td className="px-4 py-3 text-slate-600">
                                {employee?.role ?? "—"}
                              </td>
                              <td className="tabular px-4 py-3 font-medium text-slate-800">
                                {formatTime(checkInAt)}
                              </td>
                              <td className="px-4 py-3">
                                {punctuality ? (
                                  <Badge
                                    tone={
                                      punctuality.status === "late"
                                        ? "danger"
                                        : "success"
                                    }
                                  >
                                    {punctuality.label}
                                  </Badge>
                                ) : (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                              </td>
                              <td className="tabular px-4 py-3 text-slate-700">
                                {record.checkOutAt
                                  ? formatTime(record.checkOutAt)
                                  : "—"}
                              </td>
                              <td className="px-4 py-3">
                                <div className="space-y-0.5">
                                  {assignedLines.length > 0 ? (
                                    <Badge tone="info" dot>
                                      Masuk: {assignedLines.join(" → ")}
                                    </Badge>
                                  ) : record.checkOutAt ? (
                                    <Badge tone="info" dot>
                                      Sudah Pulang
                                    </Badge>
                                  ) : (
                                    <Badge tone="warning" dot>
                                      Menunggu Pembagian
                                    </Badge>
                                  )}
                                  {record.notes && (
                                    <p className="text-[11px] text-slate-500">
                                      {record.notes}
                                    </p>
                                  )}
                                </div>
                              </td>
                            </>
                          );
                        })()
                      ) : (
                        <>
                          <td className="px-4 py-3 text-slate-600">
                            {terminalTitle}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">
                            {terminal.id}
                          </td>
                          <td className="tabular px-4 py-3 text-slate-600">
                            {record.workDate} · {formatTime(record.scannedAt)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge
                              tone={
                                record.method === "manual" ? "neutral" : "info"
                              }
                            >
                              {record.method === "manual"
                                ? "Form manual"
                                : "Barcode"}
                            </Badge>
                          </td>
                        </>
                      )}
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {record.reviewedAt ? (
                            <span className="text-xs text-slate-400">
                              Sudah ditinjau
                            </span>
                          ) : !canManageRecords ? (
                            <span className="text-xs text-slate-400">
                              Tercatat
                            </span>
                          ) : (
                            <>
                              {!isWorkUnitTerminal && (
                                <button
                                  type="button"
                                  onClick={() => setEditingRecord(record)}
                                  aria-label={`Edit absensi ${employee?.name ?? record.employeeId}`}
                                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                                >
                                  <Pencil size={15} />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={deletingRecordId === record.id}
                                onClick={() =>
                                  void removeAttendanceRecord(record)
                                }
                                aria-label={`Hapus absensi ${employee?.name ?? record.employeeId}`}
                                title={
                                  isWorkUnitTerminal
                                    ? "Hapus posisi salah agar bisa langsung input posisi baru"
                                    : undefined
                                }
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                              >
                                <Trash2 size={15} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <TableEmptyRow
                  colSpan={tableColSpan}
                  title="Tidak ada catatan scan untuk filter ini"
                  description="Pilih tanggal lain atau lakukan scan barcode pegawai."
                />
              )}
            </tbody>
          </table>
          )}
        </div>

        <Pagination
          page={safePage}
          pageSize={PAGE_SIZE}
          totalItems={activeTotalItems}
          onPageChange={setPage}
        />
      </Card>

      {editingRecord && (
        <AttendanceRecordDialog
          record={editingRecord}
          employees={data.employees}
          onClose={() => setEditingRecord(null)}
          onSave={updateAttendanceRecord}
          onDelete={deleteAttendanceRecord}
        />
      )}

      {showDevManual && devManualOpen && (
        <DevManualAttendanceModal
          open
          onClose={() => setDevManualOpen(false)}
          defaultTerminalId={terminal.id}
          defaultWorkDate={summaryDate}
          onSaved={() =>
            setActionFeedback({
              success: true,
              message: "Absensi manual (Dev) berhasil disimpan.",
            })
          }
        />
      )}
    </div>
  );
}
