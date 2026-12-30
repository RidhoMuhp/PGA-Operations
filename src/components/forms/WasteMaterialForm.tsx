"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { RotateCcw, ShieldCheck } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import DraftAutoSaveBanner from "@/components/operations/DraftAutoSaveBanner";
import { getLocalDateString } from "@/data/mockOperations";
import { getReporterNameForRole } from "@/lib/authRoles";
import { extractApiError } from "@/lib/operationsApiError";
import { useFormDraftAutoSave } from "@/lib/useFormDraftAutoSave";
import type { OperationsReport } from "@/types/operations";
import {
  wasteMaterialTypes,
  type WasteMaterialSubmission,
  type WasteMaterialType,
  type WasteMaterialUnit,
} from "@/types/wasteMaterial";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
} from "@/components/ui";

type MaterialRow = {
  itemName: WasteMaterialType;
  quantity: string;
  unit: WasteMaterialUnit;
};

const departments = ["Operasional", "Gudang", "Produksi"] as const;
type Department = (typeof departments)[number];
type Status = WasteMaterialSubmission["status"];

function makeRows(report?: OperationsReport): MaterialRow[] {
  return wasteMaterialTypes.map((itemName) => {
    const saved = report?.materials?.find((item) => item.itemName === itemName);
    return {
      itemName,
      quantity: saved ? String(saved.quantity) : "",
      unit: saved?.quantityUnit ?? "kg",
    };
  });
}

function formatQuantity(value: number): string {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(
    value,
  );
}

