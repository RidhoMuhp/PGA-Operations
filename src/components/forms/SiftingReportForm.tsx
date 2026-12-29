"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Plus, Trash2, UserCheck, X } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  getLocalDateString,
  SIFTING_TERMINAL_ID,
} from "@/data/mockOperations";
import { useFormDraftAutoSave } from "@/lib/useFormDraftAutoSave";
import DraftAutoSaveBanner from "@/components/operations/DraftAutoSaveBanner";
import type { OperationsReport } from "@/types/operations";
import {
  siftingOutputBrandOptions,
  siftingOutputUnitOptions,
  type SiftingOutputUnit,
  type SiftingReport,
  type SiftingReportItem,
} from "@/types/siftingReport";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
} from "@/components/ui";

export interface SiftingReportFormData {
  reportDate: string;
  status: "draft" | "submitted";
  siftingReport: SiftingReport;
}

const CUSTOM_BRAND_VALUE = "__custom__";

const rawBrandSuggestions = [
  "SPM",
  "CAM",
  "Mekar Mas",
  "Sagu",
  "Tereos",
];

type ItemValues = {
  brand: string;
  kanjiSacks: string;
  outputBrandSelect: string;
  customOutputBrand: string;
  siftedOutput: string;
  outputUnit: SiftingOutputUnit;
  notes: string;
};

const initialItems = (): ItemValues[] => [
  {
    brand: "",
    kanjiSacks: "",
    outputBrandSelect: siftingOutputBrandOptions[0],
    customOutputBrand: "",
    siftedOutput: "",
    outputUnit: "zak",
    notes: "",
  },
];

function isPresetOutputBrand(value: string): boolean {
  return (siftingOutputBrandOptions as readonly string[]).includes(value);
}

