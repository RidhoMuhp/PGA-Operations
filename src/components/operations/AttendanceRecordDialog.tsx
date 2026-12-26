"use client";

import { useMemo, useState } from "react";
import { ArrowRightLeft, Cog, Trash2 } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  GENERAL_ATTENDANCE_TERMINAL_ID,
  PALLET_MATERIAL_TERMINAL_ID,
  productionTypes,
} from "@/data/mockOperations";
import {
  activeAttendanceRoleOptions,
  attendanceRoleOptions,
  attendanceStatusOptions,
  usesAttendanceRole,
  type AttendanceRecord,
  type AttendanceRecordUpdatePayload,
  type AttendanceRole,
  type AttendanceStatus,
  type AttendanceTerminal,
  type Employee,
} from "@/types/operations";
import {
  calculateEffectiveWorkDurationMinutes,
  extractWorkMachineFromNotes,
  formatWorkDuration,
  getAttendanceCheckInAt,
  getOperationalTerminalLabel,
  getOperationalTerminalShortCode,
  getProductionLineShortCode,
  setWorkMachineInNotes,
  stripWorkMachineFromNotes,
  workMachineOptionsForRole,
} from "@/lib/attendance";
import {
  Alert,
  Badge,
  Button,
  controlBaseClass,
  FieldLabel,
  Modal,
} from "@/components/ui";

/** Mengubah waktu ISO tersimpan menjadi format lokal yang diterima input `datetime-local`. */
function toLocalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
}

function getTerminalLabel(terminal: AttendanceTerminal): string {
  if (terminal.productionTypeId) {
    const prod = productionTypes.find((p) => p.id === terminal.productionTypeId);
    const code = getProductionLineShortCode(terminal.productionTypeId);
    return `${prod?.name ?? terminal.location}${code ? ` (${code})` : ""}`;
  }
  const opLabel = getOperationalTerminalLabel(terminal.id);
  const code = getOperationalTerminalShortCode(terminal.id);
  return `${opLabel ?? terminal.location}${code ? ` (${code})` : ""}`;
}

type DialogTab = "edit" | "transfer";

