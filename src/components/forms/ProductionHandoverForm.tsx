"use client";

import { useState } from "react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";
import {
  handoverProductTypes,
  type ProductionHandover,
  type ProductionHandoverItem,
  type ProductionHandoverRecording,
} from "@/types/productionHandover";

export interface ProductionHandoverFormData {
  reportDate: string;
  status: "draft" | "submitted";
  productionHandover: ProductionHandover;
}

type ProductValues = {
  productType: ProductionHandoverItem["productType"];
  quantities: string[];
  notes: string;
};

export default function ProductionHandoverForm({
  onSave,
  initialReport,
}: {
  onSave: (data: ProductionHandoverFormData) => Promise<void>;
  initialReport?: OperationsReport;
}) {
  const { data } = useOperations();
  const [reportDate, setReportDate] = useState(
    () => initialReport?.reportDate ?? getLocalDateString(),
  );
  const [recordings, setRecordings] = useState<ProductionHandoverRecording[]>(() => {
    const handover = initialReport?.productionHandover;
    const columnCount = handover?.quantityColumnCount ?? 1;
    return Array.from({ length: columnCount }, (_, index) => {
      const savedRecording = handover?.recordings?.[index];
      if (savedRecording) return { ...savedRecording };

      const hasSavedQuantity =
        handover?.items.some((item) => (item.quantities[index] ?? 0) > 0) ?? false;
      return {
        time: "",
        giver: hasSavedQuantity ? handover?.giver ?? "" : "",
        receiver: hasSavedQuantity ? handover?.receiver ?? "" : "",
      };
    });
  });
  const [products, setProducts] = useState<ProductValues[]>(() =>
    handoverProductTypes.map((productType) => {
      const saved = initialReport?.productionHandover?.items.find(
        (item) => item.productType === productType,
      );
      return {
        productType,
        quantities:
          saved?.quantities.map((quantity) =>
            quantity === null ? "" : String(quantity),
          ) ?? [""],
        notes: saved?.notes ?? "",
      };
    }),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const quantityColumnCount = recordings.length;

  const updateQuantity = (productIndex: number, columnIndex: number, value: string) => {
    setProducts((current) =>
      current.map((product, index) =>
        index === productIndex
          ? {
              ...product,
              quantities: product.quantities.map((quantity, currentColumn) =>
                currentColumn === columnIndex ? value : quantity,
              ),
            }
          : product,
      ),
    );
  };

  const updateNotes = (productIndex: number, notes: string) => {
    setProducts((current) =>
      current.map((product, index) =>
        index === productIndex ? { ...product, notes } : product,
      ),
    );
  };

  const updateRecording = (
    recordingIndex: number,
    field: keyof ProductionHandoverRecording,
    value: string,
  ) => {
    setRecordings((current) =>
      current.map((recording, index) =>
        index === recordingIndex ? { ...recording, [field]: value } : recording,
      ),
    );
  };

  const columnHasQuantity = (columnIndex: number) =>
    products.some((product) => Number(product.quantities[columnIndex]) > 0);

  const addQuantityColumn = () => {
    setProducts((current) =>
      current.map((product) => ({
        ...product,
        quantities: [...product.quantities, ""],
      })),
    );
    setRecordings((current) => [
      ...current,
      { time: "", giver: "", receiver: "" },
    ]);
  };

  const removeQuantityColumn = () => {
    if (quantityColumnCount <= 1) return;
    setProducts((current) =>
      current.map((product) => ({
        ...product,
        quantities: product.quantities.slice(0, -1),
      })),
    );
    setRecordings((current) => current.slice(0, -1));
  };

  const submit = async (status: ProductionHandoverFormData["status"]) => {
    if (!reportDate) {
      setError("Tanggal laporan wajib diisi.");
      return;
    }

    const items: ProductionHandoverItem[] = [];
    let hasQuantity = false;
    for (const product of products) {
      const quantities: (number | null)[] = [];
      for (const [columnIndex, value] of product.quantities.entries()) {
        if (!value.trim()) {
          quantities.push(null);
          continue;
        }

        const quantity = Number(value);
        if (!Number.isInteger(quantity) || quantity < 0) {
          setError(
            `Quantity ${columnIndex + 1} untuk ${product.productType} harus berupa bilangan bulat nol atau lebih.`,
          );
          return;
        }

        if (quantity > 0) hasQuantity = true;
        quantities.push(quantity);
      }

      items.push({
        productType: product.productType,
        quantities,
        notes: product.notes.trim(),
      });
    }

    if (!hasQuantity) {
      setError("Isi minimal satu quantity lebih dari nol.");
      return;
    }

    const savedRecordings: ProductionHandoverRecording[] = [];
    for (const [index, recording] of recordings.entries()) {
      const hasQuantityInColumn = items.some(
        (item) => (item.quantities[index] ?? 0) > 0,
      );
      const time = recording.time.trim();
      const recordingGiver = recording.giver.trim();
      const recordingReceiver = recording.receiver.trim();
      const hasMetadata = time !== "" || recordingGiver !== "" || recordingReceiver !== "";

      if (!hasQuantityInColumn && hasMetadata) {
        setError(`Pencatatan ${index + 1} memiliki nama atau jam, tetapi belum ada quantity.`);
        return;
      }
      if (
        hasQuantityInColumn &&
        (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) ||
          !recordingGiver ||
          !recordingReceiver)
      ) {
        setError(
          `Pencatatan ${index + 1} dengan quantity wajib memiliki jam, nama pemberi, dan nama penerima.`,
        );
        return;
      }

      savedRecordings.push({
        time,
        giver: recordingGiver,
        receiver: recordingReceiver,
      });
    }

    const firstCompletedRecordingIndex = recordings.findIndex((_, index) =>
      items.some((item) => (item.quantities[index] ?? 0) > 0),
    );
    const firstCompletedRecording = savedRecordings[firstCompletedRecordingIndex];

    setError("");
    setSaving(true);
    try {
      await onSave({
        reportDate,
        status,
        productionHandover: {
          giver: firstCompletedRecording.giver,
          receiver: firstCompletedRecording.receiver,
          quantityColumnCount,
          recordings: savedRecordings,
          items,
        },
      });
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Laporan gagal disimpan. Silakan coba kembali.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b px-5 py-4">
          <h2 className="font-bold">
            {initialReport ? "Edit Informasi Serah Terima" : "Informasi Serah Terima"}
          </h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <label className="text-sm font-medium">
            Tanggal laporan *
            <input
              type="date"
              required
              value={reportDate}
              onChange={(event) => setReportDate(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="font-bold">Rincian Hasil Produksi</h2>
            <p className="mt-1 text-xs text-slate-500">
              Setiap pencatatan memiliki jam serta nama pemberi dan penerima. Quantity berulang tampil pada kolom terpisah di baris jenis produk yang sama.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={removeQuantityColumn}
              disabled={quantityColumnCount <= 1 || saving}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50"
            >
              Hapus kolom terakhir
            </button>
            <button
              type="button"
              onClick={addQuantityColumn}
              disabled={saving}
              className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              Tambah kolom quantity
            </button>
          </div>
        </div>
        <div className="grid gap-4 border-b bg-slate-50/60 p-5 md:grid-cols-2">
          {recordings.map((recording, index) => {
            const hasQuantity = columnHasQuantity(index);
            return (
              <fieldset
                key={index}
                className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-3"
              >
                <legend className="px-1 text-sm font-semibold text-slate-700">
                  Pencatatan {index + 1}
                </legend>
                <label className="text-xs font-medium text-slate-600">
                  Jam pencatatan {hasQuantity ? "*" : ""}
                  <input
                    type="time"
                    required={hasQuantity}
                    value={recording.time}
                    onChange={(event) =>
                      updateRecording(index, "time", event.target.value)
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Pemberi {hasQuantity ? "*" : ""}
                  <select
                    required={hasQuantity}
                    value={recording.giver}
                    onChange={(event) =>
                      updateRecording(index, "giver", event.target.value)
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Pilih pemberi</option>
                    {data.employees.map((employee) => (
                      <option key={employee.id} value={employee.name}>
                        {employee.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Penerima {hasQuantity ? "*" : ""}
                  <select
                    required={hasQuantity}
                    value={recording.receiver}
                    onChange={(event) =>
                      updateRecording(index, "receiver", event.target.value)
                    }
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Pilih penerima</option>
                    {data.employees.map((employee) => (
                      <option key={employee.id} value={employee.name}>
                        {employee.name}
                      </option>
                    ))}
                  </select>
                </label>
              </fieldset>
            );
          })}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="sticky left-0 z-10 min-w-48 border-b bg-slate-50 px-4 py-3 text-left">
                  Jenis produk
                </th>
                {Array.from({ length: quantityColumnCount }, (_, index) => (
                  <th key={index} className="min-w-32 border-b px-3 py-3 text-center">
                    {recordings[index].time
                      ? `Jam ${recordings[index].time}`
                      : `Pencatatan ${index + 1}`}
                  </th>
                ))}
                <th className="min-w-64 border-b px-3 py-3 text-left">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((product, productIndex) => (
                <tr key={product.productType}>
                  <th className="sticky left-0 z-10 bg-white px-4 py-3 text-left font-medium text-slate-700">
                    {product.productType}
                  </th>
                  {product.quantities.map((quantity, columnIndex) => (
                    <td key={columnIndex} className="px-2 py-2">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        aria-label={`Quantity pencatatan ${columnIndex + 1} ${product.productType}`}
                        value={quantity}
                        onChange={(event) =>
                          updateQuantity(productIndex, columnIndex, event.target.value)
                        }
                        className="w-full rounded-md border border-slate-300 px-2 py-2 text-center focus:border-[#2e9e6b] focus:outline-none"
                      />
                    </td>
                  ))}
                  <td className="px-2 py-2">
                    <input
                      type="text"
                      aria-label={`Keterangan ${product.productType}`}
                      value={product.notes}
                      onChange={(event) => updateNotes(productIndex, event.target.value)}
                      className="w-full rounded-md border border-slate-300 px-3 py-2 focus:border-[#2e9e6b] focus:outline-none"
                      placeholder="Opsional"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-col-reverse gap-3 border-t px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit("draft")}
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60"
          >
            {saving ? "Menyimpan..." : initialReport ? "Simpan Perubahan sebagai Draft" : "Simpan Draft"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit("submitted")}
            className="rounded-lg bg-[#247f58] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1d6d4b] disabled:opacity-60"
          >
            {saving ? "Menyimpan..." : initialReport ? "Perbarui & Submit" : "Submit Laporan"}
          </button>
        </div>
      </section>
    </div>
  );
}
