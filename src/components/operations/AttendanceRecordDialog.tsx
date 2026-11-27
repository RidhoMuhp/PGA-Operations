"use client";

import { useState } from "react";
import {
  attendanceStatusOptions,
  attendanceRoleOptions,
  usesAttendanceRole,
  type AttendanceStatus,
  type AttendanceRecord,
  type AttendanceRole,
  type Employee,
} from "@/types/operations";

/** Mengubah waktu ISO tersimpan menjadi format lokal yang diterima input `datetime-local`. */
function toLocalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

/**
 * Dialog untuk mengubah atau menghapus satu catatan absensi yang belum dikunci.
 * Callback penyimpanan/penghapusan ditangani pemilik data agar sumber data tetap konsisten.
 */
export default function AttendanceRecordDialog({
  record,
  employees,
  onClose,
  onSave,
  onDelete,
}: {
  record: AttendanceRecord;
  employees: Employee[];
  onClose: () => void;
  onSave: (
    recordId: string,
    changes: Pick<
      AttendanceRecord,
      | "employeeId"
      | "workDate"
      | "scannedAt"
      | "attendanceRole"
      | "attendanceStatus"
      | "notes"
    >,
  ) => Promise<AttendanceRecord>;
  onDelete: (recordId: string) => Promise<void>;
}) {
  // Nilai form dipisahkan dari record asli agar perubahan baru dikirim setelah pengguna menyimpan.
  const [employeeId, setEmployeeId] = useState(record.employeeId);
  const [workDate, setWorkDate] = useState(record.workDate);
  // Input datetime-local menggunakan waktu lokal; konversi kembali ke ISO dilakukan saat simpan.
  const [scannedAt, setScannedAt] = useState(() => toLocalDateTime(record.scannedAt));
  const [attendanceRole, setAttendanceRole] = useState<AttendanceRole | "">(
    record.attendanceRole ?? "",
  );
  const isStaffAttendance =
    record.divisionId === "warehouse" || record.divisionId === "cleaning";
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceStatus>(
    record.attendanceStatus ?? "present",
  );
  const [notes, setNotes] = useState(record.notes ?? "");
  // Satu status proses dipakai untuk mencegah aksi simpan dan hapus berjalan bersamaan.
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  /** Memvalidasi field wajib lalu mengirim perubahan dalam format waktu ISO. */
  const save = async () => {
    if (!employeeId || !workDate || !scannedAt) {
      setError("Pegawai, tanggal kerja, dan waktu scan wajib diisi.");
      return;
    }
    if (usesAttendanceRole(record.productionTypeId) && !attendanceRole) {
      setError("Kategori absensi wajib dipilih untuk terminal Sagu atau Maizena RK.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await onSave(record.id, {
        employeeId,
        workDate,
        // `datetime-local` tidak menyertakan zona waktu, jadi simpan sebagai ISO UTC.
        scannedAt: new Date(scannedAt).toISOString(),
        ...(attendanceRole ? { attendanceRole } : {}),
        ...(isStaffAttendance
          ? { attendanceStatus, notes: notes.trim() }
          : {}),
      });
      onClose();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Catatan absensi gagal diperbarui.",
      );
    } finally {
      setSaving(false);
    }
  };

  /** Meminta konfirmasi sebelum penghapusan permanen dan menampilkan kegagalan dari pemilik data. */
  const remove = async () => {
    if (
      saving ||
      !window.confirm("Hapus catatan absensi ini? Data yang dihapus tidak dapat dikembalikan.")
    ) {
      return;
    }

    setSaving(true);
    setError("");
    try {
      await onDelete(record.id);
      onClose();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : "Catatan absensi gagal dihapus.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      {/* Backdrop menjadi tombol tutup yang tetap dapat diakses pembaca layar. */}
      <button
        type="button"
        className="absolute inset-0 bg-slate-950/40"
        onClick={onClose}
        aria-label="Tutup edit catatan absensi"
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendance-edit-title"
        className="relative w-full max-w-lg space-y-4 rounded-xl bg-white p-5 shadow-xl"
      >
        <h2 id="attendance-edit-title" className="text-lg font-bold">
          Edit Catatan Absensi
        </h2>
        {error && (
          <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {/* Daftar pegawai berasal dari data induk; yang disimpan adalah ID pegawainya. */}
        <label className="block text-sm font-medium">
          Pegawai
          <select
            value={employeeId}
            disabled={saving}
            onChange={(event) => setEmployeeId(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
          >
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name} · {employee.id}
              </option>
            ))}
          </select>
        </label>
        {/* Kategori hanya wajib untuk terminal produksi yang memakai absensi berbasis peran. */}
        {usesAttendanceRole(record.productionTypeId) && (
          <label className="block text-sm font-medium">
            Kategori absensi
            <select
              value={attendanceRole}
              disabled={saving}
              onChange={(event) => {
                const selectedRole = attendanceRoleOptions.find(
                  (option) => option.value === event.target.value,
                );
                setAttendanceRole(selectedRole?.value ?? "");
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
            >
              <option value="">Pilih kategori</option>
              {attendanceRoleOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {isStaffAttendance && (
          <>
            <label className="block text-sm font-medium">
              Status kehadiran
              <select
                value={attendanceStatus}
                disabled={saving}
                onChange={(event) => {
                  const selectedStatus = attendanceStatusOptions.find(
                    (option) => option.value === event.target.value,
                  );
                  if (selectedStatus) setAttendanceStatus(selectedStatus.value);
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
              >
                {attendanceStatusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              Keterangan
              <textarea
                value={notes}
                maxLength={1000}
                rows={3}
                disabled={saving}
                onChange={(event) => setNotes(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              />
            </label>
          </>
        )}
        <label className="block text-sm font-medium">
          Tanggal kerja
          <input
            type="date"
            required
            disabled={saving}
            value={workDate}
            onChange={(event) => setWorkDate(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
          />
        </label>
        {/* Tanggal dan waktu dipisah agar tanggal kerja bisa dikoreksi tanpa mengubah tanggal scan otomatis. */}
        <label className="block text-sm font-medium">
          Waktu scan
          <input
            type="datetime-local"
            required
            disabled={saving}
            value={scannedAt}
            onChange={(event) => setScannedAt(event.target.value)}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
          />
        </label>
        <div className="flex flex-col-reverse justify-between gap-2 sm:flex-row">
          {/* Hapus berada terpisah dari simpan dan selalu meminta konfirmasi. */}
          <button
            type="button"
            disabled={saving}
            onClick={() => void remove()}
            className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
          >
            {saving ? "Memproses..." : "Hapus"}
          </button>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void save()}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {saving ? "Menyimpan..." : "Simpan"}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
