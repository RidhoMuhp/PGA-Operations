"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import { useFormDraftAutoSave } from "@/lib/useFormDraftAutoSave";
import DraftAutoSaveBanner from "@/components/operations/DraftAutoSaveBanner";
import type { OperationsReport } from "@/types/operations";
import type {
  KanjiReworkHandover,
  KanjiReworkItem,
} from "@/types/kanjiReworkHandover";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
} from "@/components/ui";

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
  const [items, setItems] = useState<ItemValues[]>(
    () =>
      initialReport?.kanjiReworkHandover?.items.map((item) => ({
        ...item,
        quantity: String(item.quantity),
      })) ?? initialItems(),
  );
  const [notes, setNotes] = useState(
    () => initialReport?.kanjiReworkHandover?.notes ?? "",
  );
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const nameRefs = useRef(new Map<number, HTMLInputElement>());
  const qtyRefs = useRef(new Map<number, HTMLInputElement>());

  const draftState = useMemo(
    () => ({ reportDate, giver, receiver, receiverConfirmed, items, notes }),
    [giver, items, notes, receiver, receiverConfirmed, reportDate],
  );

  const {
    savedAt: draftSavedAt,
    restored: draftRestored,
    clearDraft,
  } = useFormDraftAutoSave<typeof draftState>({
    storageKey: `kanji-rework:${initialReport?.id ?? "new"}`,
    state: draftState,
    dirty,
    onRestore: (draft) => {
      if (typeof draft.reportDate === "string" && draft.reportDate) {
        setReportDate(draft.reportDate);
      }
      if (typeof draft.giver === "string") setGiver(draft.giver);
      if (typeof draft.receiver === "string") setReceiver(draft.receiver);
      if (typeof draft.receiverConfirmed === "boolean") {
        setReceiverConfirmed(draft.receiverConfirmed);
      }
      if (Array.isArray(draft.items) && draft.items.length > 0) {
        setItems(draft.items);
      }
      if (typeof draft.notes === "string") setNotes(draft.notes);
    },
  });

  const handleResetLocalDraft = () => {
    clearDraft({ resetBaseline: true });
    setDirty(false);
    setReportDate(initialReport?.reportDate ?? getLocalDateString());
    setGiver(initialReport?.kanjiReworkHandover?.giver ?? "");
    setReceiver(initialReport?.kanjiReworkHandover?.receiver ?? "");
    setReceiverConfirmed(
      initialReport?.kanjiReworkHandover?.receiverConfirmed ?? false,
    );
    setItems(initialItems());
    setNotes(initialReport?.kanjiReworkHandover?.notes ?? "");
    setError("");
  };

  const handleRowEnter = (
    event: KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    col: "name" | "qty" | "unit" | "notes",
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (col === "name") {
      qtyRefs.current.get(rowIndex)?.focus();
      qtyRefs.current.get(rowIndex)?.select();
      return;
    }
    const nextRow = rowIndex + 1;
    if (nextRow < items.length) {
      nameRefs.current.get(nextRow)?.focus();
    } else if (items.length < 50) {
      setDirty(true);
      setItems((current) => [
        ...current,
        { itemName: "", quantity: "", quantityUnit: "kg", notes: "" },
      ]);
      window.setTimeout(() => {
        nameRefs.current.get(nextRow)?.focus();
      }, 0);
    }
  };

  const updateItem = (index: number, patch: Partial<ItemValues>) => {
    setDirty(true);
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
  };

  const submit = async (nextStatus: "draft" | "submitted") => {
    if (!reportDate || !giver.trim() || !receiver.trim()) {
      setError(
        "Tanggal, nama penyerah, dan nama penanggung jawab gudang wajib diisi.",
      );
      return;
    }

    if (nextStatus === "submitted" && !receiverConfirmed) {
      setError(
        "Penanggung jawab gudang harus mengonfirmasi penerimaan sebelum laporan dikirim.",
      );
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
        setError(
          `Periksa kembali nama barang, quantity, dan satuan pada baris ${index + 1}.`,
        );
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
      clearDraft();
      setDirty(false);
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
      <DraftAutoSaveBanner
        savedAt={draftSavedAt}
        restored={draftRestored}
        onResetDraft={handleResetLocalDraft}
      />
      {error && <Alert tone="danger">{error}</Alert>}

      <Card>
        <CardHeader
          title="Informasi Serah Terima"
          description="Lengkapi tanggal serta nama penyerah dari produksi dan penerima di gudang barang jadi."
        />
        <CardContent className="grid gap-4 sm:grid-cols-3">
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
          <FieldLabel label="Penyerah dari produksi" required>
            <input
              list="kanji-handover-employees"
              required
              maxLength={120}
              disabled={saving}
              value={giver}
              onChange={(event) => setGiver(event.target.value)}
              className={`${controlBaseClass} min-h-10`}
              placeholder="Masukkan nama"
            />
          </FieldLabel>
          <FieldLabel label="Penanggung jawab gudang" required>
            <input
              list="kanji-handover-employees"
              required
              maxLength={120}
              disabled={saving}
              value={receiver}
              onChange={(event) => setReceiver(event.target.value)}
              className={`${controlBaseClass} min-h-10`}
              placeholder="Masukkan nama penerima"
            />
          </FieldLabel>
          <datalist id="kanji-handover-employees">
            {data.employees.map((employee) => (
              <option key={employee.id} value={employee.name} />
            ))}
          </datalist>
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={
            initialReport
              ? "Edit Rincian Kanji Perbaikan"
              : "Rincian Kanji Perbaikan"
          }
          description="Cantumkan nama barang, jumlah, satuan, dan keterangan."
          action={
            <Button
              variant="primary"
              size="sm"
              disabled={saving || items.length >= 50}
              onClick={() =>
                setItems((current) => [
                  ...current,
                  { itemName: "", quantity: "", quantityUnit: "kg", notes: "" },
                ])
              }
            >
              <Plus size={14} /> Tambah Barang
            </Button>
          }
        />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="w-12 px-3 py-3 text-center">No</th>
                <th className="min-w-52 px-3 py-3 text-left">Nama barang</th>
                <th className="min-w-36 px-3 py-3 text-left">Quantity</th>
                <th className="min-w-32 px-3 py-3 text-left">Satuan</th>
                <th className="min-w-60 px-3 py-3 text-left">Keterangan</th>
                <th className="w-20 px-3 py-3 text-right">Aksi</th>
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
                        if (el) nameRefs.current.set(index, el);
                        else nameRefs.current.delete(index);
                      }}
                      required
                      maxLength={100}
                      disabled={saving}
                      value={item.itemName}
                      onKeyDown={(event) => handleRowEnter(event, index, "name")}
                      onChange={(event) =>
                        updateItem(index, { itemName: event.target.value })
                      }
                      aria-label={`Nama barang baris ${index + 1}`}
                      className={`${controlCompactClass} min-h-9`}
                      placeholder="Kanji perbaikan"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      ref={(el) => {
                        if (el) qtyRefs.current.set(index, el);
                        else qtyRefs.current.delete(index);
                      }}
                      required
                      type="number"
                      min="0.01"
                      step="0.01"
                      disabled={saving}
                      value={item.quantity}
                      onFocus={(event) => event.currentTarget.select()}
                      onKeyDown={(event) => handleRowEnter(event, index, "qty")}
                      onChange={(event) =>
                        updateItem(index, { quantity: event.target.value })
                      }
                      aria-label={`Quantity baris ${index + 1}`}
                      className={`${controlCompactClass} tabular min-h-9`}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      required
                      maxLength={30}
                      disabled={saving}
                      value={item.quantityUnit}
                      onKeyDown={(event) => handleRowEnter(event, index, "unit")}
                      onChange={(event) =>
                        updateItem(index, { quantityUnit: event.target.value })
                      }
                      aria-label={`Satuan baris ${index + 1}`}
                      className={`${controlCompactClass} min-h-9`}
                      placeholder="kg / karung"
                    />
                  </td>
                  <td className="px-2 py-2">
                    <input
                      maxLength={2000}
                      disabled={saving}
                      value={item.notes}
                      onKeyDown={(event) => handleRowEnter(event, index, "notes")}
                      onChange={(event) =>
                        updateItem(index, { notes: event.target.value })
                      }
                      aria-label={`Keterangan baris ${index + 1}`}
                      className={`${controlCompactClass} min-h-9`}
                      placeholder="Opsional"
                    />
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      variant="danger-outline"
                      size="xs"
                      disabled={saving || items.length === 1}
                      onClick={() =>
                        setItems((current) =>
                          current.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                      aria-label={`Hapus baris ${index + 1}`}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <CardContent className="space-y-4 border-t border-slate-100">
          <FieldLabel label="Keterangan serah terima">
            <textarea
              value={notes}
              disabled={saving}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={2000}
              className={controlBaseClass}
              placeholder="Tambahkan keterangan umum (opsional)"
            />
          </FieldLabel>
          <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={receiverConfirmed}
              disabled={saving}
              onChange={(event) => setReceiverConfirmed(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-brand-600"
            />
            <span>
              Admin / penanggung jawab gudang barang jadi telah mengetahui dan mengonfirmasi barang diterima.
            </span>
          </label>
        </CardContent>

        <CardFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            size="md"
            disabled={saving}
            onClick={() => void submit("draft")}
          >
            {saving
              ? "Menyimpan..."
              : initialReport
                ? "Simpan Perubahan sebagai Draft"
                : "Simpan Draft"}
          </Button>
          <Button
            variant="primary"
            size="md"
            disabled={saving}
            onClick={() => void submit("submitted")}
          >
            {saving
              ? "Mengirim..."
              : initialReport
                ? "Perbarui & Kirim"
                : "Konfirmasi & Kirim"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
