"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Plus, Trash2, UserCheck, X } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  getLocalDateString,
  SIFTING_TERMINAL_ID,
} from "@/data/mockOperations";
import { extractApiError } from "@/lib/operationsApiError";
import { useFormDraftAutoSave } from "@/lib/useFormDraftAutoSave";
import DraftAutoSaveBanner from "@/components/operations/DraftAutoSaveBanner";
import type { OperationsReport } from "@/types/operations";
import {
  siftingCategoryOptions,
  siftingOutputUnitOptions,
  type SiftingCategory,
  type SiftingOutputUnit,
  type SiftingReport,
  type SiftingReportItem,
} from "@/types/siftingReport";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
  FormErrorAlert,
} from "@/components/ui";

export interface SiftingReportFormData {
  reportDate: string;
  status: "draft" | "submitted";
  siftingReport: SiftingReport;
}

type ItemValues = {
  category: SiftingCategory;
  siftedOutput: string;
  outputUnit: SiftingOutputUnit;
  notes: string;
};

const initialItems = (): ItemValues[] => [
  {
    category: "Food",
    siftedOutput: "",
    outputUnit: "zak",
    notes: "",
  },
];

function normalizeCategory(value: unknown): SiftingCategory {
  if (typeof value === "string") {
    const trimmed = value.trim().toLocaleLowerCase();
    if (trimmed === "non food" || trimmed === "non-food" || trimmed === "nonfood") {
      return "Non Food";
    }
  }
  return "Food";
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 2,
  }).format(value);
}

