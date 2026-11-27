"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  attendanceStatusOptions,
  type AttendanceStatus,
  type StaffAttendanceDivision,
} from "@/types/operations";
import { getLocalDateString } from "@/data/mockOperations";
import { getStaffAttendanceDivision } from "@/lib/attendance";
import { useOperations } from "@/components/operations/OperationsProvider";
import type { AttendanceRecord } from "@/types/operations";

const divisionLabels: Record<StaffAttendanceDivision, string> = {
  warehouse: "Staf Gudang",
  cleaning: "Petugas Kebersihan",
};

/** Form manual harian yang hanya menampilkan pegawai sesuai divisi absensinya. */
export default function DivisionAttendanceForm({
  divisionId,
  onSaved,
}: {
  divisionId: StaffAttendanceDivision;
  onSaved?: (record: AttendanceRecord) => void;
}) {
  const { data, ready, createManualAttendance } = useOperations();
  const [employeeId, setEmployeeId] = useState("");
  const [workDate, setWorkDate] = useState(getLocalDateString);
  const [attendanceStatus, setAttendanceStatus] =
    useState<AttendanceStatus>("present");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const eligibleEmployees = useMemo(
    () =>
      data.employees
        .filter(
          (employee) =>
            getStaffAttendanceDivision(employee.role) === divisionId,
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.employees, divisionId],
  );

  /** Mengirim status kehadiran satu pegawai untuk satu tanggal kerja. */
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!employeeId || !workDate) {
      setError("Pegawai dan tanggal kerja wajib dipilih.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const record = await createManualAttendance({
        employeeId,
        divisionId,
        workDate,
        attendanceStatus,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      const employee = eligibleEmployees.find((item) => item.id === record.employeeId);
      setSuccess(
        `Absensi ${employee?.name ?? "pegawai"} berhasil dicatat untuk ${workDate}.`,
      );
      onSaved?.(record);
      setEmployeeId("");
      setAttendanceStatus("present");
      setNotes("");
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Absensi gagal disimpan. Silakan coba kembali.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4">
        <h3 className="font-bold text-slate-900">
          Form Absen {divisionLabels[divisionId]}
        </h3>
        <p className="mt-1 text-sm text-slate-500">
          Catat hadir, izin, sakit, atau alpa. Setiap pegawai hanya dapat dicatat
          satu kali per tanggal.
        </p>
      </div>
      {error && (
        <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {success && (
        <p role="status" className="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800">
          {success}
        </p>
      )}
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-semibold text-slate-700">
          Pegawai *
          <select
            required
            value={employeeId}
            onChange={(event) => setEmployeeId(event.target.value)}
            disabled={!ready || saving || !eligibleEmployees.length}
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-normal"
          >
            <option value="">
              {eligibleEmployees.length ? "Pilih pegawai" : "Tidak ada pegawai untuk divisi ini"}
            </option>
            {eligibleEmployees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name} · {employee.id}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Tanggal kerja *
          <input
            type="date"
            required
            value={workDate}
            onChange={(event) => setWorkDate(event.target.value)}
            disabled={saving}
            className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
          />
        </label>
        <label className="text-sm font-semibold text-slate-700">
          Status kehadiran *
          <select
            value={attendanceStatus}
            onChange={(event) => {
              const selectedStatus = attendanceStatusOptions.find(
                (option) => option.value === event.target.value,
              );
              if (selectedStatus) setAttendanceStatus(selectedStatus.value);
            }}
            disabled={saving}
            className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-normal"
          >
            {attendanceStatusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
          Keterangan
          <textarea
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={1000}
            rows={3}
            disabled={saving}
            placeholder="Opsional"
            className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
          />
        </label>
        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={!ready || saving || !eligibleEmployees.length}
            className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "Simpan Absensi"}
          </button>
        </div>
      </form>
    </section>
  );
}
