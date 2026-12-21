"use client";

import { useMemo, useState } from "react";
import { Plus, UserPlus } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  Alert,
  Button,
  controlBaseClass,
  FieldLabel,
  Modal,
  SearchInput,
} from "@/components/ui";
import {
  GENERAL_ATTENDANCE_TERMINAL_ID,
  getLocalDateString,
  isGeneralAttendanceTerminal,
  isOperationalWorkUnitTerminal,
  productionTypes,
} from "@/data/mockOperations";
import {
  calculateEffectiveWorkDurationMinutes,
  formatWorkDuration,
  workMachineOptionsForRole,
} from "@/lib/attendance";
import {
  activeAttendanceRoleOptions,
  usesAttendanceRole,
  type AttendanceRecord,
  type AttendanceRole,
  type AttendanceTerminal,
} from "@/types/operations";

function buildLocalIso(workDate: string, clock: string): string | null {
  if (!workDate || !clock) return null;
  const parsed = new Date(`${workDate}T${clock}:00`);
  if (Number.isNaN(parsed.valueOf())) return null;
  return parsed.toISOString();
}

function getTerminalDisplayLabel(terminal: AttendanceTerminal): string {
  if (isGeneralAttendanceTerminal(terminal)) {
    return "Absensi Awal — Seluruh Pegawai (AWAL)";
  }
  if (terminal.productionTypeId) {
    const lineName =
      productionTypes.find((type) => type.id === terminal.productionTypeId)
        ?.name ?? terminal.location;
    return lineName;
  }
  return terminal.location;
}

/**
 * Developer-only modal for inserting manual attendance records into any
 * registered terminal (Absensi Awal, Lini Produksi, Pekerjaan Lainnya, Gudang, Kebersihan)
 * with custom work date, check-in time, and optional check-out time.
 */
