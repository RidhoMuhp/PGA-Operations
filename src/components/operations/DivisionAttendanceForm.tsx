"use client";

import { useMemo, useState } from "react";
import { CheckCheck, CheckCircle2 } from "lucide-react";
import {
  attendanceStatusOptions,
  type AttendanceRecord,
  type AttendanceStatus,
  type StaffAttendanceDivision,
} from "@/types/operations";
import { getLocalDateString } from "@/data/mockOperations";
import { getStaffAttendanceDivision } from "@/lib/attendance";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
} from "@/components/ui";

const divisionLabels: Record<StaffAttendanceDivision, string> = {
  warehouse: "Staf Gudang",
  cleaning: "Petugas Kebersihan",
};

const statusButtonStyles: Record<AttendanceStatus, string> = {
  present:
    "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-400 hover:bg-emerald-100",
  permission:
    "border-blue-200 bg-blue-50 text-blue-800 hover:border-blue-400 hover:bg-blue-100",
  sick: "border-amber-200 bg-amber-50 text-amber-800 hover:border-amber-400 hover:bg-amber-100",
  absent:
    "border-red-200 bg-red-50 text-red-800 hover:border-red-400 hover:bg-red-100",
};

/** Form absensi cepat 1-klik untuk seluruh pegawai divisi yang belum tercatat pada tanggal terpilih. */
export default function DivisionAttendanceForm({
  divisionId,
  onSaved,
}: {
  divisionId: StaffAttendanceDivision;
  onSaved?: (record: AttendanceRecord) => void;
}) {
  const { data, ready, createManualAttendance } = useOperations();
  const [workDate, setWorkDate] = useState(getLocalDateString);
  const [notesByEmployee, setNotesByEmployee] = useState<Record<string, string>>(
    {},
  );
  const [savingEmployeeId, setSavingEmployeeId] = useState<string>("");
  const [bulkSaving, setBulkSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const eligibleEmployees = useMemo(
    () =>
      data.employees
        .filter(
          (employee) =>
            !employee.isTestRecord &&
            getStaffAttendanceDivision(employee.role) === divisionId,
        )
        .sort((a, b) => a.name.localeCompare(b.name, "id-ID")),
    [data.employees, divisionId],
  );

  const recordedEmployeeIds = useMemo(
    () =>
      new Set(
        data.attendance
          .filter(
            (record) =>
              record.divisionId === divisionId && record.workDate === workDate,
          )
          .map((record) => record.employeeId),
      ),
    [data.attendance, divisionId, workDate],
  );

  const unrecordedEmployees = useMemo(
    () =>
      eligibleEmployees.filter(
        (employee) => !recordedEmployeeIds.has(employee.id),
      ),
    [eligibleEmployees, recordedEmployeeIds],
  );

  const recordSingle = async (
    employeeId: string,
    employeeName: string,
    attendanceStatus: AttendanceStatus,
  ) => {
    if (!workDate || savingEmployeeId || bulkSaving) return;
    setSavingEmployeeId(employeeId);
    setError("");
    setSuccess("");
    try {
      const noteText = (notesByEmployee[employeeId] ?? "").trim();
      const record = await createManualAttendance({
        employeeId,
        divisionId,
        workDate,
        attendanceStatus,
        ...(noteText ? { notes: noteText } : {}),
      });
      setNotesByEmployee((current) => {
        const next = { ...current };
        delete next[employeeId];
        return next;
      });
      const label =
        attendanceStatusOptions.find((o) => o.value === attendanceStatus)
          ?.label ?? attendanceStatus;
      setSuccess(`${employeeName} tercatat ${label} untuk ${workDate}.`);
      onSaved?.(record);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Absensi gagal disimpan. Silakan coba kembali.",
      );
    } finally {
      setSavingEmployeeId("");
    }
  };

  const markAllPresent = async () => {
    if (!workDate || bulkSaving || savingEmployeeId || !unrecordedEmployees.length) {
      return;
    }
    setBulkSaving(true);
    setError("");
    setSuccess("");
    let savedCount = 0;
    let lastRecord: AttendanceRecord | null = null;
    try {
      for (const employee of unrecordedEmployees) {
        const noteText = (notesByEmployee[employee.id] ?? "").trim();
        lastRecord = await createManualAttendance({
          employeeId: employee.id,
          divisionId,
          workDate,
          attendanceStatus: "present",
          ...(noteText ? { notes: noteText } : {}),
        });
        savedCount += 1;
      }
      setNotesByEmployee({});
      setSuccess(
        `${savedCount} pegawai ${divisionLabels[divisionId]} berhasil dicatat Hadir untuk ${workDate}.`,
      );
      if (lastRecord) onSaved?.(lastRecord);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? `${savedCount} pegawai tersimpan, lalu gagal: ${submitError.message}`
          : "Sebagian absensi gagal disimpan. Silakan coba kembali.",
      );
    } finally {
      setBulkSaving(false);
    }
  };

  const recordedCount = eligibleEmployees.length - unrecordedEmployees.length;

  return (
    <Card>
      <CardHeader
        title={`Absensi Cepat ${divisionLabels[divisionId]}`}
        description="Klik status langsung pada setiap pegawai yang belum absen, atau gunakan Tandai Semua Hadir."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {ready && (
              <Badge
                tone={unrecordedEmployees.length === 0 ? "success" : "warning"}
                dot
              >
                {recordedCount} / {eligibleEmployees.length} tercatat
              </Badge>
            )}
            {unrecordedEmployees.length > 0 && (
              <Button
                type="button"
                variant="success"
                size="sm"
                disabled={!ready || bulkSaving || Boolean(savingEmployeeId)}
                onClick={() => void markAllPresent()}
              >
                <CheckCheck size={15} />
                {bulkSaving
                  ? "Menyimpan semua..."
                  : `Tandai Semua Hadir (${unrecordedEmployees.length})`}
              </Button>
            )}
          </div>
        }
      />

      <CardContent className="space-y-4">
        <div className="max-w-xs">
          <FieldLabel label="Tanggal kerja" required>
            <input
              type="date"
              required
              value={workDate}
              onChange={(event) => {
                setWorkDate(event.target.value);
                setError("");
                setSuccess("");
              }}
              disabled={bulkSaving || Boolean(savingEmployeeId)}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>
        </div>

        {error && <Alert tone="danger">{error}</Alert>}
        {success && <Alert tone="success">{success}</Alert>}

        {!ready ? (
          <p className="text-sm text-slate-500">Memuat daftar pegawai...</p>
        ) : eligibleEmployees.length === 0 ? (
          <Alert tone="info">
            Belum ada pegawai terdaftar untuk divisi {divisionLabels[divisionId]}.
          </Alert>
        ) : unrecordedEmployees.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900">
            <CheckCircle2 size={18} className="shrink-0 text-emerald-700" />
            <span>
              Seluruh <strong>{eligibleEmployees.length}</strong> pegawai{" "}
              {divisionLabels[divisionId]} sudah tercatat absensinya pada{" "}
              <span className="tabular font-semibold">{workDate}</span>.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {unrecordedEmployees.map((employee) => {
              const rowBusy = bulkSaving || savingEmployeeId === employee.id;
              return (
                <div
                  key={employee.id}
                  className="flex flex-col gap-2.5 px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900">
                      {employee.name}
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {employee.id} · {employee.role}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      maxLength={250}
                      value={notesByEmployee[employee.id] ?? ""}
                      onChange={(event) =>
                        setNotesByEmployee((current) => ({
                          ...current,
                          [employee.id]: event.target.value,
                        }))
                      }
                      disabled={rowBusy}
                      placeholder="Keterangan (opsional)"
                      aria-label={`Keterangan absensi ${employee.name}`}
                      className={`${controlCompactClass} min-h-9 sm:w-52`}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {attendanceStatusOptions.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          disabled={rowBusy || Boolean(savingEmployeeId)}
                          onClick={() =>
                            void recordSingle(
                              employee.id,
                              employee.name,
                              option.value,
                            )
                          }
                          className={`inline-flex min-h-9 cursor-pointer items-center rounded-lg border px-3 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${statusButtonStyles[option.value]}`}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
