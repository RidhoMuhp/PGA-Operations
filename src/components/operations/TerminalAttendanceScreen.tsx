"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock3, Download, Pencil, Trash2, Users } from "lucide-react";
import AttendanceBarcodeScanner from "@/components/operations/AttendanceBarcodeScanner";
import AttendanceRecordDialog from "@/components/operations/AttendanceRecordDialog";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendancePresenceLabel,
  getProductionAttendanceCompletionStatus,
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
  getLocalDateString,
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

function csvCell(value: string) {
  return `"${value.replaceAll('"', '""')}"`;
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
  const [now, setNow] = useState<Date | null>(null);
  const [summaryDate, setSummaryDate] = useState(() => getLocalDateString());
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
  const categorizedAttendance = usesAttendanceRole(terminal.productionTypeId);

  const productionType = productionTypes.find(
    (type) => type.id === terminal.productionTypeId,
  );
  const terminalTitle =
    productionType?.name ?? `Absensi ${divisionName[terminal.divisionId]}`;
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

  const exportDailySummary = () => {
    const header = ["Tanggal", "Terminal", "Divisi / Tipe Produksi"];
    if (categorizedAttendance) {
      header.push("Kategori Absensi");
    }
    if (isProductionTerminal) {
      header.push(
        "ID Pegawai",
        "Nama Pegawai",
        "Jam Masuk",
        "Jam Pulang",
        "Durasi Kerja",
        "Status Kehadiran",
        "Kelengkapan",
        "Sumber",
      );
    } else {
      header.push("ID Pegawai", "Nama Pegawai", "Waktu Scan", "Sumber");
    }

    const rows = [
      header,
      ...data.attendance
        .filter(
          (record) =>
            record.terminalId === terminal.id && record.workDate === summaryDate,
        )
        .sort((a, b) =>
          getAttendanceCheckInAt(a).localeCompare(getAttendanceCheckInAt(b)),
        )
        .map((record) => {
          const employee = data.employees.find(
            (item) => item.id === record.employeeId,
          );
          const row = [record.workDate, terminal.id, terminalTitle];
          if (categorizedAttendance) {
            row.push(getAttendanceRoleLabel(record.attendanceRole));
          }
          if (isProductionTerminal) {
            const durationMinutes = getAttendanceDurationMinutes(record);
            const completion = getProductionAttendanceCompletionStatus(record);
            row.push(
              employee?.id ?? record.employeeId,
              employee?.name ?? "Pegawai",
              formatTime(getAttendanceCheckInAt(record)),
              record.checkOutAt ? formatTime(record.checkOutAt) : "—",
              formatWorkDuration(durationMinutes),
              getAttendancePresenceLabel(record),
              completion === "complete" ? "Lengkap" : "Belum Lengkap",
              record.method === "manual" ? "Form manual" : "Barcode",
            );
          } else {
            row.push(
              employee?.id ?? record.employeeId,
              employee?.name ?? "Pegawai",
              formatTime(record.scannedAt),
              record.method === "manual" ? "Form manual" : "Barcode",
            );
          }
          return row;
        }),
    ];
    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${terminal.id}-${summaryDate}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(url), 0);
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

  const totalPages = Math.max(1, Math.ceil(summaryRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRecords = summaryRecords.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const tableColSpan = isProductionTerminal
    ? categorizedAttendance
      ? 8
      : 7
    : categorizedAttendance
      ? 7
      : 6;

  return (
    <div className="space-y-6">
      <header className="rounded-xl bg-navy-900 p-5 text-white shadow-xs sm:p-6">
        <p className="font-mono text-xs font-medium uppercase tracking-wider text-brand-300">
          Terminal Absensi · {terminal.id}
        </p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              {terminalTitle}
            </h2>
            <p className="mt-1 text-sm text-slate-300">{terminal.location}</p>
          </div>
          <p
            aria-live="off"
            className="tabular inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-100"
          >
            <Clock3 size={14} className="text-slate-300" aria-hidden="true" />
            {now ? formatDateTime(now) : "Memuat waktu..."}
          </p>
        </div>
      </header>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(290px,0.65fr)]">
        <AttendanceBarcodeScanner
          key={terminal.id}
          terminal={terminal}
          testEmployee={testEmployee}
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
              </p>
              {isProductionTerminal && ready && (
                <p className="tabular mt-2 text-xs text-emerald-800">
                  Sudah pulang: <strong>{todayCheckedOutCount}</strong> · Belum
                  lengkap:{" "}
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
                  {isProductionTerminal ? (
                    <div className="tabular space-y-1 pt-1.5 text-xs text-slate-700">
                      <p>
                        Masuk:{" "}
                        <strong className="text-emerald-700">
                          {formatTime(
                            getAttendanceCheckInAt(latestSuccessfulScan),
                          )}
                        </strong>
                      </p>
                      <p>
                        Pulang:{" "}
                        <strong
                          className={
                            latestSuccessfulScan.checkOutAt
                              ? "text-blue-700"
                              : "text-amber-700"
                          }
                        >
                          {latestSuccessfulScan.checkOutAt
                            ? formatTime(latestSuccessfulScan.checkOutAt)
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
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">
              Ringkasan Kehadiran Terminal
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {ready
                ? `${summaryRecords.length} catatan · terminal ${terminal.id}`
                : "Memuat data..."}
            </p>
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
            <Button
              variant="secondary"
              size="md"
              onClick={exportDailySummary}
              disabled={!ready || !dateRecords.length}
            >
              <Download size={15} /> Ekspor CSV
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table
            className={`w-full ${
              isProductionTerminal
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
                {isProductionTerminal ? (
                  <>
                    <th className="px-4 py-3">Jam Masuk</th>
                    <th className="px-4 py-3">Jam Pulang</th>
                    <th className="px-4 py-3">Durasi Kerja</th>
                    <th className="px-4 py-3">Kehadiran</th>
                    <th className="px-4 py-3">Kelengkapan</th>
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
                      {isProductionTerminal ? (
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
                          </td>
                        </>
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
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingRecord(record)}
                                aria-label={`Edit absensi ${employee?.name ?? record.employeeId}`}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Pencil size={15} />
                              </button>
                              <button
                                type="button"
                                disabled={deletingRecordId === record.id}
                                onClick={() =>
                                  void removeAttendanceRecord(record)
                                }
                                aria-label={`Hapus absensi ${employee?.name ?? record.employeeId}`}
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
        </div>

        <Pagination
          page={safePage}
          pageSize={PAGE_SIZE}
          totalItems={summaryRecords.length}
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
    </div>
  );
}