function resolveItemOutputBrand(item: ItemValues): string {
  return item.outputBrandSelect === CUSTOM_BRAND_VALUE
    ? item.customOutputBrand.trim()
    : item.outputBrandSelect.trim();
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
        brand: item.brand,
        kanjiSacks: String(item.kanjiSacks),
        outputBrandSelect: isPresetOutputBrand(item.outputBrand)
          ? item.outputBrand
          : CUSTOM_BRAND_VALUE,
        customOutputBrand: isPresetOutputBrand(item.outputBrand)
          ? ""
          : item.outputBrand,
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
  const [saving, setSaving] = useState(false);
  const brandInputRefs = useRef(new Map<number, HTMLInputElement>());
  const kanjiInputRefs = useRef(new Map<number, HTMLInputElement>());
  const outputInputRefs = useRef(new Map<number, HTMLInputElement>());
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
        setItems(draft.items);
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
    setItems(initialItems());
    setNotes(initialReport?.siftingReport?.notes ?? "");
    setError("");
  };

  const handleRowEnter = (
    event: KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    column: "brand" | "kanji" | "output" | "notes",
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (column === "brand") {
      kanjiInputRefs.current.get(rowIndex)?.focus();
      kanjiInputRefs.current.get(rowIndex)?.select();
      return;
    }
    if (column === "kanji") {
      outputInputRefs.current.get(rowIndex)?.focus();
      outputInputRefs.current.get(rowIndex)?.select();
      return;
    }
    const nextRow = rowIndex + 1;
    if (nextRow < items.length) {
      brandInputRefs.current.get(nextRow)?.focus();
    } else if (items.length < 50) {
      setItems((current) => [
        ...current,
        {
          brand: "",
          kanjiSacks: "",
          outputBrandSelect: siftingOutputBrandOptions[0],
          customOutputBrand: "",
          siftedOutput: "",
          outputUnit: "zak",
          notes: "",
        },
      ]);
      window.setTimeout(() => {
        brandInputRefs.current.get(nextRow)?.focus();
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
    return names.sort((a, b) => a.localeCompare(b, "id-ID"));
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
    let totalKanjiSacks = 0;
    let totalOutputZak = 0;
    let totalOutputDus = 0;
    for (const item of items) {
      const kanji = Number(item.kanjiSacks);
      if (Number.isFinite(kanji) && kanji > 0) totalKanjiSacks += kanji;
      const output = Number(item.siftedOutput);
      if (Number.isFinite(output) && output >= 0) {
        if (item.outputUnit === "dus") totalOutputDus += output;
        else totalOutputZak += output;
      }
    }
    return { totalKanjiSacks, totalOutputZak, totalOutputDus };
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

    if (!reportDate || effectiveStaff.length === 0) {
      setError(
        "Tanggal laporan dan minimal 1 nama staff di bagian ayakan wajib diisi.",
      );
      return;
    }

    const parsedItems: SiftingReportItem[] = [];
    for (const [index, item] of items.entries()) {
      const kanjiSacks = Number(item.kanjiSacks);
      const siftedOutput = Number(item.siftedOutput);
      const outputBrand = resolveItemOutputBrand(item);
      if (
        !item.brand.trim() ||
        !item.kanjiSacks.trim() ||
        !Number.isFinite(kanjiSacks) ||
        kanjiSacks <= 0 ||
        kanjiSacks > 9_999_999_999.99 ||
        Number(kanjiSacks.toFixed(2)) !== kanjiSacks ||
        !outputBrand ||
        !item.siftedOutput.trim() ||
        !Number.isFinite(siftedOutput) ||
        siftedOutput < 0 ||
        siftedOutput > 9_999_999_999.99 ||
        Number(siftedOutput.toFixed(2)) !== siftedOutput
      ) {
        setError(
          `Periksa kembali merek bahan, kanji/zak, jenis merek hasil ayakan, dan jumlah hasil ayakan pada baris ${index + 1}.`,
        );
        return;
      }

      parsedItems.push({
        brand: item.brand.trim(),
        kanjiSacks,
        outputBrand,
        siftedOutput,
        outputUnit: item.outputUnit,
        notes: item.notes.trim(),
      });
    }

    setError("");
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
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Laporan ayakan gagal disimpan. Silakan coba kembali.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <DraftAutoSaveBanner
        savedAt={draftSavedAt}
        restored={draftRestored}
        onResetDraft={handleResetLocalDraft}
      />
      {error && <Alert tone="danger">{error}</Alert>}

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
                onChange={(event) => setReportDate(event.target.value)}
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
          description="Catat merek bahan, jumlah kanji/zak, jenis merek hasil ayakan, jumlah hasil (zak/dus), dan keterangan."
          action={
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={saving || items.length >= 50}
              onClick={() =>
                setItems((current) => [
                  ...current,
                  {
                    brand: "",
                    kanjiSacks: "",
                    outputBrandSelect: siftingOutputBrandOptions[0],
                    customOutputBrand: "",
                    siftedOutput: "",
                    outputUnit: "zak",
                    notes: "",
                  },
                ])
              }
            >
              <Plus size={14} /> Tambah Baris
            </Button>
          }
        />

        <datalist id="sifting-raw-brands">
          {rawBrandSuggestions.map((brand) => (
            <option key={brand} value={brand} />
          ))}
        </datalist>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] border-collapse text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="w-12 px-3 py-3 text-center">No</th>
                <th className="min-w-44 px-3 py-3 text-left">Merek</th>
                <th className="min-w-32 px-3 py-3 text-left">Kanji / Zak</th>
                <th className="min-w-52 px-3 py-3 text-left">
                  Jenis Merek Hasil Ayakan
                </th>
                <th className="min-w-36 px-3 py-3 text-left">Hasil Ayakan</th>
                <th className="w-28 min-w-28 px-3 py-3 text-left">Satuan</th>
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
                    <input
                      ref={(el) => {
                        if (el) brandInputRefs.current.set(index, el);
                        else brandInputRefs.current.delete(index);
                      }}
                      list="sifting-raw-brands"
                      required
                      maxLength={100}
                      disabled={saving}
                      value={item.brand}
                      onKeyDown={(event) =>
                        handleRowEnter(event, index, "brand")
                      }
                      onChange={(event) =>
                        updateItem(index, { brand: event.target.value })
                      }
                      aria-label={`Merek baris ${index + 1}`}
                      className={`${controlCompactClass} min-h-10`}
                      placeholder="Contoh: SPM / CAM"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      ref={(el) => {
                        if (el) kanjiInputRefs.current.set(index, el);
                        else kanjiInputRefs.current.delete(index);
                      }}
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      disabled={saving}
                      value={item.kanjiSacks}
                      onFocus={(event) => event.currentTarget.select()}
                      onKeyDown={(event) =>
                        handleRowEnter(event, index, "kanji")
                      }
                      onChange={(event) =>
                        updateItem(index, { kanjiSacks: event.target.value })
                      }
                      aria-label={`Kanji per zak baris ${index + 1}`}
                      className={`${controlCompactClass} tabular min-h-10 min-w-24`}
                      placeholder="0"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <div className="space-y-1.5">
                      <select
                        disabled={saving}
                        value={item.outputBrandSelect}
                        onChange={(event) =>
                          updateItem(index, {
                            outputBrandSelect: event.target.value,
                            ...(event.target.value !== CUSTOM_BRAND_VALUE
                              ? { customOutputBrand: "" }
                              : {}),
                          })
                        }
                        aria-label={`Jenis merek hasil ayakan baris ${index + 1}`}
                        className={`${controlCompactClass} min-h-10`}
                      >
                        {siftingOutputBrandOptions.map((brandOption) => (
                          <option key={brandOption} value={brandOption}>
                            {brandOption}
                          </option>
                        ))}
                        <option value={CUSTOM_BRAND_VALUE}>
                          Lainnya (ketik manual)
                        </option>
                      </select>
                      {item.outputBrandSelect === CUSTOM_BRAND_VALUE && (
                        <input
                          required
                          maxLength={100}
                          disabled={saving}
                          value={item.customOutputBrand}
                          onChange={(event) =>
                            updateItem(index, {
                              customOutputBrand: event.target.value,
                            })
                          }
                          aria-label={`Nama merek hasil ayakan lainnya baris ${index + 1}`}
                          className={`${controlCompactClass} min-h-9`}
                          placeholder="Ketik jenis merek hasil..."
                        />
                      )}
                    </div>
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
                      onClick={() =>
                        setItems((current) =>
                          current.filter((_, idx) => idx !== index),
                        )
                      }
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
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="brand">
              Total Kanji:{" "}
              <span className="tabular font-semibold">
                {formatNumber(totals.totalKanjiSacks)} zak
              </span>
            </Badge>
            {totals.totalOutputZak > 0 && (
              <Badge tone="success">
                Total Hasil Ayakan:{" "}
                <span className="tabular font-semibold">
                  {formatNumber(totals.totalOutputZak)} zak
                </span>
              </Badge>
            )}
            {totals.totalOutputDus > 0 && (
              <Badge tone="info">
                Total Hasil Ayakan:{" "}
                <span className="tabular font-semibold">
                  {formatNumber(totals.totalOutputDus)} dus
                </span>
              </Badge>
            )}
          </div>

          <FieldLabel label="Catatan tambahan">
            <textarea
              rows={2}
              maxLength={2000}
              disabled={saving}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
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
