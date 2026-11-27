"use client";

import { useState } from "react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";
import type { KanjiReworkHandover, KanjiReworkItem } from "@/types/kanjiReworkHandover";

export interface KanjiReworkHandoverFormData {
  reportDate: string;
  status: "draft" | "submitted";
  kanjiReworkHandover: KanjiReworkHandover;
}

type ItemValues = Omit<KanjiReworkItem, "quantity"> & { quantity: string };

const initialItems = (): ItemValues[] => [
  { itemName: "Kanji perbaikan", quantity: "", quantityUnit: "kg", notes: "" },
];

export default function KanjiReworkHandoverForm({
  onSave,
  initialReport,
}: {
  onSave: (data: KanjiReworkHandoverFormData) => Promise<void>;
  initialReport?: OperationsReport;
}) {
  const { data } = useOperations();
  const [reportDate, setReportDate] = useState(
    () => initialReport?.reportDate ?? getLocalDateString(),
  );
  const [giver, setGiver] = useState(
    () => initialReport?.kanjiReworkHandover?.giver ?? "",
  );
  const [receiver, setReceiver] = useState(
    () => initialReport?.kanjiReworkHandover?.receiver ?? "",
  );
  const [receiverConfirmed, setReceiverConfirmed] = useState(
    () => initialReport?.kanjiReworkHandover?.receiverConfirmed ?? false,
  );
  const [items, setItems] = useState<ItemValues[]>(() =>
    initialReport?.kanjiReworkHandover?.items.map((item) => ({
      ...item,
      quantity: String(item.quantity),
    })) ?? initialItems(),
  );
  const [notes, setNotes] = useState(
    () => initialReport?.kanjiReworkHandover?.notes ?? "",
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const updateItem = (index: number, patch: Partial<ItemValues>) => {
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  };

  const submit = async (nextStatus: "draft" | "submitted") => {
    if (!reportDate || !giver.trim() || !receiver.trim()) {
      setError("Tanggal, nama penyerah, dan nama penanggung jawab gudang wajib diisi.");
      return;
    }

    if (nextStatus === "submitted" && !receiverConfirmed) {
      setError("Penanggung jawab gudang harus mengonfirmasi penerimaan sebelum laporan dikirim.");
      return;
    }

    const parsedItems: KanjiReworkItem[] = [];
    for (const [index, item] of items.entries()) {
      const quantity = Number(item.quantity);
      if (
        !item.itemName.trim() ||
        !item.quantity.trim() ||
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        quantity > 9_999_999_999.99 ||
        Number(quantity.toFixed(2)) !== quantity ||
        !item.quantityUnit.trim()
      ) {
        setError(`Periksa kembali nama barang, quantity, dan satuan pada baris ${index + 1}.`);
        return;
      }

      parsedItems.push({
        itemName: item.itemName.trim(),
        quantity,
        quantityUnit: item.quantityUnit.trim(),
        notes: item.notes.trim(),
      });
    }

    setError("");
    setSaving(true);
    try {
      await onSave({
        reportDate,
        status: nextStatus,
        kanjiReworkHandover: {
          giver: giver.trim(),
          receiver: receiver.trim(),
          receiverConfirmed,
          items: parsedItems,
          notes: notes.trim(),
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
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b px-5 py-4">
          <h2 className="font-bold">Informasi Serah Terima</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-3">
          <label className="text-sm font-medium">
            Tanggal laporan *
            <input
              type="date"
              required
              disabled={saving}
              value={reportDate}
              onChange={(event) => setReportDate(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>
          <label className="text-sm font-medium">
            Nama penyerah dari produksi *
            <input
              list="kanji-handover-employees"
              required
              maxLength={120}
              disabled={saving}
              value={giver}
              onChange={(event) => setGiver(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              placeholder="Masukkan nama"
            />
          </label>
          <label className="text-sm font-medium">
            Admin / penanggung jawab gudang barang jadi *
            <input
              list="kanji-handover-employees"
              required
              maxLength={120}
              disabled={saving}
              value={receiver}
              onChange={(event) => setReceiver(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              placeholder="Masukkan nama penerima"
            />
          </label>
          <datalist id="kanji-handover-employees">
            {data.employees.map((employee) => (
              <option key={employee.id} value={employee.name} />
            ))}
          </datalist>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
          <div>
            <h2 className="font-bold">
              {initialReport ? "Edit Rincian Kanji Perbaikan" : "Rincian Kanji Perbaikan"}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Cantumkan nama barang, jumlah, satuan, dan keterangan.
            </p>
          </div>
          <button
            type="button"
            disabled={saving || items.length >= 50}
            onClick={() =>
              setItems((current) => [
                ...current,
                { itemName: "", quantity: "", quantityUnit: "kg", notes: "" },
              ])
            }
            className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            Tambah barang
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] border-collapse text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="w-12 px-3 py-3 text-center">No</th>
                <th className="min-w-52 px-3 py-3 text-left">Nama barang</th>
                <th className="min-w-36 px-3 py-3 text-left">Quantity</th>
                <th className="min-w-32 px-3 py-3 text-left">Satuan</th>
                <th className="min-w-64 px-3 py-3 text-left">Keterangan</th>
                <th className="w-28 px-3 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((item, index) => (
                <tr key={index}>
                  <td className="px-3 py-3 text-center text-slate-500">{index + 1}</td>
                  <td className="px-2 py-2">
                    <input
                      required
                      maxLength={100}
                      disabled={saving}
                      value={item.itemName}
                      onChange={(event) => updateItem(index, { itemName: event.target.value })}
                      aria-label={`Nama barang baris ${index + 1}`}
                      className="w-full rounded-md border border-slate-300 px-3 py-2"
                      placeholder="Kanji perbaikan"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      disabled={saving}
                      value={item.quantity}
                      onChange={(event) => updateItem(index, { quantity: event.target.value })}
                      aria-label={`Quantity baris ${index + 1}`}
                      className="w-full rounded-md border border-slate-300 px-3 py-2"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      required
                      maxLength={30}
                      disabled={saving}
                      value={item.quantityUnit}
                      onChange={(event) => updateItem(index, { quantityUnit: event.target.value })}
                      aria-label={`Satuan baris ${index + 1}`}
                      className="w-full rounded-md border border-slate-300 px-3 py-2"
                      placeholder="kg / karung"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      maxLength={2000}
                      disabled={saving}
                      value={item.notes}
                      onChange={(event) => updateItem(index, { notes: event.target.value })}
                      aria-label={`Keterangan baris ${index + 1}`}
                      className="w-full rounded-md border border-slate-300 px-3 py-2"
                      placeholder="Opsional"
                    />
                  </td>
                  <td className="px-2 py-2 text-center">
                    <button
                      type="button"
                      disabled={saving || items.length === 1}
                      onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))}
                      className="rounded-md border border-slate-300 px-2 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-4 border-t p-5">
          <label className="block text-sm font-medium">
            Keterangan serah terima
            <textarea
              value={notes}
              disabled={saving}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={2000}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
              placeholder="Tambahkan keterangan umum (opsional)"
            />
          </label>
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={receiverConfirmed}
              disabled={saving}
              onChange={(event) => setReceiverConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-emerald-700"
            />
            <span>
              Admin / penanggung jawab gudang barang jadi telah mengetahui dan mengonfirmasi barang diterima.
            </span>
          </label>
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
            {saving ? "Mengirim..." : initialReport ? "Perbarui & Kirim" : "Konfirmasi & Kirim"}
          </button>
        </div>
      </section>
    </div>
  );
}