export default function DevManualAttendanceModal({
  open,
  onClose,
  defaultTerminalId,
  defaultWorkDate,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  defaultTerminalId?: string;
  defaultWorkDate?: string;
  onSaved?: (record: AttendanceRecord) => void;
}) {
  const { data, createDevManualAttendance } = useOperations();

  const availableTerminals = useMemo(() => {
    const general = data.terminals.filter((t) => isGeneralAttendanceTerminal(t));
    const production = data.terminals.filter(
      (t) => t.divisionId === "production" && t.productionTypeId !== "maizena",
    );
    const workUnits = data.terminals.filter((t) =>
      isOperationalWorkUnitTerminal(t),
    );
    const staffDivs = data.terminals.filter(
      (t) => t.divisionId === "warehouse" || t.divisionId === "cleaning",
    );
    return { general, production, workUnits, staffDivs };
  }, [data.terminals]);

  const fallbackTerminalId = useMemo(() => {
    if (
      defaultTerminalId &&
      data.terminals.some((t) => t.id === defaultTerminalId)
    ) {
      return defaultTerminalId;
    }
    return (
      data.terminals.find((t) => t.id === GENERAL_ATTENDANCE_TERMINAL_ID)?.id ??
      data.terminals[0]?.id ??
      ""
    );
  }, [data.terminals, defaultTerminalId]);

  const [employeeSearch, setEmployeeSearch] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [terminalId, setTerminalId] = useState("");
  const [attendanceRole, setAttendanceRole] = useState<AttendanceRole | "">(
    "packing",
  );
  const [workMachine, setWorkMachine] = useState("");
  const [workDate, setWorkDate] = useState(
    () => defaultWorkDate || getLocalDateString(),
  );
  const [checkInTime, setCheckInTime] = useState("08:00");
  const [checkOutTime, setCheckOutTime] = useState("");
  const [notes, setNotes] = useState("Input manual Dev");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const effectiveTerminalId = terminalId || fallbackTerminalId;
  const activeTerminal = useMemo(
    () => data.terminals.find((t) => t.id === effectiveTerminalId) ?? null,
    [data.terminals, effectiveTerminalId],
  );
  const needsProductionRole = Boolean(
    activeTerminal && usesAttendanceRole(activeTerminal.productionTypeId),
  );
  const isWorkUnitTerminal = Boolean(
    activeTerminal &&
      (activeTerminal.divisionId === "production" ||
        (activeTerminal.divisionId === "operations" &&
          !isGeneralAttendanceTerminal(activeTerminal))),
  );

  const morningEmployeeIdsForDate = useMemo(() => {
    const ids = new Set<string>();
    for (const record of data.attendance) {
      if (record.workDate !== workDate) continue;
      if (
        record.terminalId === GENERAL_ATTENDANCE_TERMINAL_ID ||
        (record.divisionId === "operations" && !record.terminalId)
      ) {
        ids.add(record.employeeId);
      }
    }
    return ids;
  }, [data.attendance, workDate]);

  const filteredEmployees = useMemo(() => {
    const q = employeeSearch.trim().toLocaleLowerCase();
    const list = [...data.employees].sort((a, b) =>
      a.name.localeCompare(b.name, "id-ID"),
    );
    if (!q) return list;
    return list.filter(
      (emp) =>
        emp.name.toLocaleLowerCase().includes(q) ||
        emp.id.toLocaleLowerCase().includes(q) ||
        emp.barcode.toLocaleLowerCase().includes(q) ||
        emp.role.toLocaleLowerCase().includes(q),
    );
  }, [data.employees, employeeSearch]);

  const effectiveEmployeeId =
    employeeId && filteredEmployees.some((e) => e.id === employeeId)
      ? employeeId
      : (filteredEmployees[0]?.id ?? "");

  const effectiveEmployeeName =
    data.employees.find((e) => e.id === effectiveEmployeeId)?.name ??
    effectiveEmployeeId;
  const missingMorningAttendance =
    isWorkUnitTerminal &&
    Boolean(effectiveEmployeeId) &&
    !morningEmployeeIdsForDate.has(effectiveEmployeeId);

  const previewDuration = useMemo(() => {
    if (!workDate || !checkInTime || !checkOutTime || !activeTerminal) {
      return null;
    }
    const checkInIso = buildLocalIso(workDate, checkInTime);
    const checkOutIso = buildLocalIso(workDate, checkOutTime);
    if (!checkInIso || !checkOutIso) return null;
    return calculateEffectiveWorkDurationMinutes(checkInIso, checkOutIso, {
      terminalId: activeTerminal.id,
      workDate,
    });
  }, [activeTerminal, checkInTime, checkOutTime, workDate]);

  async function handleSave(keepOpen: boolean) {
    setError("");
    setSuccessMessage("");

    if (!effectiveEmployeeId) {
      setError("Pilih pegawai terlebih dahulu.");
      return;
    }
    if (!effectiveTerminalId || !activeTerminal) {
      setError("Pilih posisi / terminal absensi terlebih dahulu.");
      return;
    }
    if (!workDate || !checkInTime) {
      setError("Tanggal kerja dan jam masuk wajib diisi.");
      return;
    }
    if (needsProductionRole && !attendanceRole) {
      setError(
        "Pilih kategori pekerjaan (Staf Produksi / Operator Mesin / Teknisi) untuk lini produksi.",
      );
      return;
    }
    if (missingMorningAttendance) {
      setError(
        `${effectiveEmployeeName} belum tercatat Absensi Awal pada tanggal ${workDate}. Catat Absensi Awal terlebih dahulu sebelum Absen Produksi.`,
      );
      return;
    }

    const checkInIso = buildLocalIso(workDate, checkInTime);
    if (!checkInIso) {
      setError("Format jam masuk tidak valid.");
      return;
    }

    let checkOutIso: string | null = null;
    if (checkOutTime.trim()) {
      checkOutIso = buildLocalIso(workDate, checkOutTime);
      if (!checkOutIso) {
        setError("Format jam pulang tidak valid.");
        return;
      }
      const duration = calculateEffectiveWorkDurationMinutes(
        checkInIso,
        checkOutIso,
        { terminalId: activeTerminal.id, workDate },
      );
      if (duration === null) {
        setError("Jam pulang tidak boleh lebih awal dari jam masuk.");
        return;
      }
    }

    setSaving(true);
    try {
      const saved = await createDevManualAttendance({
        employeeId: effectiveEmployeeId,
        terminalId: effectiveTerminalId,
        workDate,
        checkInAt: checkInIso,
        checkOutAt: checkOutIso,
        ...(needsProductionRole && attendanceRole ? { attendanceRole } : {}),
        ...(needsProductionRole && workMachine.trim()
          ? { workMachine: workMachine.trim() }
          : {}),
        notes: notes.trim() || undefined,
      });
      onSaved?.(saved);

      const empName =
        data.employees.find((e) => e.id === effectiveEmployeeId)?.name ??
        effectiveEmployeeId;

      if (keepOpen) {
        setSuccessMessage(
          `Absensi manual ${empName} (${workDate} · ${checkInTime}${checkOutTime ? `–${checkOutTime}` : ""}) tersimpan.`,
        );
      } else {
        onClose();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Absensi manual gagal disimpan.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Input Manual Absensi (Developer)"
      subtitle="Catat kehadiran masuk/pulang pegawai secara manual tanpa scan barcode (khusus Developer)."
      size="md"
      zIndexClass="z-[70]"
      closeLabel="Tutup input manual absensi"
      footer={
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            size="md"
            disabled={saving}
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            variant="secondary"
            size="md"
            disabled={saving || !effectiveEmployeeId || missingMorningAttendance}
            onClick={() => void handleSave(true)}
          >
            <Plus size={15} />
            {saving ? "Menyimpan..." : "Simpan & Tambah Lagi"}
          </Button>
          <Button
            variant="primary"
            size="md"
            disabled={saving || !effectiveEmployeeId || missingMorningAttendance}
            onClick={() => void handleSave(false)}
          >
            <UserPlus size={15} />
            {saving ? "Menyimpan..." : "Simpan & Tutup"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        {successMessage && <Alert tone="success">{successMessage}</Alert>}

        <div className="space-y-2">
          <SearchInput
            value={employeeSearch}
            onChange={(e) => setEmployeeSearch(e.target.value)}
            placeholder="Filter nama, ID, atau posisi pegawai..."
          />
          <FieldLabel label="Pegawai" required>
            <select
              value={effectiveEmployeeId}
              disabled={saving || filteredEmployees.length === 0}
              onChange={(e) => setEmployeeId(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            >
              {filteredEmployees.length === 0 ? (
                <option value="">Tidak ada pegawai sesuai pencarian</option>
              ) : (
                filteredEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} · {emp.id} ({emp.role})
                    {isWorkUnitTerminal
                      ? morningEmployeeIdsForDate.has(emp.id)
                        ? " — ✓ Sudah Absen Awal"
                        : " — Belum Absen Awal"
                      : ""}
                  </option>
                ))
              )}
            </select>
          </FieldLabel>
        </div>

        <FieldLabel label="Posisi / Terminal Absensi" required>
          <select
            value={effectiveTerminalId}
            disabled={saving}
            onChange={(e) => setTerminalId(e.target.value)}
            className={`${controlBaseClass} min-h-10`}
          >
            {availableTerminals.general.length > 0 && (
              <optgroup label="Absensi Awal">
                {availableTerminals.general.map((t) => (
                  <option key={t.id} value={t.id}>
                    {getTerminalDisplayLabel(t)}
                  </option>
                ))}
              </optgroup>
            )}
            {availableTerminals.production.length > 0 && (
              <optgroup label="Lini Produksi">
                {availableTerminals.production.map((t) => (
                  <option key={t.id} value={t.id}>
                    {getTerminalDisplayLabel(t)}
                  </option>
                ))}
              </optgroup>
            )}
            {availableTerminals.workUnits.length > 0 && (
              <optgroup label="Pekerjaan Lainnya">
                {availableTerminals.workUnits.map((t) => (
                  <option key={t.id} value={t.id}>
                    {getTerminalDisplayLabel(t)}
                  </option>
                ))}
              </optgroup>
            )}
            {availableTerminals.staffDivs.length > 0 && (
              <optgroup label="Divisi Lainnya">
                {availableTerminals.staffDivs.map((t) => (
                  <option key={t.id} value={t.id}>
                    {getTerminalDisplayLabel(t)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </FieldLabel>

        {missingMorningAttendance && (
          <Alert tone="warning" title="Wajib Absensi Awal Terlebih Dahulu">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs">
                <strong>{effectiveEmployeeName}</strong> belum melakukan Absensi
                Awal pada tanggal <strong>{workDate}</strong>. Catat Absensi Awal
                dulu sebelum masuk Absen Produksi.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => {
                  setTerminalId(GENERAL_ATTENDANCE_TERMINAL_ID);
                  setError("");
                }}
              >
                Pindah ke Absensi Awal
              </Button>
            </div>
          </Alert>
        )}

        {needsProductionRole && (
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel label="Kategori Pekerjaan Lini Produksi" required>
              <select
                value={attendanceRole}
                disabled={saving}
                onChange={(e) => {
                  const nextRole = e.target.value as AttendanceRole | "";
                  setAttendanceRole(nextRole);
                  setWorkMachine("");
                }}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="">Pilih kategori pekerjaan</option>
                {activeAttendanceRoleOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Mesin Kerja (Opsional)">
              <input
                list="dev-manual-work-machines"
                maxLength={40}
                value={workMachine}
                disabled={saving}
                onChange={(e) => setWorkMachine(e.target.value)}
                placeholder={
                  attendanceRole === "packing"
                    ? "Fleksibel (mis. MJ1)"
                    : "Fleksibel (mis. M1)"
                }
                className={`${controlBaseClass} min-h-10`}
              />
              <datalist id="dev-manual-work-machines">
                {workMachineOptionsForRole(attendanceRole).map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </datalist>
            </FieldLabel>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <FieldLabel label="Tanggal Kerja" required>
            <input
              type="date"
              required
              disabled={saving}
              value={workDate}
              onChange={(e) => setWorkDate(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>
          <FieldLabel label="Jam Masuk" required>
            <input
              type="time"
              required
              disabled={saving}
              value={checkInTime}
              onChange={(e) => setCheckInTime(e.target.value)}
              className={`${controlBaseClass} min-h-10 tabular`}
            />
          </FieldLabel>
          <FieldLabel label="Jam Pulang (Opsional)">
            <div className="flex items-center gap-1.5">
              <input
                type="time"
                disabled={saving}
                value={checkOutTime}
                onChange={(e) => setCheckOutTime(e.target.value)}
                className={`${controlBaseClass} min-h-10 tabular`}
              />
              {checkOutTime && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={saving}
                  onClick={() => setCheckOutTime("")}
                  title="Kosongkan jam pulang (belum check-out)"
                >
                  ×
                </Button>
              )}
            </div>
          </FieldLabel>
        </div>

        {checkOutTime && (
          <p className="tabular rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            Estimasi durasi kerja:{" "}
            <strong className="text-slate-900">
              {previewDuration !== null
                ? formatWorkDuration(previewDuration)
                : "Jam pulang harus >= jam masuk"}
            </strong>
          </p>
        )}

        <FieldLabel label="Catatan (Opsional)">
          <input
            type="text"
            maxLength={1000}
            disabled={saving}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Contoh: Input manual Dev"
            className={`${controlBaseClass} min-h-10`}
          />
        </FieldLabel>
      </div>
    </Modal>
  );
}
