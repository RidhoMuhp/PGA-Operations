"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";
import {
  wasteMaterialTypes,
  type WasteMaterialSubmission,
  type WasteMaterialType,
  type WasteMaterialUnit,
} from "@/types/wasteMaterial";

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
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(value);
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
  const { data } = useOperations();
  const [rows, setRows] = useState<MaterialRow[]>(() => makeRows(initialReport));
  const [reportDate, setReportDate] = useState(initialReport?.reportDate ?? getLocalDateString());
  const [submittedBy, setSubmittedBy] = useState(
    () => data.employees.find((employee) => employee.name === initialReport?.submittedBy)?.id ?? "",
  );
  const [department, setDepartment] = useState<Department>(
    () =>
      departments.find((value) => value === initialReport?.department) ??
      "Operasional",
  );
  const [notes, setNotes] = useState(initialReport?.notes ?? "");
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty) return;

    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const confirmInternalNavigation = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest("a");
      if (!link || link.target === "_blank") return;

      const destination = new URL(link.href, window.location.href);
      if (destination.origin !== window.location.origin) return;
      if (window.confirm("Perubahan belum disimpan. Tinggalkan form?")) return;

      event.preventDefault();
      event.stopImmediatePropagation();
    };

    window.addEventListener("beforeunload", warnBeforeUnload);
    document.addEventListener("click", confirmInternalNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", warnBeforeUnload);
      document.removeEventListener("click", confirmInternalNavigation, true);
    };
  }, [dirty]);

  const cancel = () => {
    if (dirty && !window.confirm("Perubahan belum disimpan. Batalkan dan tinggalkan form?")) {
      return;
    }
    onCancel();
  };

  const reset = () => {
    if (dirty && !window.confirm("Reset semua perubahan pada form ini?")) return;
    setRows(makeRows(initialReport));
    setReportDate(initialReport?.reportDate ?? getLocalDateString());
    setSubmittedBy(
      data.employees.find((employee) => employee.name === initialReport?.submittedBy)?.id ?? "",
    );
    setDepartment(
      departments.find((value) => value === initialReport?.department) ?? "Operasional",
    );
    setNotes(initialReport?.notes ?? "");
    setErrors([]);
    setDirty(false);
  };

  const updateRow = (index: number, patch: Partial<MaterialRow>) => {
    setRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    );
    setDirty(true);
  };

  const submit = async (status: Status) => {
    const nextErrors: string[] = [];
    if (!reportDate) nextErrors.push("Tanggal laporan wajib diisi.");
    if (!initialReport && !submittedBy) nextErrors.push("Petugas penginput wajib dipilih.");

    const materials: WasteMaterialSubmission["materials"] = [];
    for (const row of rows) {
      if (!row.quantity.trim()) continue;
      const quantity = Number(row.quantity);
      if (!Number.isFinite(quantity) || quantity < 0) {
        nextErrors.push(`${row.itemName}: jumlah harus berupa angka nol atau lebih.`);
        continue;
      }
      if (quantity === 0) continue;
      if (
        quantity > 9_999_999_999.99 ||
        Number(quantity.toFixed(2)) !== quantity
      ) {
        nextErrors.push(`${row.itemName}: masukkan maksimal dua angka desimal.`);
        continue;
      }
      materials.push({
        itemName: row.itemName,
        quantity,
        quantityUnit: row.unit,
      });
    }

    if (!materials.length) {
      nextErrors.push("Isi jumlah lebih dari nol untuk minimal satu jenis barang.");
    }

    setErrors(nextErrors);
    if (nextErrors.length) return;

    setSaving(true);
    try {
      await onSuccess({
        reportDate,
        ...(!initialReport ? { submittedBy } : {}),
        department,
        status,
        notes: notes.trim(),
        materials,
      });
      setDirty(false);
    } catch (error) {
      setErrors([
        error instanceof Error
          ? error.message
          : "Laporan gagal disimpan. Silakan coba kembali.",
      ]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      {errors.length > 0 && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <p className="font-semibold">Periksa kembali isian berikut:</p>
          <ul className="mt-1 list-disc pl-5">
            {errors.map((error) => <li key={error}>{error}</li>)}
          </ul>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b px-5 py-4">
          <h2 className="font-bold">Informasi Laporan</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Tanggal laporan *
            <input
              type="date"
              required
              value={reportDate}
              onChange={(event) => {
                setReportDate(event.target.value);
                setDirty(true);
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-[#2e9e6b]"
            />
          </label>
          {initialReport ? (
            <div className="text-sm font-medium">
              Petugas penginput
              <p className="mt-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-700">
                {initialReport.submittedBy}
              </p>
            </div>
          ) : (
            <label className="text-sm font-medium">
              Petugas penginput * <span className="font-normal text-amber-700">(identitas demo)</span>
              <select
                required
                value={submittedBy}
                onChange={(event) => {
                  setSubmittedBy(event.target.value);
                  setDirty(true);
                }}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-[#2e9e6b]"
              >
                <option value="">Pilih pegawai</option>
                {data.employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>{employee.name}</option>
                ))}
              </select>
            </label>
          )}
          <label className="text-sm font-medium">
            Bagian / divisi *
            <select
              value={department}
              onChange={(event) => {
                const value = departments.find((item) => item === event.target.value);
                if (value) {
                  setDepartment(value);
                  setDirty(true);
                }
              }}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-[#2e9e6b]"
            >
              {departments.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b px-5 py-4">
          <h2 className="font-bold">Daftar Barang Bekas</h2>
          <p className="mt-1 text-xs text-slate-500">
            Isi hanya barang yang tersedia. Baris kosong atau bernilai nol tidak disimpan.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[690px] border-collapse text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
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
                    <td className="px-4 py-3 text-center text-slate-500">{index + 1}</td>
                    <th scope="row" className="px-4 py-3 text-left font-medium text-slate-800">
                      {row.itemName}
                    </th>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={row.quantity}
                        onChange={(event) => updateRow(index, { quantity: event.target.value })}
                        aria-label={`Jumlah ${row.itemName}`}
                        placeholder="Kosong jika tidak ada"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-[#2e9e6b]"
                      />
                      {row.quantity && Number.isFinite(quantity) && quantity > 0 && (
                        <p className="mt-1 text-xs text-slate-500">
                          Dibaca: {formatQuantity(quantity)} {row.unit}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={row.unit}
                        onChange={(event) => {
                          const unit = event.target.value;
                          if (unit === "kg" || unit === "bal") {
                            updateRow(index, { unit });
                          }
                        }}
                        aria-label={`Satuan ${row.itemName}`}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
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
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <label className="text-sm font-medium">
          Keterangan tambahan <span className="font-normal text-slate-500">(opsional)</span>
          <textarea
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
              setDirty(true);
            }}
            rows={3}
            maxLength={2000}
            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-[#2e9e6b]"
            placeholder="Tambahkan keterangan jika diperlukan..."
          />
        </label>
      </section>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={reset}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RotateCcw size={15} /> Reset
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={cancel}
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            Batalkan
          </button>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row">
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit("draft")}
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60"
          >
            {saving ? "Menyimpan..." : "Simpan Draft"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit("submitted")}
            className="rounded-lg bg-[#247f58] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1d6d4b] disabled:opacity-60"
          >
            {saving
              ? "Menyimpan..."
              : initialReport?.status === "revision_requested"
                ? "Kirim Ulang Laporan"
                : "Submit Laporan"}
          </button>
        </div>
      </div>
    </div>
  );
}
