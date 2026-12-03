"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowRight, Clock3, Pencil, Trash2 } from "lucide-react";
import AttendanceRecordDialog from "@/components/operations/AttendanceRecordDialog";
import AttendanceBarcodeScanner from "@/components/operations/AttendanceBarcodeScanner";
import DivisionAttendanceForm from "@/components/operations/DivisionAttendanceForm";
import ExportActionBar from "@/components/operations/ExportActionBar";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  Alert,
  Badge,
  Card,
  controlBaseClass,
  PageHeader,
  Pagination,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { divisions, getLocalDateString } from "@/data/mockOperations";
import {
  attendanceStatusOptions,
  type AttendanceRecord,
  type DivisionId,
} from "@/types/operations";

function isAttendanceDivision(id: DivisionId): id is "warehouse" | "cleaning" {
  return id === "warehouse" || id === "cleaning";
}

const PAGE_SIZE = 15;

export default function DivisionAttendancePage() {
  const { division: divisionId } = useParams<{ division: string }>();
  const division = divisions.find((item) => item.id === divisionId);
  const { data, ready, updateAttendanceRecord, deleteAttendanceRecord } =
    useOperations();
  const [workDate, setWorkDate] = useState(getLocalDateString);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [editingRecord, setEditingRecord] = useState<
    (typeof data.attendance)[number] | null
  >(null);
  const [deletingRecordId, setDeletingRecordId] = useState("");
  const [attendanceActionError, setAttendanceActionError] = useState("");
  const onBarcodeScanned = useCallback(
    (record: AttendanceRecord) => setWorkDate(record.workDate),
    [],
  );

  const records = useMemo(
    () =>
      data.attendance
        .filter(
          (record) =>
            record.divisionId === divisionId && record.workDate === workDate,
        )
        .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt)),
    [data.attendance, divisionId, workDate],
  );
  const visibleRecords = records.filter((record) => {
    const employee = data.employees.find(
      (item) => item.id === record.employeeId,
    );
    const query = search.trim().toLocaleLowerCase();
    return (
      !query ||
      employee?.name.toLocaleLowerCase().includes(query) ||
      employee?.id.toLocaleLowerCase().includes(query)
    );
  });

  const removeAttendanceRecord = async (
    record: (typeof data.attendance)[number],
  ) => {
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
      setAttendanceActionError("");
    } catch (error) {
      setAttendanceActionError(
        error instanceof Error
          ? error.message
          : "Catatan absensi gagal dihapus.",
      );
    } finally {
      setDeletingRecordId("");
    }
  };

  if (!division || !isAttendanceDivision(division.id)) {
    return (
      <Card className="p-6 text-sm text-slate-600">
        Halaman absensi divisi tidak tersedia.
      </Card>
    );
  }
  const attendanceTerminal = data.terminals.find(
    (terminal) => terminal.divisionId === division.id,
  );

  const totalPages = Math.max(1, Math.ceil(visibleRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRecords = visibleRecords.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Absensi Divisi"
        title={division.name}
        description="Catat kehadiran melalui form manual atau scan barcode, lalu tinjau riwayat harian."
        backHref={`/divisions/${division.id}`}
        backLabel="Kembali ke workspace"
        actions={
          <ExportActionBar
            module="attendance"
            filters={{
              date: workDate,
              division: division.id,
              search,
            }}
          />
        }
      />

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
          className="flex items-center justify-between rounded-xl border border-brand-200 bg-brand-50/50 px-4 py-3.5 text-sm font-semibold text-brand-800 transition-colors hover:bg-brand-50"
        >
          <span>
            Atau absen dengan scan barcode di terminal {attendanceTerminal.location}
          </span>
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      )}

      {attendanceActionError && (
        <Alert tone="danger">{attendanceActionError}</Alert>
      )}

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">
              Riwayat Kehadiran
            </h3>
            <p className="tabular mt-0.5 text-xs text-slate-500">
              {ready
                ? `${records.length} catatan · ${workDate}`
                : "Memuat data..."}
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              type="date"
              value={workDate}
              onChange={(event) => {
                setWorkDate(event.target.value);
                setPage(1);
              }}
              aria-label="Tanggal kerja"
              className={`${controlBaseClass} min-h-10 sm:w-44`}
            />
            <SearchInput
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Cari nama atau ID..."
              aria-label="Cari pegawai"
              className="w-full sm:w-56"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Pegawai</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Keterangan</th>
                <th className="px-4 py-3">Waktu pencatatan</th>
                <th className="px-4 py-3">Sumber</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow colSpan={6} />
              ) : paginatedRecords.length ? (
                paginatedRecords.map((record) => {
                  const employee = data.employees.find(
                    (item) => item.id === record.employeeId,
                  );
                  const statusLabel =
                    attendanceStatusOptions.find(
                      (option) => option.value === record.attendanceStatus,
                    )?.label ?? "—";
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
                      <td className="px-4 py-3">
                        <Badge
                          tone={
                            record.attendanceStatus === "present"
                              ? "success"
                              : record.attendanceStatus === "absent"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {statusLabel}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {record.notes || "—"}
                      </td>
                      <td className="tabular px-4 py-3 text-slate-600">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock3 size={14} className="text-slate-400" />
                          {new Intl.DateTimeFormat("id-ID", {
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          }).format(new Date(record.scannedAt))}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={record.method === "manual" ? "neutral" : "info"}
                        >
                          {record.method === "manual"
                            ? "Form manual"
                            : "Barcode"}
                        </Badge>
                      </td>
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
                                onClick={() => void removeAttendanceRecord(record)}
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
                  colSpan={6}
                  title="Tidak ada catatan kehadiran"
                  description="Pilih tanggal lain atau catat kehadiran melalui form di atas."
                />
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={safePage}
          pageSize={PAGE_SIZE}
          totalItems={visibleRecords.length}
          onPageChange={setPage}
        />
      </Card>

      <Alert tone="info">
        Catatan yang belum ditinjau dapat diedit atau dihapus. Absensi dapat dicatat melalui form manual maupun scan barcode pada terminal divisi.
      </Alert>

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
