"use client";

import { useEffect, useMemo, useState } from "react";
import { Download, Pencil, Search, Trash2, Users } from "lucide-react";
import AttendanceBarcodeScanner from "@/components/operations/AttendanceBarcodeScanner";
import AttendanceRecordDialog from "@/components/operations/AttendanceRecordDialog";
import { useOperations } from "@/components/operations/OperationsProvider";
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
  return attendanceRoleOptions.find((option) => option.value === role)?.label ?? "—";
}

export default function TerminalAttendanceScreen({
  terminal,
}: {
  terminal: AttendanceTerminal;
}) {
  const {
    data,
    ready,
    updateAttendanceRecord,
    deleteAttendanceRecord,
  } = useOperations();
  const [now, setNow] = useState<Date | null>(null);
  const [summaryDate, setSummaryDate] = useState("");
  const [search, setSearch] = useState("");
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState("");
  const [actionFeedback, setActionFeedback] = useState<{
    success: boolean;
    message: string;
  } | null>(null);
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
            record.terminalId === terminal.id &&
            record.workDate === today,
        )
        .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt)),
    [data.attendance, terminal.id, today],
  );
  const todayScans = todayRecords.filter((record) => record.method === "barcode");
  const latestSuccessfulScan = todayScans[0];
  const dateRecords = useMemo(
    () =>
      data.attendance
        .filter(
          (record) =>
            record.terminalId === terminal.id &&
            record.workDate === summaryDate,
        )
        .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt)),
    [data.attendance, summaryDate, terminal.id],
  );
  const summaryRecords = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return dateRecords.filter((record) => {
      const employee = data.employees.find((item) => item.id === record.employeeId);
      return (
        !query ||
        employee?.name.toLocaleLowerCase().includes(query) ||
        employee?.id.toLocaleLowerCase().includes(query)
      );
    });
  }, [data.employees, dateRecords, search]);
  const scannedEmployeeCount = new Set(todayScans.map((record) => record.employeeId)).size;

  useEffect(() => {
    const initialTime = new Date();
    setNow(initialTime);
    setSummaryDate(getLocalDateString(initialTime));
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const removeAttendanceRecord = async (record: AttendanceRecord) => {
    if (
      record.reviewedAt ||
      deletingRecordId ||
      !window.confirm("Hapus catatan absensi ini? Data yang dihapus tidak dapat dikembalikan.")
    ) {
      return;
    }

    setDeletingRecordId(record.id);
    try {
      await deleteAttendanceRecord(record.id);
      setActionFeedback({ success: true, message: "Catatan absensi berhasil dihapus." });
    } catch (error) {
      setActionFeedback({
        success: false,
        message: error instanceof Error ? error.message : "Catatan absensi gagal dihapus.",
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
    header.push("ID Pegawai", "Nama Pegawai", "Waktu Scan", "Sumber");
    const rows = [
      header,
      ...data.attendance
        .filter(
          (record) =>
            record.terminalId === terminal.id &&
            record.workDate === summaryDate,
        )
        .sort((a, b) => a.scannedAt.localeCompare(b.scannedAt))
        .map((record) => {
          const employee = data.employees.find((item) => item.id === record.employeeId);
          const row = [
            record.workDate,
            terminal.id,
            terminalTitle,
          ];
          if (categorizedAttendance) {
            row.push(getAttendanceRoleLabel(record.attendanceRole));
          }
          row.push(
            employee?.id ?? record.employeeId,
            employee?.name ?? "Pegawai",
            new Intl.DateTimeFormat("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }).format(new Date(record.scannedAt)),
            record.method === "manual" ? "Form manual" : "Barcode",
          );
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
    ? data.employees.find((employee) => employee.id === latestSuccessfulScan.employeeId)
    : undefined;
  const testEmployee = data.employees.find((employee) => employee.isTestRecord);

  return (
    <div className="space-y-6">
      <header className="rounded-2xl bg-[#10233f] p-5 text-white shadow-sm sm:p-7">
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">
          Terminal Absensi · {terminal.id}
        </p>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{terminalTitle}</h2>
            <p className="mt-1 text-sm text-slate-300">{terminal.location}</p>
          </div>
          <p aria-live="off" className="text-sm font-medium text-slate-200">
            {now ? formatDateTime(now) : "Memuat waktu..."}
          </p>
        </div>
      </header>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(290px,.7fr)]">
        <AttendanceBarcodeScanner
          key={terminal.id}
          terminal={terminal}
          testEmployee={testEmployee}
        />

        <div className="space-y-5">
          <article className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-white text-emerald-800">
                <Users size={20} />
              </span>
              <div>
                <p className="text-sm font-semibold text-emerald-950">Pegawai scan hari ini</p>
                <p className="text-xs text-emerald-800">{ready ? today : "Menyiapkan data..."}</p>
              </div>
            </div>
            <p className="mt-4 text-4xl font-bold text-emerald-950">
              {ready ? scannedEmployeeCount : "—"}
            </p>
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Scan terakhir berhasil</p>
            {latestSuccessfulScan && latestEmployee ? (
              <>
                <p className="mt-3 text-lg font-bold text-slate-900">{latestEmployee.name}</p>
                <p className="mt-0.5 text-sm text-slate-500">{latestEmployee.id}</p>
                <p className="mt-3 text-sm font-semibold text-emerald-800">
                  {formatTime(latestSuccessfulScan.scannedAt)}
                </p>
                {latestSuccessfulScan.attendanceRole && (
                  <p className="mt-1 text-xs text-slate-500">
                    {getAttendanceRoleLabel(latestSuccessfulScan.attendanceRole)}
                  </p>
                )}
              </>
            ) : (
              <p className="mt-3 text-sm text-slate-500">
                {ready ? "Belum ada scan berhasil hari ini." : "Menyiapkan data scan..."}
              </p>
            )}
          </article>
        </div>
      </section>

      {actionFeedback && (
        <p
          role={actionFeedback.success ? "status" : "alert"}
          className={`rounded-xl border p-4 text-sm ${
            actionFeedback.success
              ? "border-green-200 bg-green-50 text-green-900"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {actionFeedback.message}
        </p>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h3 className="font-bold text-slate-900">Ringkasan kehadiran terminal</h3>
            <p className="mt-1 text-xs text-slate-500">
              {ready
                ? `${summaryRecords.length} catatan · terminal ${terminal.id}`
                : "Memuat data..."}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="sr-only" htmlFor="attendance-summary-date">Tanggal ringkasan</label>
            <input
              id="attendance-summary-date"
              type="date"
              value={summaryDate}
              onChange={(event) => setSummaryDate(event.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
            />
            <label className="relative">
              <Search size={16} className="absolute left-3 top-3 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari nama atau ID"
                aria-label="Cari pegawai di ringkasan absensi"
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm sm:w-56"
              />
            </label>
            <button
              type="button"
              onClick={exportDailySummary}
              disabled={!ready || !dateRecords.length}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={16} /> Ekspor CSV
            </button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table
            className={`w-full ${categorizedAttendance ? "min-w-[780px]" : "min-w-[700px]"} text-left text-sm`}
          >
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Pegawai</th>
                {categorizedAttendance && (
                  <th className="px-5 py-3">Kategori absensi</th>
                )}
                <th className="px-5 py-3">
                  {terminal.divisionId === "production" ? "Tipe produksi" : "Divisi"}
                </th>
                <th className="px-5 py-3">Terminal</th>
                <th className="px-5 py-3">Tanggal dan waktu scan</th>
                <th className="px-5 py-3">Sumber</th>
                <th className="px-5 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summaryRecords.map((record) => {
                const employee = data.employees.find((item) => item.id === record.employeeId);
                return (
                  <tr key={record.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-800">{employee?.name ?? "Pegawai"}</p>
                      <p className="mt-0.5 text-xs text-slate-400">{employee?.id ?? record.employeeId}</p>
                    </td>
                    {categorizedAttendance && (
                      <td className="px-5 py-3.5 text-slate-600">
                        {getAttendanceRoleLabel(record.attendanceRole)}
                      </td>
                    )}
                    <td className="px-5 py-3.5 text-slate-600">{terminalTitle}</td>
                    <td className="px-5 py-3.5 text-slate-600">{terminal.id}</td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {record.workDate} · {formatTime(record.scannedAt)}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {record.method === "manual" ? "Form manual" : "Barcode"}
                    </td>
                    <td className="px-5 py-3.5">
                      {record.reviewedAt ? (
                        <span className="text-xs text-slate-500">Sudah ditinjau</span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingRecord(record)}
                            aria-label={`Edit absensi ${employee?.name ?? record.employeeId}`}
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            disabled={deletingRecordId === record.id}
                            onClick={() => void removeAttendanceRecord(record)}
                            aria-label={`Hapus absensi ${employee?.name ?? record.employeeId}`}
                            className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {ready && !summaryRecords.length && (
                <tr>
                  <td
                    colSpan={categorizedAttendance ? 7 : 6}
                    className="px-5 py-12 text-center text-sm text-slate-500"
                  >
                    Tidak ada catatan scan untuk filter ini.
                  </td>
                </tr>
              )}
              {!ready && (
                <tr>
                  <td
                    colSpan={categorizedAttendance ? 7 : 6}
                    className="px-5 py-12 text-center text-sm text-slate-500"
                  >
                    Memuat data absensi...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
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