export default function WasteMaterialForm({
  onSuccess,
  onCancel,
  initialReport,
}: {
  onSuccess: (submission: WasteMaterialSubmission) => Promise<void>;
  onCancel: () => void;
  initialReport?: OperationsReport;
}) {
  const { role } = useAuthSession();
  const [rows, setRows] = useState<MaterialRow[]>(() =>
    makeRows(initialReport),
  );
  const [reportDate, setReportDate] = useState(
    initialReport?.reportDate ?? getLocalDateString(),
  );
  const reporterLabel =
    initialReport?.submittedBy ?? getReporterNameForRole(role);
  const [department, setDepartment] = useState<Department>(
    () =>
      departments.find((value) => value === initialReport?.department) ??
      "Operasional",
  );
  const [notes, setNotes] = useState(initialReport?.notes ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const quantityInputRefs = useRef(new Map<number, HTMLInputElement>());

  const handleQuantityKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const nextInput = quantityInputRefs.current.get(rowIndex + 1);
    nextInput?.focus();
    nextInput?.select();
  };

  const draftState = useMemo(
    () => ({ reportDate, department, notes, rows }),
    [department, notes, reportDate, rows],
  );

  const {
    savedAt: draftSavedAt,
    restored: draftRestored,
    flushDraft,
    clearDraft,
  } = useFormDraftAutoSave<typeof draftState>({
    storageKey: `waste-material:${initialReport?.id ?? "new"}`,
    state: draftState,
    dirty,
    onRestore: (draft) => {
      if (typeof draft.reportDate === "string" && draft.reportDate) {
        setReportDate(draft.reportDate);
      }
      const matchedDept = departments.find((value) => value === draft.department);
      if (matchedDept) {
        setDepartment(matchedDept);
      }
      if (typeof draft.notes === "string") {
        setNotes(draft.notes);
      }
      if (Array.isArray(draft.rows)) {
        setRows(
          wasteMaterialTypes.map((itemName) => {
            const found = draft.rows.find((item) => item.itemName === itemName);
            return found
              ? {
                  itemName,
                  quantity: typeof found.quantity === "string" ? found.quantity : "",
                  unit: found.unit === "bal" ? "bal" : "kg",
                }
              : { itemName, quantity: "", unit: "kg" };
          }),
        );
      }
    },
  });

  const cancel = () => {
    flushDraft();
    onCancel();
  };

  const reset = () => {
    if (dirty && !window.confirm("Reset semua perubahan pada form ini?")) return;
    clearDraft({ resetBaseline: true });
    setRows(makeRows(initialReport));
    setReportDate(initialReport?.reportDate ?? getLocalDateString());
    setDepartment(
      departments.find((value) => value === initialReport?.department) ??
        "Operasional",
    );
    setNotes(initialReport?.notes ?? "");
    setErrors([]);
    setDirty(false);
  };

  const updateRow = (index: number, patch: Partial<MaterialRow>) => {
    setRows((current) =>
      current.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row,
      ),
    );
    setDirty(true);
  };

  const submit = async (status: Status) => {
    const nextErrors: string[] = [];
    if (!reportDate) nextErrors.push("Tanggal laporan wajib diisi.");

    const materials: WasteMaterialSubmission["materials"] = [];
    for (const row of rows) {
      if (!row.quantity.trim()) continue;
      const quantity = Number(row.quantity);
      if (!Number.isFinite(quantity) || quantity < 0) {
        nextErrors.push(
          `${row.itemName}: jumlah harus berupa angka nol atau lebih.`,
        );
        continue;
      }
      if (quantity === 0) continue;
      if (
        quantity > 9_999_999_999.99 ||
        Number(quantity.toFixed(2)) !== quantity
      ) {
        nextErrors.push(
          `${row.itemName}: masukkan maksimal dua angka desimal.`,
        );
        continue;
      }
      materials.push({
        itemName: row.itemName,
        quantity,
        quantityUnit: row.unit,
      });
    }

    if (!materials.length) {
      nextErrors.push(
        "Isi jumlah lebih dari nol untuk minimal satu jenis barang.",
      );
    }

    setErrors(nextErrors);
    if (nextErrors.length) {
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    setSaving(true);
    try {
      await onSuccess({
        reportDate,
        department,
        status,
        notes: notes.trim(),
        materials,
      });
      clearDraft();
      setDirty(false);
    } catch (error) {
      const apiErr = extractApiError(
        error,
        "Laporan gagal disimpan. Silakan coba kembali.",
      );
      setErrors(apiErr.details.length > 0 ? apiErr.details : [apiErr.message]);
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <DraftAutoSaveBanner
        savedAt={draftSavedAt}
        restored={draftRestored}
        onResetDraft={reset}
      />

      {errors.length > 0 && (
        <Alert tone="danger" title="Periksa kembali isian berikut:">
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </Alert>
      )}

      <Card>
        <CardHeader
          title="Informasi Laporan"
          description="Lengkapi tanggal laporan dan bagian terkait. Pelapor ditentukan otomatis dari akun login."
        />
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <FieldLabel label="Tanggal laporan" required>
            <input
              type="date"
              required
              value={reportDate}
              onChange={(event) => {
                setReportDate(event.target.value);
                setDirty(true);
              }}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>

          <div>
            <span className="block text-[13px] font-medium text-slate-700">
              Pelapor
            </span>
            <div className="mt-1.5 flex min-h-10 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-800">
              <span className="inline-flex min-w-0 items-center gap-2 truncate">
                <ShieldCheck size={15} className="shrink-0 text-brand-600" aria-hidden="true" />
                <span className="truncate">{reporterLabel}</span>
              </span>
              <span className="shrink-0 text-[11px] font-normal text-slate-500">
                {initialReport ? "Tercatat" : "Dari akun login"}
              </span>
            </div>
          </div>

          <FieldLabel label="Bagian / divisi" required>
            <select
              value={department}
              onChange={(event) => {
                const value = departments.find(
                  (item) => item === event.target.value,
                );
                if (value) {
                  setDepartment(value);
                  setDirty(true);
                }
              }}
              className={`${controlBaseClass} min-h-10`}
            >
              {departments.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </FieldLabel>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title="Daftar Barang Bekas"
          description="Isi hanya barang yang tersedia. Baris kosong atau bernilai nol tidak akan disimpan."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] border-collapse text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="w-14 px-4 py-3 text-center">No</th>
                <th className="px-4 py-3 text-left">Nama Barang</th>
                <th className="w-64 px-4 py-3 text-left">Jumlah</th>
                <th className="w-40 px-4 py-3 text-left">Satuan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row, index) => {
                const quantity = Number(row.quantity);
                return (
                  <tr key={row.itemName}>
                    <td className="tabular px-4 py-2.5 text-center text-slate-500">
                      {index + 1}
                    </td>
                    <th
                      scope="row"
                      className="px-4 py-2.5 text-left font-medium text-slate-800"
                    >
                      {row.itemName}
                    </th>
                    <td className="px-4 py-2.5">
                      <input
                        ref={(el) => {
                          if (el) quantityInputRefs.current.set(index, el);
                          else quantityInputRefs.current.delete(index);
                        }}
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={row.quantity}
                        onFocus={(event) => event.currentTarget.select()}
                        onKeyDown={(event) =>
                          handleQuantityKeyDown(event, index)
                        }
                        onChange={(event) =>
                          updateRow(index, { quantity: event.target.value })
                        }
                        aria-label={`Jumlah ${row.itemName}`}
                        placeholder="Kosong jika tidak ada"
                        className={`${controlCompactClass} tabular min-h-9`}
                      />
                      {row.quantity &&
                        Number.isFinite(quantity) &&
                        quantity > 0 && (
                          <p className="tabular mt-1 text-xs text-slate-500">
                            Dibaca: {formatQuantity(quantity)} {row.unit}
                          </p>
                        )}
                    </td>
                    <td className="px-4 py-2.5">
                      <select
                        value={row.unit}
                        onChange={(event) => {
                          const unit = event.target.value;
                          if (unit === "kg" || unit === "bal") {
                            updateRow(index, { unit });
                          }
                        }}
                        aria-label={`Satuan ${row.itemName}`}
                        className={`${controlCompactClass} min-h-9`}
                      >
                        <option value="kg">kg</option>
                        <option value="bal">bal</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardContent>
          <FieldLabel
            label="Keterangan tambahan"
            hint="Opsional, maksimal 2.000 karakter."
          >
            <textarea
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                setDirty(true);
              }}
              rows={3}
              maxLength={2000}
              className={controlBaseClass}
              placeholder="Tambahkan keterangan jika diperlukan..."
            />
          </FieldLabel>
        </CardContent>
      </Card>

      <div className="flex flex-col-reverse gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="md" disabled={saving} onClick={reset}>
            <RotateCcw size={15} /> Reset
          </Button>
          <Button variant="secondary" size="md" disabled={saving} onClick={cancel}>
            Batalkan
          </Button>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <Button
            variant="secondary"
            size="md"
            disabled={saving}
            onClick={() => void submit("draft")}
          >
            {saving ? "Menyimpan..." : "Simpan Draft"}
          </Button>
          <Button
            variant="primary"
            size="md"
            disabled={saving}
            onClick={() => void submit("submitted")}
          >
            {saving
              ? "Menyimpan..."
              : initialReport?.status === "revision_requested"
                ? "Kirim Ulang Laporan"
                : "Submit Laporan"}
          </Button>
        </div>
      </div>
    </div>
  );
}
