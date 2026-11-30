"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import {
  attendanceStatusOptions,
  attendanceRoleOptions,
  usesAttendanceRole,
  type AttendanceStatus,
  type AttendanceRecord,
  type AttendanceRole,
  type Employee,
} from "@/types/operations";
import { Alert, Button, controlBaseClass, FieldLabel, Modal } from "@/components/ui";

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
  const [employeeId, setEmployeeId] = useState(record.employeeId);
  const [workDate, setWorkDate] = useState(record.workDate);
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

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

  const remove = async () => {
    if (
      saving ||
      !window.confirm(
        "Hapus catatan absensi ini? Data yang dihapus tidak dapat dikembalikan.",
      )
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
    <Modal
      open
      onClose={onClose}
      title="Edit Catatan Absensi"
      subtitle="Ubah detail kehadiran yang belum ditinjau atau hapus catatan."
      size="md"
      zIndexClass="z-[70]"
      closeLabel="Tutup edit catatan absensi"
      footer={
        <div className="flex flex-col-reverse justify-between gap-2 sm:flex-row">
          <Button
            variant="danger-outline"
            size="md"
            disabled={saving}
            onClick={() => void remove()}
          >
            <Trash2 size={15} />
            {saving ? "Memproses..." : "Hapus"}
          </Button>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="md"
              disabled={saving}
              onClick={onClose}
            >
              Batal
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={saving}
              onClick={() => void save()}
            >
              {saving ? "Menyimpan..." : "Simpan Perubahan"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}

        <FieldLabel label="Pegawai" required>
          <select
            value={employeeId}
            disabled={saving}
            onChange={(event) => setEmployeeId(event.target.value)}
            className={`${controlBaseClass} min-h-10`}
          >
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name} · {employee.id}
              </option>
            ))}
          </select>
        </FieldLabel>

        {usesAttendanceRole(record.productionTypeId) && (
          <FieldLabel label="Kategori absensi" required>
            <select
              value={attendanceRole}
              disabled={saving}
              onChange={(event) => {
                const selectedRole = attendanceRoleOptions.find(
                  (option) => option.value === event.target.value,
                );
                setAttendanceRole(selectedRole?.value ?? "");
              }}
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="">Pilih kategori</option>
              {attendanceRoleOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </FieldLabel>
        )}

        {isStaffAttendance && (
          <>
            <FieldLabel label="Status kehadiran" required>
              <select
                value={attendanceStatus}
                disabled={saving}
                onChange={(event) => {
                  const selectedStatus = attendanceStatusOptions.find(
                    (option) => option.value === event.target.value,
                  );
                  if (selectedStatus) setAttendanceStatus(selectedStatus.value);
                }}
                className={`${controlBaseClass} min-h-10`}
              >
                {attendanceStatusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Keterangan">
              <textarea
                value={notes}
                maxLength={1000}
                rows={3}
                disabled={saving}
                onChange={(event) => setNotes(event.target.value)}
                className={controlBaseClass}
              />
            </FieldLabel>
          </>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <FieldLabel label="Tanggal kerja" required>
            <input
              type="date"
              required
              disabled={saving}
              value={workDate}
              onChange={(event) => setWorkDate(event.target.value)}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>
          <FieldLabel label="Waktu scan" required>
            <input
              type="datetime-local"
              required
              disabled={saving}
              value={scannedAt}
              onChange={(event) => setScannedAt(event.target.value)}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>
        </div>
      </div>
    </Modal>
  );
}
