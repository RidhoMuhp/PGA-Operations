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
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  FieldLabel,
} from "@/components/ui";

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
          (employee) => getStaffAttendanceDivision(employee.role) === divisionId,
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.employees, divisionId],
  );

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
      const employee = eligibleEmployees.find(
        (item) => item.id === record.employeeId,
      );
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
    <Card>
      <CardHeader
        title={`Form Absen ${divisionLabels[divisionId]}`}
        description="Catat hadir, izin, sakit, atau alpa. Setiap pegawai hanya dapat dicatat satu kali per tanggal."
      />
      <CardContent className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3">
          <FieldLabel label="Pegawai" required>
            <select
              required
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
              disabled={!ready || saving || !eligibleEmployees.length}
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="">
                {eligibleEmployees.length
                  ? "Pilih pegawai"
                  : "Tidak ada pegawai untuk divisi ini"}
              </option>
              {eligibleEmployees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.name} · {employee.id}
                </option>
              ))}
            </select>
          </FieldLabel>

          <FieldLabel label="Tanggal kerja" required>
            <input
              type="date"
              required
              value={workDate}
              onChange={(event) => setWorkDate(event.target.value)}
              disabled={saving}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>

          <FieldLabel label="Status kehadiran" required>
            <select
              value={attendanceStatus}
              onChange={(event) => {
                const selectedStatus = attendanceStatusOptions.find(
                  (option) => option.value === event.target.value,
                );
                if (selectedStatus) setAttendanceStatus(selectedStatus.value);
              }}
              disabled={saving}
              className={`${controlBaseClass} min-h-10`}
            >
              {attendanceStatusOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </FieldLabel>

          <FieldLabel label="Keterangan" className="sm:col-span-3">
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1000}
              rows={2}
              disabled={saving}
              placeholder="Opsional"
              className={controlBaseClass}
            />
          </FieldLabel>

          <div className="flex justify-end sm:col-span-3">
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={!ready || saving || !eligibleEmployees.length}
            >
              {saving ? "Menyimpan..." : "Simpan Absensi"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
