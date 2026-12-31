"use client";

import { useMemo, useState } from "react";
import { Download, Minus, Plus } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import { extractApiError } from "@/lib/operationsApiError";
import { useFormDraftAutoSave } from "@/lib/useFormDraftAutoSave";
import DraftAutoSaveBanner from "@/components/operations/DraftAutoSaveBanner";
import type { OperationsReport } from "@/types/operations";
import {
  handoverProductTypes,
  type ProductionHandover,
  type ProductionHandoverItem,
  type ProductionHandoverRecording,
} from "@/types/productionHandover";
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
  FormErrorAlert,
} from "@/components/ui";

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

function getCurrentLocalTimeHHMM(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

const DEFAULT_HANDOVER_GIVER = "SPV";
const DEFAULT_HANDOVER_RECEIVER = "Admin Gudang";

export default function ProductionHandoverForm({
  onSave,
  initialReport,
}: {
  onSave: (data: ProductionHandoverFormData) => Promise<void>;
  initialReport?: OperationsReport;
}) {
  const { data } = useOperations();
  const realEmployees = useMemo(
    () => data.employees.filter((employee) => !employee.isTestRecord),
    [data.employees],
  );
  const [reportDate, setReportDate] = useState(
    () => initialReport?.reportDate ?? getLocalDateString(),
  );
  const createInitialRecordings = (): ProductionHandoverRecording[] => {
    const handover = initialReport?.productionHandover;
    const columnCount = handover?.quantityColumnCount ?? 1;
    return Array.from({ length: columnCount }, (_, index) => {
      const savedRecording = handover?.recordings?.[index];
      if (savedRecording) {
        return {
          time: savedRecording.time,
          giver: savedRecording.giver || DEFAULT_HANDOVER_GIVER,
          receiver: savedRecording.receiver || DEFAULT_HANDOVER_RECEIVER,
        };
      }

      const hasSavedQuantity =
        handover?.items.some((item) => (item.quantities[index] ?? 0) > 0) ??
        false;
      return {
        time: handover ? "" : getCurrentLocalTimeHHMM(),
        giver: handover
          ? hasSavedQuantity
            ? (handover.giver || DEFAULT_HANDOVER_GIVER)
            : DEFAULT_HANDOVER_GIVER
          : DEFAULT_HANDOVER_GIVER,
        receiver: handover
          ? hasSavedQuantity
            ? (handover.receiver || DEFAULT_HANDOVER_RECEIVER)
            : DEFAULT_HANDOVER_RECEIVER
          : DEFAULT_HANDOVER_RECEIVER,
      };
    });
  };

  const createInitialProducts = (): ProductValues[] => {
    const columnCount = initialReport?.productionHandover?.quantityColumnCount ?? 1;
    return handoverProductTypes.map((productType) => {
      const saved = initialReport?.productionHandover?.items.find(
        (item) => item.productType === productType,
      );
      return {
        productType,
        quantities:
          saved?.quantities.map((quantity) =>
            quantity === null ? "" : String(quantity),
          ) ?? Array.from({ length: columnCount }, () => ""),
        notes: saved?.notes ?? "",
      };
    });
  };

  const [recordings, setRecordings] = useState<ProductionHandoverRecording[]>(
    createInitialRecordings,
  );
  const [products, setProducts] = useState<ProductValues[]>(
    createInitialProducts,
  );
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [errorDetails, setErrorDetails] = useState<string[]>([]);
  const [pullNotice, setPullNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const reportFormError = (message: string, details: string[] = []) => {
    setError(message);
    setErrorDetails(details);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };
  const quantityColumnCount = recordings.length;

  const draftState = useMemo(
    () => ({ reportDate, recordings, products }),
    [products, recordings, reportDate],
  );

  const {
    savedAt: draftSavedAt,
    restored: draftRestored,
    clearDraft,
  } = useFormDraftAutoSave<typeof draftState>({
    storageKey: `production-handover:${initialReport?.id ?? "new"}`,
    state: draftState,
    dirty,
    onRestore: (draft) => {
      if (typeof draft.reportDate === "string" && draft.reportDate) {
        setReportDate(draft.reportDate);
      }
      if (Array.isArray(draft.recordings) && draft.recordings.length > 0) {
        setRecordings(
          draft.recordings.map((rec) => ({
            time: typeof rec?.time === "string" ? rec.time : "",
            giver:
              typeof rec?.giver === "string" && rec.giver.trim()
                ? rec.giver
                : DEFAULT_HANDOVER_GIVER,
            receiver:
              typeof rec?.receiver === "string" && rec.receiver.trim()
                ? rec.receiver
                : DEFAULT_HANDOVER_RECEIVER,
          })),
        );
      }
      if (Array.isArray(draft.products) && draft.products.length > 0) {
        const colCount =
          Array.isArray(draft.recordings) && draft.recordings.length > 0
            ? draft.recordings.length
            : (draft.products[0]?.quantities?.length ?? 1);
        setProducts(
          handoverProductTypes.map((productType) => {
            const found = draft.products.find(
              (item) => item.productType === productType,
            );
            return {
              productType,
              quantities: Array.from({ length: colCount }, (_, idx) =>
                typeof found?.quantities?.[idx] === "string"
                  ? found.quantities[idx]
                  : "",
              ),
              notes: typeof found?.notes === "string" ? found.notes : "",
            };
          }),
        );
      }
    },
  });

  const handleResetLocalDraft = () => {
    clearDraft({ resetBaseline: true });
    setDirty(false);
    setReportDate(initialReport?.reportDate ?? getLocalDateString());
    setRecordings(createInitialRecordings());
    setProducts(createInitialProducts());
    setPullNotice("");
    setError("");
    setErrorDetails([]);
  };

  const productionTotalsForDate = useMemo(() => {
    const totals: Partial<Record<ProductionHandoverItem["productType"], number>> = {};
    const addTotal = (
      key: ProductionHandoverItem["productType"],
      amount: number | null | undefined,
    ) => {
      if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
        return;
      }
      totals[key] = (totals[key] ?? 0) + amount;
    };

    const sameDayReports = data.reports.filter(
      (report) => report.reportDate === reportDate,
    );

    // 1. Primary source: Daily Production Reports (Tapioka, Maizena RK, Sagu)
    for (const report of sameDayReports) {
      if (report.tapiocaProduction?.products) {
        for (const item of report.tapiocaProduction.products) {
          if (item.productType === "Tepung Tapioka 1 kg") {
            addTotal("1 kg", item.sacks);
          } else if (item.productType === "Tepung Tapioka 500 gr") {
            addTotal("500 gr", item.sacks);
          } else if (item.productType === "Tepung Tapioka 2 kg") {
            addTotal("2 kg", item.sacks);
          }
        }
      }
      if (report.tapiocaProduction?.kanjiReworkProducts) {
        let reworkTotal = 0;
        for (const item of report.tapiocaProduction.kanjiReworkProducts) {
          if (
            typeof item.totalResult === "number" &&
            Number.isFinite(item.totalResult) &&
            item.totalResult > 0
          ) {
            reworkTotal += item.totalResult;
          }
        }
        if (reworkTotal > 0) {
          addTotal("Total Kanji Perbaikan", Math.round(reworkTotal));
        }
      }
      if (report.maizenaProduction?.products) {
        for (const item of report.maizenaProduction.products) {
          if (item.productType === "Maizena Rumah Kelinci 200 gr") {
            addTotal("Maizena 200 gr", item.dus);
          } else if (item.productType === "Maizena Rumah Kelinci 1 kg") {
            addTotal("Maizena 1 kg", item.dus);
          }
        }
      }
      if (report.saguProduction?.products) {
        for (const item of report.saguProduction.products) {
          addTotal("Sagu Merpati", item.dus);
        }
      }
    }

    // 2. Fallback per variant: Timbangan Hasil Produksi when production report for that variant isn't submitted yet
    const hasFromProduction: Partial<
      Record<ProductionHandoverItem["productType"], boolean>
    > = {
      "1 kg": Boolean(totals["1 kg"]),
      "500 gr": Boolean(totals["500 gr"]),
      "2 kg": Boolean(totals["2 kg"]),
      "Maizena 200 gr": Boolean(totals["Maizena 200 gr"]),
      "Maizena 1 kg": Boolean(totals["Maizena 1 kg"]),
      "Sagu Merpati": Boolean(totals["Sagu Merpati"]),
    };
    for (const report of sameDayReports) {
      if (!report.productionWeighing?.products) continue;
      for (const item of report.productionWeighing.products) {
        const sumZak = item.palletRecords.reduce(
          (acc, rec) => acc + (Number(rec.quantityZak) || 0),
          0,
        );
        if (sumZak <= 0) continue;
        if (
          item.productType === "Tepung Tapioka 1 kg" &&
          !hasFromProduction["1 kg"]
        ) {
          addTotal("1 kg", sumZak);
        } else if (
          item.productType === "Tepung Tapioka 500 gr" &&
          !hasFromProduction["500 gr"]
        ) {
          addTotal("500 gr", sumZak);
        } else if (
          item.productType === "Tepung Tapioka 2 kg" &&
          !hasFromProduction["2 kg"]
        ) {
          addTotal("2 kg", sumZak);
        } else if (
          item.productType === "Maizena Rumah Kelinci 200 gr" &&
          !hasFromProduction["Maizena 200 gr"]
        ) {
          addTotal("Maizena 200 gr", sumZak);
        } else if (
          item.productType === "Maizena Rumah Kelinci 1 kg" &&
          !hasFromProduction["Maizena 1 kg"]
        ) {
          addTotal("Maizena 1 kg", sumZak);
        } else if (
          item.productType.startsWith("Sagu Merpati") &&
          !hasFromProduction["Sagu Merpati"]
        ) {
          addTotal("Sagu Merpati", sumZak);
        }
      }
    }

    return totals;
  }, [data.reports, reportDate]);

  const detectedProductionEntries = handoverProductTypes
    .map((productType) => ({
      productType,
      quantity: productionTotalsForDate[productType] ?? 0,
    }))
    .filter((entry) => entry.quantity > 0);

  const pullTotalsIntoHandover = () => {
    if (detectedProductionEntries.length === 0) return;
    // Pick the first column that currently has no quantities, otherwise column 0
    let targetCol = 0;
    for (let idx = 0; idx < quantityColumnCount; idx += 1) {
      const hasAny = products.some(
        (product) => (Number(product.quantities[idx]) || 0) > 0,
      );
      if (!hasAny) {
        targetCol = idx;
        break;
      }
    }

    setDirty(true);
    setProducts((current) =>
      current.map((product) => {
        const pulled = productionTotalsForDate[product.productType];
        if (!pulled) return product;
        return {
          ...product,
          quantities: product.quantities.map((qty, idx) =>
            idx === targetCol ? String(pulled) : qty,
          ),
        };
      }),
    );
    setPullNotice(
      `Berhasil menarik ${detectedProductionEntries.length} total produk dari laporan tanggal ${reportDate} ke Pencatatan ${targetCol + 1}.`,
    );
  };

  const updateQuantity = (
    productIndex: number,
    columnIndex: number,
    value: string,
  ) => {
    setDirty(true);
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
    setDirty(true);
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
    setDirty(true);
    setRecordings((current) =>
      current.map((recording, index) =>
        index === recordingIndex ? { ...recording, [field]: value } : recording,
      ),
    );
  };

  const columnHasQuantity = (columnIndex: number) =>
    products.some((product) => Number(product.quantities[columnIndex]) > 0);

  const addQuantityColumn = () => {
    setDirty(true);
    setProducts((current) =>
      current.map((product) => ({
        ...product,
        quantities: [...product.quantities, ""],
      })),
    );
    setRecordings((current) => {
      const previous = current[current.length - 1];
      return [
        ...current,
        {
          time: getCurrentLocalTimeHHMM(),
          giver: previous?.giver || DEFAULT_HANDOVER_GIVER,
          receiver: previous?.receiver || DEFAULT_HANDOVER_RECEIVER,
        },
      ];
    });
  };

  const removeQuantityColumn = () => {
    if (quantityColumnCount <= 1) return;
    setDirty(true);
    setProducts((current) =>
      current.map((product) => ({
        ...product,
        quantities: product.quantities.slice(0, -1),
      })),
    );
    setRecordings((current) => current.slice(0, -1));
  };

  const submit = async (status: ProductionHandoverFormData["status"]) => {
    const issues: string[] = [];
    if (!reportDate) {
      issues.push("Tanggal laporan wajib diisi.");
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
          issues.push(
            `${product.productType} (Quantity ${columnIndex + 1}): harus berupa bilangan bulat 0 atau lebih.`,
          );
          quantities.push(null);
          continue;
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
      issues.push("Rincian hasil produksi: isi minimal 1 quantity lebih dari 0.");
    }

    const savedRecordings: ProductionHandoverRecording[] = [];
    for (const [index, recording] of recordings.entries()) {
      const hasQuantityInColumn = items.some(
        (item) => (item.quantities[index] ?? 0) > 0,
      );
      const time = recording.time.trim();
      const recordingGiver = recording.giver.trim();
      const recordingReceiver = recording.receiver.trim();

      if (!hasQuantityInColumn) {
        savedRecordings.push({ time: "", giver: "", receiver: "" });
        continue;
      }

      const missingParts: string[] = [];
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
        missingParts.push("jam pencatatan (format HH:MM)");
      }
      if (!recordingGiver) missingParts.push("pemberi (SPV)");
      if (!recordingReceiver) missingParts.push("penerima (Admin Gudang)");
      if (missingParts.length > 0) {
        issues.push(
          `Pencatatan ${index + 1}: lengkapi ${missingParts.join(", ")}.`,
        );
      }

      savedRecordings.push({
        time,
        giver: recordingGiver,
        receiver: recordingReceiver,
      });
    }

    if (issues.length > 0) {
      reportFormError(
        "Belum dapat disimpan — periksa bagian berikut terlebih dahulu:",
        issues,
      );
      return;
    }

    const firstCompletedRecordingIndex = recordings.findIndex((_, index) =>
      items.some((item) => (item.quantities[index] ?? 0) > 0),
    );
    const firstCompletedRecording =
      savedRecordings[firstCompletedRecordingIndex];

    setError("");
    setErrorDetails([]);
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
      clearDraft();
      setDirty(false);
    } catch (saveError) {
      const apiErr = extractApiError(
        saveError,
        "Laporan gagal disimpan. Silakan coba kembali.",
      );
      reportFormError(apiErr.message, apiErr.details);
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
      <FormErrorAlert message={error} details={errorDetails} />

      <Card>
        <CardHeader
          title={
            initialReport
              ? "Edit Informasi Serah Terima"
              : "Informasi Serah Terima"
          }
          description="Pilih tanggal pencatatan serah terima hasil produksi."
        />
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <FieldLabel label="Tanggal laporan" required>
            <input
              type="date"
              required
              value={reportDate}
              onChange={(event) => {
                setReportDate(event.target.value);
                setPullNotice("");
              }}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>
          {detectedProductionEntries.length > 0 && (
            <div className="flex flex-col justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 sm:col-span-2 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-950">
                  Data Produksi / Timbangan {reportDate} Tersedia
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-800">
                  {detectedProductionEntries
                    .map(
                      (entry) =>
                        `${entry.productType}: ${entry.quantity.toLocaleString("id-ID")}`,
                    )
                    .join(" · ")}
                </p>
              </div>
              <Button
                type="button"
                variant="success"
                size="sm"
                onClick={pullTotalsIntoHandover}
                disabled={saving}
                className="shrink-0"
              >
                <Download size={14} /> Tarik Otomatis
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {pullNotice && <Alert tone="success">{pullNotice}</Alert>}

      <Card>
        <CardHeader
          title="Rincian Hasil Produksi"
          description="Setiap pencatatan memiliki jam serta nama pemberi dan penerima. Quantity berulang tampil pada kolom terpisah."
          action={
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={removeQuantityColumn}
                disabled={quantityColumnCount <= 1 || saving}
              >
                <Minus size={14} /> Hapus Kolom
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={addQuantityColumn}
                disabled={saving}
              >
                <Plus size={14} /> Tambah Pencatatan
              </Button>
            </div>
          }
        />

        <div className="grid gap-4 border-b border-slate-100 bg-slate-50/60 p-5 md:grid-cols-2">
          {recordings.map((recording, index) => {
            const hasQuantity = columnHasQuantity(index);
            return (
              <fieldset
                key={index}
                className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3"
              >
                <legend className="px-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Pencatatan {index + 1}
                </legend>
                <FieldLabel label="Jam" required={hasQuantity}>
                  <input
                    type="time"
                    required={hasQuantity}
                    value={recording.time}
                    onChange={(event) =>
                      updateRecording(index, "time", event.target.value)
                    }
                    className={`${controlCompactClass} min-h-9`}
                  />
                </FieldLabel>
                <FieldLabel label="Pemberi (SPV)" required={hasQuantity}>
                  <select
                    required={hasQuantity}
                    value={recording.giver}
                    onChange={(event) =>
                      updateRecording(index, "giver", event.target.value)
                    }
                    className={`${controlCompactClass} min-h-9`}
                  >
                    <option value={DEFAULT_HANDOVER_GIVER}>SPV</option>
                    {recording.giver &&
                      recording.giver !== DEFAULT_HANDOVER_GIVER &&
                      !realEmployees.some((e) => e.name === recording.giver) && (
                        <option value={recording.giver}>{recording.giver}</option>
                      )}
                    {realEmployees.length > 0 && (
                      <optgroup label="Atau pilih nama pegawai">
                        {realEmployees.map((employee) => (
                          <option key={employee.id} value={employee.name}>
                            {employee.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </FieldLabel>
                <FieldLabel label="Penerima (Admin Gudang)" required={hasQuantity}>
                  <select
                    required={hasQuantity}
                    value={recording.receiver}
                    onChange={(event) =>
                      updateRecording(index, "receiver", event.target.value)
                    }
                    className={`${controlCompactClass} min-h-9`}
                  >
                    <option value={DEFAULT_HANDOVER_RECEIVER}>
                      Admin Gudang
                    </option>
                    {recording.receiver &&
                      recording.receiver !== DEFAULT_HANDOVER_RECEIVER &&
                      !realEmployees.some(
                        (e) => e.name === recording.receiver,
                      ) && (
                        <option value={recording.receiver}>
                          {recording.receiver}
                        </option>
                      )}
                    {realEmployees.length > 0 && (
                      <optgroup label="Atau pilih nama pegawai">
                        {realEmployees.map((employee) => (
                          <option key={employee.id} value={employee.name}>
                            {employee.name}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </FieldLabel>
              </fieldset>
            );
          })}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="sticky left-0 z-10 min-w-48 bg-slate-50 px-4 py-3 text-left">
                  Jenis produk
                </th>
                {Array.from({ length: quantityColumnCount }, (_, index) => (
                  <th key={index} className="min-w-32 px-3 py-3 text-center">
                    {recordings[index].time
                      ? `Jam ${recordings[index].time}`
                      : `Pencatatan ${index + 1}`}
                  </th>
                ))}
                <th className="min-w-60 px-3 py-3 text-left">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((product, productIndex) => (
                <tr key={product.productType}>
                  <th className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-medium text-slate-800">
                    {product.productType}
                  </th>
                  {product.quantities.map((quantity, columnIndex) => (
                    <td key={columnIndex} className="px-2 py-2">
                      <input
                        type="number"
                        min="0"
                        onFocus={(event) => event.currentTarget.select()}
                        step="1"
                        aria-label={`Quantity pencatatan ${columnIndex + 1} ${product.productType}`}
                        value={quantity}
                        onChange={(event) =>
                          updateQuantity(
                            productIndex,
                            columnIndex,
                            event.target.value,
                          )
                        }
                        className={`${controlCompactClass} tabular min-h-9 text-center`}
                      />
                    </td>
                  ))}
                  <td className="px-2 py-2">
                    <input
                      type="text"
                      aria-label={`Keterangan ${product.productType}`}
                      value={product.notes}
                      onChange={(event) =>
                        updateNotes(productIndex, event.target.value)
                      }
                      className={`${controlCompactClass} min-h-9`}
                      placeholder="Opsional"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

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
              ? "Menyimpan..."
              : initialReport
                ? "Perbarui & Submit"
                : "Submit Laporan"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
