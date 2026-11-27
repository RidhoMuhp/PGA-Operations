"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Clock3, Pencil, Search, Trash2 } from "lucide-react";
import AttendanceRecordDialog from "@/components/operations/AttendanceRecordDialog";
import AttendanceBarcodeScanner from "@/components/operations/AttendanceBarcodeScanner";
import DivisionAttendanceForm from "@/components/operations/DivisionAttendanceForm";
import { useOperations } from "@/components/operations/OperationsProvider";
import { divisions, getLocalDateString } from "@/data/mockOperations";
import {
  attendanceStatusOptions,
  type AttendanceRecord,
  type DivisionId,
} from "@/types/operations";

function isAttendanceDivision(id: DivisionId): id is "warehouse" | "cleaning" {
  return id === "warehouse" || id === "cleaning";
}

export default function DivisionAttendancePage() {
  const { division: divisionId } = useParams<{ division: string }>();
  const division = divisions.find((item) => item.id === divisionId);
  const { data, ready, updateAttendanceRecord, deleteAttendanceRecord } = useOperations();
  const [workDate, setWorkDate] = useState(getLocalDateString);
  const [search, setSearch] = useState("");
  const [editingRecord, setEditingRecord] = useState<(typeof data.attendance)[number] | null>(null);
  const [deletingRecordId, setDeletingRecordId] = useState("");
  const [attendanceActionError, setAttendanceActionError] = useState("");
  const onBarcodeScanned = useCallback(
    (record: AttendanceRecord) => setWorkDate(record.workDate),
    [],
  );

  const records = useMemo(
    () =>
      data.attendance
        .filter((record) => record.divisionId === divisionId && record.workDate === workDate)
        .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt)),
    [data.attendance, divisionId, workDate],
  );
  const visibleRecords = records.filter((record) => {
    const employee = data.employees.find((item) => item.id === record.employeeId);
    const query = search.trim().toLocaleLowerCase();
    return (
      !query ||
      employee?.name.toLocaleLowerCase().includes(query) ||
      employee?.id.toLocaleLowerCase().includes(query)
    );
  });
  const removeAttendanceRecord = async (record: (typeof data.attendance)[number]) => {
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
      setAttendanceActionError("");
    } catch (error) {
      setAttendanceActionError(
        error instanceof Error ? error.message : "Catatan absensi gagal dihapus.",
      );
    } finally {
      setDeletingRecordId("");
    }
  };

  if (!division || !isAttendanceDivision(division.id)) {
    return <p className="rounded-xl bg-white p-6 text-sm text-slate-600">Halaman absensi divisi tidak tersedia.</p>;
  }
  const attendanceTerminal = data.terminals.find(
    (terminal) => terminal.divisionId === division.id,
  );

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/divisions/${division.id}`} className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-800">
          <ArrowLeft size={14} /> Kembali ke workspace
        </Link>
        <p className="text-sm font-semibold text-emerald-800">Absensi Divisi</p>
        <h2 className="mt-1 text-2xl font-bold text-slate-950">{division.name}</h2>
      </div>

      {division.id === "warehouse" && attendanceTerminal && (
        <AttendanceBarcodeScanner
          terminal={attendanceTerminal}
          onSaved={onBarcodeScanned}
        />
      )}
      <DivisionAttendanceForm
        divisionId={division.id}
        onSaved={(record) => setWorkDate(record.workDate)}
      />
      {division.id !== "warehouse" && attendanceTerminal && (
        <Link
          href={`/terminals/${attendanceTerminal.id}`}
          className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900 hover:bg-emerald-100"
        >
          <span>Atau absen dengan scan barcode di terminal {attendanceTerminal.location}</span>
          <span aria-hidden="true">→</span>
        </Link>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-4 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h3 className="font-bold text-slate-900">Riwayat Kehadiran</h3>
            <p className="mt-1 text-xs text-slate-500">
              {ready ? `${records.length} catatan · ${workDate}` : "Memuat data..."}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="text-xs font-semibold text-slate-600">
              Tanggal kerja
              <input
                type="date"
                value={workDate}
                onChange={(event) => setWorkDate(event.target.value)}
                className="mt-1 block rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-normal"
              />
            </label>
            <label className="relative self-end">
              <span className="sr-only">Cari pegawai</span>
              <Search size={16} className="absolute left-3 top-3 text-slate-400" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cari nama atau ID"
                className="rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm"
              />
            </label>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Pegawai</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Keterangan</th>
                <th className="px-5 py-3">Waktu pencatatan</th>
                <th className="px-5 py-3">Sumber</th>
                <th className="px-5 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRecords.map((record) => {
                const employee = data.employees.find((item) => item.id === record.employeeId);
                return (
                  <tr key={record.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-800">{employee?.name ?? "Pegawai"}</p>
                      <p className="text-xs text-slate-400">{employee?.id ?? record.employeeId}</p>
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {attendanceStatusOptions.find(
                        (option) => option.value === record.attendanceStatus,
                      )?.label ?? "—"}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {record.notes || "—"}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock3 size={14} />
                        {new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(record.scannedAt))}
                      </span>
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
              {ready && !visibleRecords.length && (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">Tidak ada catatan kehadiran untuk filter ini.</td></tr>
              )}
              {!ready && (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-sm text-slate-500">Memuat data...</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      {attendanceActionError && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {attendanceActionError}
        </p>
      )}
      <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
        Catatan yang belum ditinjau dapat diedit atau dihapus. Absensi dapat dicatat melalui form manual atau scan barcode pada terminal divisi.
      </p>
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