export default function SiftingReportForm({
  onSave,
  onCancel,
  initialReport,
}: {
  onSave: (data: SiftingReportFormData) => Promise<void>;
  onCancel?: () => void;
  initialReport?: OperationsReport;
}) {
  const { data, ready } = useOperations();
  const [reportDate, setReportDate] = useState(
    () => initialReport?.reportDate ?? getLocalDateString(),
  );
  const [staffNames, setStaffNames] = useState<string[]>(
    () => initialReport?.siftingReport?.staffNames ?? [],
  );
  const [staffInput, setStaffInput] = useState("");
  const [items, setItems] = useState<ItemValues[]>(
    () =>
      initialReport?.siftingReport?.items.map((item) => ({
        category: normalizeCategory(item.outputBrand),
        siftedOutput: String(item.siftedOutput),
        outputUnit: item.outputUnit,
        notes: item.notes,
      })) ?? initialItems(),
  );
  const [notes, setNotes] = useState(
    () => initialReport?.siftingReport?.notes ?? "",
  );
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [errorDetails, setErrorDetails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const reportFormError = (message: string, details: string[] = []) => {
    setError(message);
    setErrorDetails(details);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  const outputInputRefs = useRef(new Map<number, HTMLInputElement>());
  const notesInputRefs = useRef(new Map<number, HTMLInputElement>());
  const staffManuallyEditedRef = useRef(false);
  const lastAutoFilledSignatureRef = useRef("");

  const draftState = useMemo(
    () => ({ reportDate, staffNames, items, notes }),
    [items, notes, reportDate, staffNames],
  );

  const {
    savedAt: draftSavedAt,
    restored: draftRestored,
    flushDraft,
    clearDraft,
    markSystemUpdate,
  } = useFormDraftAutoSave<typeof draftState>({
    storageKey: `sifting:${initialReport?.id ?? "new"}`,
    state: draftState,
    dirty,
    onRestore: (draft) => {
      staffManuallyEditedRef.current = true;
      if (typeof draft.reportDate === "string" && draft.reportDate) {
        setReportDate(draft.reportDate);
      }
      if (Array.isArray(draft.staffNames)) {
        setStaffNames(draft.staffNames);
      }
      if (Array.isArray(draft.items) && draft.items.length > 0) {
        setItems(
          draft.items.map((row) => {
            const candidate = row as Partial<ItemValues> & {
              outputBrandSelect?: string;
            };
            return {
              category: normalizeCategory(
                candidate.category ?? candidate.outputBrandSelect,
              ),
              siftedOutput:
                typeof candidate.siftedOutput === "string"
                  ? candidate.siftedOutput
                  : "",
              outputUnit:
                candidate.outputUnit === "dus" ? "dus" : "zak",
              notes: typeof candidate.notes === "string" ? candidate.notes : "",
            };
          }),
        );
      }
      if (typeof draft.notes === "string") {
        setNotes(draft.notes);
      }
    },
  });

  const handleResetLocalDraft = () => {
    clearDraft({ resetBaseline: true });
    setDirty(false);
    staffManuallyEditedRef.current = false;
    lastAutoFilledSignatureRef.current = "";
    setReportDate(initialReport?.reportDate ?? getLocalDateString());
    setStaffNames(initialReport?.siftingReport?.staffNames ?? []);
    setStaffInput("");
    setItems(
      initialReport?.siftingReport?.items.map((item) => ({
        category: normalizeCategory(item.outputBrand),
        siftedOutput: String(item.siftedOutput),
        outputUnit: item.outputUnit,
        notes: item.notes,
      })) ?? initialItems(),
    );
    setNotes(initialReport?.siftingReport?.notes ?? "");
    setError("");
    setErrorDetails([]);
  };

  const handleRowEnter = (
    event: KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    column: "output" | "notes",
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (column === "output") {
      notesInputRefs.current.get(rowIndex)?.focus();
      notesInputRefs.current.get(rowIndex)?.select();
      return;
    }
    const nextRow = rowIndex + 1;
    if (nextRow < items.length) {
      outputInputRefs.current.get(nextRow)?.focus();
      outputInputRefs.current.get(nextRow)?.select();
    } else if (items.length < 50) {
      setDirty(true);
      setItems((current) => [
        ...current,
        {
          category: "Food",
          siftedOutput: "",
          outputUnit: "zak",
          notes: "",
        },
      ]);
      window.setTimeout(() => {
        outputInputRefs.current.get(nextRow)?.focus();
      }, 0);
    }
  };

  const siftingAttendanceStaffNames = useMemo(() => {
    const employeeById = new Map(data.employees.map((emp) => [emp.id, emp]));
    const names: string[] = [];
    const seen = new Set<string>();
    for (const record of data.attendance) {
      if (
        record.workDate !== reportDate ||
        record.terminalId !== SIFTING_TERMINAL_ID ||
        (record.attendanceStatus && record.attendanceStatus !== "present")
      ) {
        continue;
      }
      const emp = employeeById.get(record.employeeId);
      if (!emp || emp.isTestRecord) continue;
      const key = emp.name.toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      names.push(emp.name);
    }
    return names.sort((a, b) => a.localeCompare(b));
  }, [data.attendance, data.employees, reportDate]);

  useEffect(() => {
    if (initialReport || !ready || staffManuallyEditedRef.current) return;
    const signature = `${reportDate}|${siftingAttendanceStaffNames.join(",")}`;
    if (lastAutoFilledSignatureRef.current === signature) return;
    if (
      siftingAttendanceStaffNames.length === 0 &&
      lastAutoFilledSignatureRef.current === ""
    ) {
      return;
    }
    lastAutoFilledSignatureRef.current = signature;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || staffManuallyEditedRef.current) return;
      markSystemUpdate();
      setStaffNames(siftingAttendanceStaffNames);
    });
    return () => {
      cancelled = true;
    };
  }, [initialReport, markSystemUpdate, ready, reportDate, siftingAttendanceStaffNames]);

  const addStaffName = (rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    staffManuallyEditedRef.current = true;
    setDirty(true);
    setStaffNames((current) => {
      if (
        current.some(
          (existing) =>
            existing.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
        )
      ) {
        return current;
      }
      return [...current, trimmed];
    });
    setStaffInput("");
  };

  const removeStaffName = (target: string) => {
    staffManuallyEditedRef.current = true;
    setDirty(true);
    setStaffNames((current) => current.filter((name) => name !== target));
  };

  const fillFromSiftingAttendance = () => {
    if (siftingAttendanceStaffNames.length === 0) return;
    staffManuallyEditedRef.current = false;
    setDirty(true);
    setStaffNames((current) => {
      const next = [...current];
      const existingLower = new Set(
        current.map((name) => name.toLocaleLowerCase()),
      );
      for (const name of siftingAttendanceStaffNames) {
        if (!existingLower.has(name.toLocaleLowerCase())) {
          existingLower.add(name.toLocaleLowerCase());
          next.push(name);
        }
      }
      return next;
    });
  };

  const updateItem = (index: number, patch: Partial<ItemValues>) => {
    setDirty(true);
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  };

  const totals = useMemo(() => {
    let totalOutputZak = 0;
    let totalOutputDus = 0;
    for (const item of items) {
      const output = Number(item.siftedOutput);
      if (Number.isFinite(output) && output >= 0) {
        if (item.outputUnit === "dus") totalOutputDus += output;
        else totalOutputZak += output;
      }
    }
    return { totalOutputZak, totalOutputDus };
  }, [items]);

  const submit = async (nextStatus: "draft" | "submitted") => {
    const effectiveStaff = [...staffNames];
    if (staffInput.trim()) {
      const trimmed = staffInput.trim();
      if (
        !effectiveStaff.some(
          (name) => name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
        )
      ) {
        effectiveStaff.push(trimmed);
      }
    }

    const issues: string[] = [];
    if (!reportDate) {
      issues.push("Tanggal laporan wajib diisi.");
    }
    if (effectiveStaff.length === 0) {
      issues.push("Staff bagian ayakan: isi minimal 1 nama petugas.");
    }

    const parsedItems: SiftingReportItem[] = [];
    for (const [index, item] of items.entries()) {
      const siftedOutput = Number(item.siftedOutput);
      if (
        !item.siftedOutput.trim() ||
        !Number.isFinite(siftedOutput) ||
        siftedOutput < 0 ||
        siftedOutput > 9_999_999_999.99 ||
        Number(siftedOutput.toFixed(2)) !== siftedOutput
      ) {
        issues.push(
          `Baris ${index + 1} (${item.category}): isi jumlah hasil ayakan berupa angka >= 0 (maks. 2 desimal).`,
        );
        continue;
      }

      parsedItems.push({
        brand: "",
        kanjiSacks: 0,
        outputBrand: item.category,
        siftedOutput,
        outputUnit: item.outputUnit,
        notes: item.notes.trim(),
      });
    }

    if (issues.length > 0) {
      reportFormError(
        "Belum dapat disimpan — periksa bagian berikut terlebih dahulu:",
        issues,
      );
      return;
    }

    setError("");
    setErrorDetails([]);
    setSaving(true);
    try {
      await onSave({
        reportDate,
        status: nextStatus,
        siftingReport: {
          staffNames: effectiveStaff,
          items: parsedItems,
          notes: notes.trim(),
        },
      });
      clearDraft();
      setDirty(false);
    } catch (saveError) {
      const apiErr = extractApiError(
        saveError,
        "Laporan ayakan gagal disimpan. Silakan coba kembali.",
      );
      reportFormError(apiErr.message, apiErr.details);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <DraftAutoSaveBanner
        savedAt={draftSavedAt}
        restored={draftRestored}
        onResetDraft={handleResetLocalDraft}
      />
      <FormErrorAlert message={error} details={errorDetails} />

      <Card>
        <CardHeader
          title="Informasi Laporan Ayakan"
          description="Lengkapi tanggal laporan dan daftar nama staff yang bertugas di bagian ayakan."
        />
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <FieldLabel label="Tanggal laporan" required>
              <input
                type="date"
                required
                disabled={saving}
                value={reportDate}
                onChange={(event) => {
                  setDirty(true);
                  setReportDate(event.target.value);
                }}
                className={`${controlBaseClass} min-h-10`}
              />
            </FieldLabel>

            <div className="sm:col-span-2">
              <FieldLabel label="Nama staff di bagian ayakan" required>
                <div className="flex flex-wrap gap-2">
                  <input
                    list="sifting-staff-employees"
                    maxLength={120}
                    disabled={saving}
                    value={staffInput}
                    onChange={(event) => setStaffInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        addStaffName(staffInput);
                      }
                    }}
                    className={`${controlBaseClass} min-h-10 flex-1`}
                    placeholder="Ketik atau pilih nama staff lalu klik Tambah"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={saving || !staffInput.trim()}
                    onClick={() => addStaffName(staffInput)}
                  >
                    <Plus size={14} /> Tambah Staff
                  </Button>
                  {siftingAttendanceStaffNames.length > 0 && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={saving}
                      onClick={fillFromSiftingAttendance}
                    >
                      <UserCheck size={14} />{" "}
                      {initialReport
                        ? `Isi dari Absensi Ayak (${siftingAttendanceStaffNames.length})`
                        : `Sinkron Ulang Absensi Ayak (${siftingAttendanceStaffNames.length})`}
                    </Button>
                  )}
                </div>
              </FieldLabel>
              {!initialReport && siftingAttendanceStaffNames.length > 0 && (
                <p className="mt-1.5 text-xs font-medium text-emerald-700">
                  Terisi otomatis dari Absensi Produksi bagian Ayak tanggal{" "}
                  <span className="tabular">{reportDate}</span> (
                  {siftingAttendanceStaffNames.length} orang).
                </p>
              )}
              <datalist id="sifting-staff-employees">
                {data.employees
                  .filter((employee) => !employee.isTestRecord)
                  .map((employee) => (
                    <option key={employee.id} value={employee.name} />
                  ))}
              </datalist>

              {staffNames.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {staffNames.map((name) => (
                    <span
                      key={name}
                      className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-900"
                    >
                      {name}
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => removeStaffName(name)}
                        aria-label={`Hapus staff ${name}`}
                        className="rounded-full p-0.5 text-brand-700 transition-colors hover:bg-brand-100 hover:text-brand-950"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={
            initialReport ? "Edit Rincian Hasil Ayakan" : "Rincian Hasil Ayakan"
          }
          description="Pilih jenis (Food / Non Food), isi jumlah hasil ayakan, satuan (zak/dus), dan keterangan."
          action={
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={saving || items.length >= 50}
              onClick={() => {
                setDirty(true);
                setItems((current) => [
                  ...current,
                  {
                    category: "Food",
                    siftedOutput: "",
                    outputUnit: "zak",
                    notes: "",
                  },
                ]);
              }}
            >
              <Plus size={14} /> Tambah Baris
            </Button>
          }
        />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="w-12 px-3 py-3 text-center">No</th>
                <th className="w-40 min-w-36 px-3 py-3 text-left">Jenis</th>
                <th className="w-40 min-w-32 px-3 py-3 text-left">Hasil</th>
                <th className="w-32 min-w-28 px-3 py-3 text-left">Satuan</th>
                <th className="min-w-48 px-3 py-3 text-left">Keterangan</th>
                <th className="w-16 px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item, index) => (
                <tr key={index}>
                  <td className="tabular px-3 py-2.5 text-center text-slate-500">
                    {index + 1}
                  </td>
                  <td className="px-2 py-2">
                    <select
                      disabled={saving}
                      value={item.category}
                      onChange={(event) =>
                        updateItem(index, {
                          category: normalizeCategory(event.target.value),
                        })
                      }
                      aria-label={`Jenis baris ${index + 1}`}
                      className={`${controlCompactClass} min-h-10`}
                    >
                      {siftingCategoryOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      ref={(el) => {
                        if (el) outputInputRefs.current.set(index, el);
                        else outputInputRefs.current.delete(index);
                      }}
                      required
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={saving}
                      value={item.siftedOutput}
                      onFocus={(event) => event.currentTarget.select()}
                      onKeyDown={(event) =>
                        handleRowEnter(event, index, "output")
                      }
                      onChange={(event) =>
                        updateItem(index, {
                          siftedOutput: event.target.value,
                        })
                      }
                      aria-label={`Hasil ayakan baris ${index + 1}`}
                      className={`${controlCompactClass} tabular min-h-10 min-w-28`}
                      placeholder="0"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      disabled={saving}
                      value={item.outputUnit}
                      onChange={(event) =>
                        updateItem(index, {
                          outputUnit: event.target.value as SiftingOutputUnit,
                        })
                      }
                      aria-label={`Satuan hasil ayakan baris ${index + 1}`}
                      className={`${controlCompactClass} min-h-10`}
                    >
                      {siftingOutputUnitOptions.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      ref={(el) => {
                        if (el) notesInputRefs.current.set(index, el);
                        else notesInputRefs.current.delete(index);
                      }}
                      maxLength={500}
                      disabled={saving}
                      value={item.notes}
                      onKeyDown={(event) =>
                        handleRowEnter(event, index, "notes")
                      }
                      onChange={(event) =>
                        updateItem(index, { notes: event.target.value })
                      }
                      aria-label={`Keterangan baris ${index + 1}`}
                      className={`${controlCompactClass} min-h-10`}
                      placeholder="Opsional"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      disabled={saving || items.length <= 1}
                      onClick={() => {
                        setDirty(true);
                        setItems((current) =>
                          current.filter((_, idx) => idx !== index),
                        );
                      }}
                      aria-label={`Hapus baris ${index + 1}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-600 transition-colors hover:bg-red-50 disabled:opacity-30"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <CardContent className="space-y-4 border-t border-slate-100 bg-slate-50/40">
          {(totals.totalOutputZak > 0 || totals.totalOutputDus > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {totals.totalOutputZak > 0 && (
                <Badge tone="success">
                  Total Hasil:{" "}
                  <span className="tabular font-semibold">
                    {formatNumber(totals.totalOutputZak)} zak
                  </span>
                </Badge>
              )}
              {totals.totalOutputDus > 0 && (
                <Badge tone="info">
                  Total Hasil:{" "}
                  <span className="tabular font-semibold">
                    {formatNumber(totals.totalOutputDus)} dus
                  </span>
                </Badge>
              )}
            </div>
          )}

          <FieldLabel label="Catatan tambahan">
            <textarea
              rows={2}
              maxLength={2000}
              disabled={saving}
              value={notes}
              onChange={(event) => {
                setDirty(true);
                setNotes(event.target.value);
              }}
              className={`${controlBaseClass} min-h-20 py-2`}
              placeholder="Catatan tambahan terkait proses atau hasil ayakan (opsional)..."
            />
          </FieldLabel>
        </CardContent>

        <CardFooter className="flex flex-wrap items-center justify-end gap-2">
          {onCancel && (
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => {
                flushDraft();
                onCancel();
              }}
            >
              Batal
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={() => void submit("draft")}
          >
            {saving ? "Menyimpan..." : "Simpan Draft"}
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={saving}
            onClick={() => void submit("submitted")}
          >
            {saving ? "Mengirim..." : "Kirim untuk Approval"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