/**
 * Dialog untuk mengedit catatan absensi (posisi, pekerjaan, mesin kerja, catatan perpindahan,
 * waktu masuk/pulang), mencatat perpindahan ke posisi baru, atau menghapus catatan yang belum dikunci.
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
    changes: AttendanceRecordUpdatePayload,
  ) => Promise<AttendanceRecord>;
  onDelete: (recordId: string) => Promise<void>;
}) {
  const { data } = useOperations();
  const isProductionAttendance =
    record.divisionId === "production" || record.divisionId === "operations";
  const isMorningTerminal = record.terminalId === GENERAL_ATTENDANCE_TERMINAL_ID;
  const canEditPositionAndTransfer =
    isProductionAttendance && !isMorningTerminal;
  const isStaffAttendance =
    record.divisionId === "warehouse" || record.divisionId === "cleaning";

  const [activeTab, setActiveTab] = useState<DialogTab>("edit");
  const [employeeId, setEmployeeId] = useState(record.employeeId);
  const [terminalId, setTerminalId] = useState(record.terminalId ?? "");
  const [workDate, setWorkDate] = useState(record.workDate);
  const [scannedAt, setScannedAt] = useState(() =>
    toLocalDateTime(getAttendanceCheckInAt(record)),
  );
  const [checkOutAt, setCheckOutAt] = useState(() =>
    record.checkOutAt ? toLocalDateTime(record.checkOutAt) : "",
  );
  const [attendanceRole, setAttendanceRole] = useState<AttendanceRole | "">(
    record.attendanceRole ?? "",
  );
  const [workMachine, setWorkMachine] = useState(
    () => extractWorkMachineFromNotes(record.notes) ?? "",
  );
  const [transferNotes, setTransferNotes] = useState(() =>
    stripWorkMachineFromNotes(record.notes),
  );
  const [attendanceStatus, setAttendanceStatus] = useState<AttendanceStatus>(
    record.attendanceStatus ?? "present",
  );
  const [notes, setNotes] = useState(record.notes ?? "");

  // Transfer-to-new-position state (Tab 2)
  const [destTerminalId, setDestTerminalId] = useState("");
  const [destRole, setDestRole] = useState<AttendanceRole | "">("packing");
  const [destMachine, setDestMachine] = useState("");
  const [transferAt, setTransferAt] = useState(() =>
    record.checkOutAt
      ? toLocalDateTime(record.checkOutAt)
      : toLocalDateTime(new Date().toISOString()),
  );
  const [destCheckOutAt, setDestCheckOutAt] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const workTerminals = useMemo(() => {
    const production: AttendanceTerminal[] = [];
    const others: AttendanceTerminal[] = [];
    for (const term of data.terminals) {
      if (term.id === GENERAL_ATTENDANCE_TERMINAL_ID) continue;
      if (term.divisionId === "production" && usesAttendanceRole(term.productionTypeId)) {
        production.push(term);
      } else if (
        term.divisionId === "operations" &&
        term.productionTypeId === null &&
        (term.id !== PALLET_MATERIAL_TERMINAL_ID ||
          term.id === record.terminalId)
      ) {
        others.push(term);
      }
    }
    return { production, others, all: [...production, ...others] };
  }, [data.terminals, record.terminalId]);

  const selectedTerminal = useMemo(
    () =>
      workTerminals.all.find((t) => t.id === terminalId) ??
      data.terminals.find((t) => t.id === terminalId) ??
      null,
    [data.terminals, terminalId, workTerminals.all],
  );
  const effectiveProductionTypeId =
    selectedTerminal?.productionTypeId ??
    (terminalId === record.terminalId ? record.productionTypeId : undefined);
  const selectedUsesRole = usesAttendanceRole(effectiveProductionTypeId);

  const selectedDestTerminal = useMemo(
    () => workTerminals.all.find((t) => t.id === destTerminalId) ?? null,
    [destTerminalId, workTerminals.all],
  );
  const destUsesRole = usesAttendanceRole(
    selectedDestTerminal?.productionTypeId,
  );

  const previewDuration =
    isProductionAttendance && scannedAt && checkOutAt
      ? calculateEffectiveWorkDurationMinutes(
          new Date(scannedAt).toISOString(),
          new Date(checkOutAt).toISOString(),
          { terminalId: terminalId || record.terminalId, workDate },
        )
      : null;

  const transferOriginPreviewDuration =
    canEditPositionAndTransfer && scannedAt && transferAt
      ? calculateEffectiveWorkDurationMinutes(
          new Date(scannedAt).toISOString(),
          new Date(transferAt).toISOString(),
          { terminalId: terminalId || record.terminalId, workDate },
        )
      : null;

  const saveEdit = async () => {
    if (!employeeId || !workDate || !scannedAt) {
      setError(
        isProductionAttendance
          ? "Pegawai, tanggal kerja, dan waktu masuk wajib diisi."
          : "Pegawai, tanggal kerja, dan waktu scan wajib diisi.",
      );
      return;
    }
    if (selectedUsesRole && !attendanceRole) {
      setError(
        "Pekerjaan produksi wajib dipilih untuk Lini Produksi ini.",
      );
      return;
    }

    const scannedAtIso = new Date(scannedAt).toISOString();
    let checkOutAtIso: string | null | undefined;
    if (isProductionAttendance) {
      if (checkOutAt) {
        checkOutAtIso = new Date(checkOutAt).toISOString();
        if (
          calculateEffectiveWorkDurationMinutes(scannedAtIso, checkOutAtIso, {
            terminalId: terminalId || record.terminalId,
            workDate,
          }) === null
        ) {
          setError("Waktu pulang tidak boleh lebih awal dari waktu masuk.");
          return;
        }
      } else {
        checkOutAtIso = null;
      }
    }

    setSaving(true);
    setError("");
    try {
      const combinedNotes = canEditPositionAndTransfer
        ? (setWorkMachineInNotes(
            transferNotes.trim() || null,
            workMachine,
          ) ?? "")
        : undefined;

      await onSave(record.id, {
        employeeId,
        workDate,
        scannedAt: scannedAtIso,
        ...(canEditPositionAndTransfer && terminalId ? { terminalId } : {}),
        ...(selectedUsesRole && attendanceRole ? { attendanceRole } : {}),
        ...(isStaffAttendance
          ? { attendanceStatus, notes: notes.trim() }
          : {}),
        ...(isProductionAttendance
          ? {
              checkOutAt: checkOutAtIso,
              ...(combinedNotes !== undefined ? { notes: combinedNotes } : {}),
            }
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

  const saveTransfer = async () => {
    if (!employeeId || !workDate || !scannedAt) {
      setError("Pegawai, tanggal kerja, dan waktu masuk asal wajib diisi.");
      return;
    }
    if (!destTerminalId) {
      setError("Pilih posisi tujuan perpindahan terlebih dahulu.");
      return;
    }
    if (destUsesRole && !destRole) {
      setError("Pilih pekerjaan produksi pada posisi tujuan.");
      return;
    }
    if (!transferAt) {
      setError("Waktu perpindahan wajib diisi.");
      return;
    }

    const scannedAtIso = new Date(scannedAt).toISOString();
    const transferAtIso = new Date(transferAt).toISOString();
    if (
      calculateEffectiveWorkDurationMinutes(scannedAtIso, transferAtIso, {
        terminalId: terminalId || record.terminalId,
        workDate,
      }) === null
    ) {
      setError("Waktu pindah tidak boleh lebih awal dari waktu masuk asal.");
      return;
    }

    let destCheckOutIso: string | null = null;
    if (destCheckOutAt) {
      destCheckOutIso = new Date(destCheckOutAt).toISOString();
      if (
        calculateEffectiveWorkDurationMinutes(transferAtIso, destCheckOutIso, {
          terminalId: destTerminalId,
          workDate,
        }) === null
      ) {
        setError(
          "Waktu pulang posisi tujuan tidak boleh lebih awal dari waktu pindah.",
        );
        return;
      }
    }

    setSaving(true);
    setError("");
    try {
      const originNotes =
        setWorkMachineInNotes(transferNotes.trim() || null, workMachine) ?? "";
      await onSave(record.id, {
        employeeId,
        workDate,
        scannedAt: scannedAtIso,
        ...(terminalId ? { terminalId } : {}),
        ...(selectedUsesRole && attendanceRole ? { attendanceRole } : {}),
        notes: originNotes,
        transferTo: {
          terminalId: destTerminalId,
          ...(destUsesRole && destRole ? { attendanceRole: destRole } : {}),
          ...(destMachine.trim() ? { workMachine: destMachine.trim() } : {}),
          transferAt: transferAtIso,
          checkOutAt: destCheckOutIso,
        },
      });
      onClose();
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Perpindahan posisi gagal disimpan.",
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

  const originSummaryLabel = selectedTerminal
    ? getTerminalLabel(selectedTerminal)
    : (record.terminalId ?? "Posisi saat ini");

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit Catatan Absensi"
      subtitle="Ubah posisi kerja, mesin kerja, catatan perpindahan, atau catat perpindahan ke posisi baru."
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
              onClick={() =>
                void (activeTab === "transfer" ? saveTransfer() : saveEdit())
              }
            >
              {saving
                ? "Menyimpan..."
                : activeTab === "transfer"
                  ? "Simpan Perpindahan"
                  : "Simpan Perubahan"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}

        {canEditPositionAndTransfer && (
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab("edit");
                setError("");
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "edit"
                  ? "bg-white text-brand-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Cog size={14} />
              Edit Posisi &amp; Mesin
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab("transfer");
                setError("");
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "transfer"
                  ? "bg-white text-brand-700 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ArrowRightLeft size={14} />
              Pindahkan Posisi
            </button>
          </div>
        )}

        {activeTab === "edit" ? (
          <>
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

            {canEditPositionAndTransfer && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Posisi, Perpindahan &amp; Mesin Kerja
                  </p>
                  {workMachine.trim() && (
                    <Badge tone="brand">{workMachine.trim()}</Badge>
                  )}
                </div>

                <FieldLabel label="Posisi / Unit Kerja" required>
                  <select
                    value={terminalId}
                    disabled={saving}
                    onChange={(event) => {
                      const nextId = event.target.value;
                      setTerminalId(nextId);
                      const nextTerm = workTerminals.all.find(
                        (t) => t.id === nextId,
                      );
                      if (nextTerm && usesAttendanceRole(nextTerm.productionTypeId)) {
                        if (!attendanceRole) setAttendanceRole("packing");
                      } else {
                        setAttendanceRole("");
                      }
                    }}
                    className={`${controlBaseClass} min-h-10 bg-white`}
                  >
                    {!workTerminals.all.some((t) => t.id === terminalId) &&
                      terminalId && (
                        <option value={terminalId}>{terminalId}</option>
                      )}
                    {workTerminals.production.length > 0 && (
                      <optgroup label="Lini Produksi">
                        {workTerminals.production.map((term) => (
                          <option key={term.id} value={term.id}>
                            {getTerminalLabel(term)}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {workTerminals.others.length > 0 && (
                      <optgroup label="Pekerjaan Lainnya">
                        {workTerminals.others.map((term) => (
                          <option key={term.id} value={term.id}>
                            {getTerminalLabel(term)}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </FieldLabel>

                <div className="grid gap-3 sm:grid-cols-2">
                  {selectedUsesRole && (
                    <FieldLabel label="Pekerjaan Produksi" required>
                      <select
                        value={attendanceRole}
                        disabled={saving}
                        onChange={(event) => {
                          const selectedRole = attendanceRoleOptions.find(
                            (option) => option.value === event.target.value,
                          );
                          setAttendanceRole(selectedRole?.value ?? "");
                        }}
                        className={`${controlBaseClass} min-h-10 bg-white`}
                      >
                        <option value="">Pilih pekerjaan</option>
                        {(record.attendanceRole === "production_staff"
                          ? attendanceRoleOptions
                          : activeAttendanceRoleOptions
                        ).map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </FieldLabel>
                  )}

                  <FieldLabel
                    label="Mesin Kerja (Opsional)"
                    className={selectedUsesRole ? "" : "sm:col-span-2"}
                  >
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Pilih preset mesin kerja"
                        value={
                          workMachineOptionsForRole(attendanceRole).some(
                            (opt) => opt.value === workMachine,
                          )
                            ? workMachine
                            : ""
                        }
                        disabled={saving}
                        onChange={(event) => setWorkMachine(event.target.value)}
                        className={`${controlBaseClass} min-h-10 w-28 bg-white text-xs`}
                      >
                        <option value="">Pilih...</option>
                        {workMachineOptionsForRole(attendanceRole).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.value}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        maxLength={40}
                        value={workMachine}
                        disabled={saving}
                        onChange={(event) => setWorkMachine(event.target.value)}
                        placeholder={
                          attendanceRole === "packing"
                            ? "MJ1–MJ13 / ketik"
                            : "M1–M13 / ketik"
                        }
                        className={`${controlBaseClass} min-h-10 flex-1 bg-white`}
                      />
                    </div>
                  </FieldLabel>
                </div>

                <FieldLabel
                  label="Catatan Perpindahan (Opsional)"
                  hint="Contoh: Dari Absensi Awal, Pindah dari TP-1K, Pindah ke KBR. Tag mesin dikelola otomatis."
                >
                  <input
                    type="text"
                    maxLength={800}
                    value={transferNotes}
                    disabled={saving}
                    onChange={(event) => setTransferNotes(event.target.value)}
                    placeholder="Kosongkan atau isi keterangan perpindahan..."
                    className={`${controlBaseClass} min-h-10 bg-white`}
                  />
                </FieldLabel>
              </div>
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
              <FieldLabel
                label={isProductionAttendance ? "Waktu masuk" : "Waktu scan"}
                required
              >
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

            {isProductionAttendance && (
              <div className="space-y-2">
                <div className="flex items-end gap-2">
                  <FieldLabel
                    label="Waktu pulang (opsional)"
                    hint="Kosongkan jika pekerja belum melakukan Check Out (Belum Lengkap)."
                    className="flex-1"
                  >
                    <input
                      type="datetime-local"
                      disabled={saving}
                      value={checkOutAt}
                      onChange={(event) => setCheckOutAt(event.target.value)}
                      className={`${controlBaseClass} min-h-10`}
                    />
                  </FieldLabel>
                  {checkOutAt && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      onClick={() => setCheckOutAt("")}
                      className="mb-6"
                    >
                      Kosongkan
                    </Button>
                  )}
                </div>
                {checkOutAt && (
                  <p className="tabular rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    Estimasi durasi kerja:{" "}
                    <strong className="text-slate-900">
                      {previewDuration !== null
                        ? formatWorkDuration(previewDuration)
                        : "Waktu pulang harus >= waktu masuk"}
                    </strong>
                  </p>
                )}
              </div>
            )}
          </>
        ) : (
          /* TAB 2: CATAT PERPINDAHAN POSISI */
          <div className="space-y-3.5">
            <div className="rounded-xl border border-brand-200 bg-brand-50/50 px-3.5 py-2.5 text-xs text-brand-900">
              <p className="font-semibold">
                Posisi Asal: {originSummaryLabel}
                {workMachine.trim() ? ` · Mesin ${workMachine.trim()}` : ""}
              </p>
              <p className="mt-0.5 text-brand-800/80">
                Menyimpan perpindahan akan menutup sesi ini pada <strong>Jam Pindah</strong> lalu otomatis mencatat sesi baru di posisi tujuan.
              </p>
            </div>

            <FieldLabel label="Posisi Tujuan Perpindahan" required>
              <select
                value={destTerminalId}
                disabled={saving}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setDestTerminalId(nextId);
                  const nextTerm = workTerminals.all.find((t) => t.id === nextId);
                  if (nextTerm && usesAttendanceRole(nextTerm.productionTypeId)) {
                    if (!destRole) setDestRole("packing");
                  } else {
                    setDestRole("");
                  }
                  setDestMachine("");
                }}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="">Pilih posisi tujuan...</option>
                {workTerminals.production.length > 0 && (
                  <optgroup label="Lini Produksi">
                    {workTerminals.production.map((term) => (
                      <option key={term.id} value={term.id}>
                        {getTerminalLabel(term)}
                      </option>
                    ))}
                  </optgroup>
                )}
                {workTerminals.others.length > 0 && (
                  <optgroup label="Pekerjaan Lainnya">
                    {workTerminals.others.map((term) => (
                      <option key={term.id} value={term.id}>
                        {getTerminalLabel(term)}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </FieldLabel>

            {destUsesRole && (
              <div className="grid gap-3 sm:grid-cols-2">
                <FieldLabel label="Pekerjaan Tujuan" required>
                  <select
                    value={destRole}
                    disabled={saving}
                    onChange={(event) => {
                      const nextRole = event.target.value as AttendanceRole | "";
                      setDestRole(nextRole);
                      setDestMachine("");
                    }}
                    className={`${controlBaseClass} min-h-10`}
                  >
                    <option value="">Pilih pekerjaan</option>
                    {activeAttendanceRoleOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </FieldLabel>

                <FieldLabel label="Mesin Kerja Tujuan (Opsional)">
                  <div className="flex gap-1.5">
                    <select
                      aria-label="Pilih preset mesin tujuan"
                      value={
                        workMachineOptionsForRole(destRole).some(
                          (opt) => opt.value === destMachine,
                        )
                          ? destMachine
                          : ""
                      }
                      disabled={saving}
                      onChange={(event) => setDestMachine(event.target.value)}
                      className={`${controlBaseClass} min-h-10 w-24 text-xs`}
                    >
                      <option value="">Pilih...</option>
                      {workMachineOptionsForRole(destRole).map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.value}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      maxLength={40}
                      value={destMachine}
                      disabled={saving}
                      onChange={(event) => setDestMachine(event.target.value)}
                      placeholder={
                        destRole === "packing" ? "MJ1–MJ13" : "M1–M13"
                      }
                      className={`${controlBaseClass} min-h-10 flex-1`}
                    />
                  </div>
                </FieldLabel>
              </div>
            )}

            {!destUsesRole && destTerminalId && (
              <FieldLabel label="Mesin / Unit Kerja Tujuan (Opsional)">
                <input
                  type="text"
                  maxLength={40}
                  value={destMachine}
                  disabled={saving}
                  onChange={(event) => setDestMachine(event.target.value)}
                  placeholder="Opsional (mis. Forklift 1, M1)"
                  className={`${controlBaseClass} min-h-10`}
                />
              </FieldLabel>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <FieldLabel label="Waktu Pindah" required>
                <input
                  type="datetime-local"
                  required
                  disabled={saving}
                  value={transferAt}
                  onChange={(event) => setTransferAt(event.target.value)}
                  className={`${controlBaseClass} min-h-10`}
                />
              </FieldLabel>
              <FieldLabel
                label="Jam Pulang Tujuan (Opsional)"
                hint="Kosongkan jika masih bekerja."
              >
                <input
                  type="datetime-local"
                  disabled={saving}
                  value={destCheckOutAt}
                  onChange={(event) => setDestCheckOutAt(event.target.value)}
                  className={`${controlBaseClass} min-h-10`}
                />
              </FieldLabel>
            </div>

            {transferAt && (
              <p className="tabular rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                Durasi di posisi asal sebelum pindah:{" "}
                <strong className="text-slate-900">
                  {transferOriginPreviewDuration !== null
                    ? formatWorkDuration(transferOriginPreviewDuration)
                    : "Waktu pindah harus >= waktu masuk asal"}
                </strong>
              </p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
