"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import { getReporterNameForRole } from "@/lib/authRoles";
import { extractApiError } from "@/lib/operationsApiError";
import { useFormDraftAutoSave } from "@/lib/useFormDraftAutoSave";
import DraftAutoSaveBanner from "@/components/operations/DraftAutoSaveBanner";
import type { OperationsReport } from "@/types/operations";
import {
  productionWeighingProductTypes,
  type ProductionWeighing,
  type ProductionWeighingProductType,
} from "@/types/productionWeighing";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
  FormErrorAlert,
} from "@/components/ui";
import { getReportStatusLabel } from "@/components/reports/ReportStatusBadge";

const reportSlug = "timbangan-hasil-produksi";

type PalletFormValue = {
  palletLabel: string;
  quantityZak: string;
};

type PalletInputField = keyof PalletFormValue;

type ProductFormValue = {
  productType: ProductionWeighingProductType;
  palletRecords: PalletFormValue[];
};

type PendingPalletFocus = {
  productIndex: number;
  palletIndex: number;
  field: PalletInputField;
};

export interface ProductionWeighingFormData {
  reportDate: string;
  submittedBy: string;
  status: "draft" | "submitted";
  productionWeighing: ProductionWeighing;
}

function findReportForDate(
  reports: OperationsReport[],
  reportDate: string,
): OperationsReport | undefined {
  return reports.find(
    (report) =>
      report.reportTypeSlug === reportSlug &&
      report.reportDate === reportDate &&
      report.productionWeighing,
  );
}

function createFormValues(
  reportDate: string,
  reports: OperationsReport[],
  initialReport?: OperationsReport,
): ProductFormValue[] {
  const savedReport =
    initialReport?.reportDate === reportDate
      ? initialReport
      : findReportForDate(reports, reportDate);

  return productionWeighingProductTypes.map((productType) => ({
    productType,
    palletRecords:
      savedReport?.productionWeighing?.products
        .find((product) => product.productType === productType)
        ?.palletRecords.map((record) => ({
          palletLabel: record.palletLabel,
          quantityZak: String(record.quantityZak),
        })) ?? [],
  }));
}

export default function ProductionWeighingForm({
  onSave,
  onCancel,
  initialReport,
}: {
  onSave: (
    data: ProductionWeighingFormData,
    dailyReport?: OperationsReport,
  ) => Promise<void>;
  onCancel: () => void;
  initialReport?: OperationsReport;
}) {
  const { role } = useAuthSession();
  const { data } = useOperations();
  const initialDate = initialReport?.reportDate ?? getLocalDateString();
  const [reportDate, setReportDate] = useState(initialDate);
  const [products, setProducts] = useState(() =>
    createFormValues(initialDate, data.reports, initialReport),
  );
  const [activeProductIndex, setActiveProductIndex] = useState(() => {
    const initial = createFormValues(initialDate, data.reports, initialReport);
    const firstWithData = initial.findIndex((p) => p.palletRecords.length > 0);
    return firstWithData >= 0 ? firstWithData : 0;
  });
  const palletInputRefs = useRef(new Map<string, HTMLInputElement>());
  const pendingPalletFocus = useRef<PendingPalletFocus | null>(null);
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

  const draftState = useMemo(
    () => ({ reportDate, activeProductIndex, products }),
    [activeProductIndex, products, reportDate],
  );

  const {
    savedAt: draftSavedAt,
    restored: draftRestored,
    flushDraft,
    clearDraft,
  } = useFormDraftAutoSave<typeof draftState>({
    storageKey: `weighing:${initialReport?.id ?? "new"}`,
    state: draftState,
    dirty,
    onRestore: (draft) => {
      if (typeof draft.reportDate === "string" && draft.reportDate) {
        setReportDate(draft.reportDate);
      }
      if (typeof draft.activeProductIndex === "number") {
        setActiveProductIndex(
          Math.min(
            Math.max(0, draft.activeProductIndex),
            productionWeighingProductTypes.length - 1,
          ),
        );
      }
      if (Array.isArray(draft.products)) {
        setProducts(
          productionWeighingProductTypes.map((productType) => {
            const found = draft.products.find(
              (item) => item.productType === productType,
            );
            return found ?? { productType, palletRecords: [] };
          }),
        );
      }
    },
  });

  const handleResetLocalDraft = () => {
    clearDraft({ resetBaseline: true });
    setDirty(false);
    setReportDate(initialDate);
    setProducts(createFormValues(initialDate, data.reports, initialReport));
    setActiveProductIndex(0);
    setError("");
    setErrorDetails([]);
  };

  useEffect(() => {
    const pendingFocus = pendingPalletFocus.current;
    if (!pendingFocus) return;

    const input = palletInputRefs.current.get(
      `${pendingFocus.productIndex}:${pendingFocus.palletIndex}:${pendingFocus.field}`,
    );
    input?.focus();
    pendingPalletFocus.current = null;
  }, [products]);

  const dailyReport =
    initialReport?.reportDate === reportDate
      ? initialReport
      : findReportForDate(data.reports, reportDate);
  const submittedBy = dailyReport?.submittedBy ?? getReporterNameForRole(role);
  const canEditDailyReport =
    !dailyReport ||
    dailyReport.status === "draft" ||
    dailyReport.status === "revision_requested";

  const updatePallet = (
    productIndex: number,
    palletIndex: number,
    field: keyof PalletFormValue,
    value: string,
  ) => {
    setDirty(true);
    setProducts((current) =>
      current.map((product, currentProductIndex) =>
        currentProductIndex !== productIndex
          ? product
          : {
              ...product,
              palletRecords: product.palletRecords.map((record, currentIndex) =>
                currentIndex === palletIndex
                  ? { ...record, [field]: value }
                  : record,
              ),
            },
      ),
    );
  };

  const addPallet = (
    productIndex: number,
    focusField: PalletInputField = "quantityZak",
  ) => {
    setDirty(true);
    setProducts((current) => {
      const target = current[productIndex];
      const nextIndex = target ? target.palletRecords.length : 0;
      pendingPalletFocus.current = {
        productIndex,
        palletIndex: nextIndex,
        field: focusField,
      };
      return current.map((product, currentProductIndex) => {
        if (currentProductIndex !== productIndex) return product;
        const existingLabels = new Set(
          product.palletRecords.map((record) =>
            record.palletLabel.trim().toLocaleLowerCase(),
          ),
        );
        let nextNumber = 1;
        while (existingLabels.has(`palet ${nextNumber}`)) nextNumber += 1;
        return {
          ...product,
          palletRecords: [
            ...product.palletRecords,
            { palletLabel: `Palet ${nextNumber}`, quantityZak: "" },
          ],
        };
      });
    });
  };

  const handlePalletInputKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    productIndex: number,
    palletIndex: number,
    field: PalletInputField,
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();

    const product = products[productIndex];
    const nextPalletIndex = palletIndex + 1;
    if (nextPalletIndex < product.palletRecords.length) {
      palletInputRefs.current
        .get(`${productIndex}:${nextPalletIndex}:${field}`)
        ?.focus();
      return;
    }

    if (!canEditDailyReport || product.palletRecords.length >= 200) return;

    addPallet(productIndex, field);
  };

  const setPalletInputRef = (
    productIndex: number,
    palletIndex: number,
    field: PalletInputField,
    input: HTMLInputElement | null,
  ) => {
    const key = `${productIndex}:${palletIndex}:${field}`;
    if (input) palletInputRefs.current.set(key, input);
    else palletInputRefs.current.delete(key);
  };

  const removePallet = (productIndex: number, palletIndex: number) => {
    setDirty(true);
    setProducts((current) =>
      current.map((product, currentProductIndex) =>
        currentProductIndex !== productIndex
          ? product
          : {
              ...product,
              palletRecords: product.palletRecords.filter(
                (_, currentIndex) => currentIndex !== palletIndex,
              ),
            },
      ),
    );
  };

  const changeReportDate = (nextDate: string) => {
    setReportDate(nextDate);
    setError("");
    setErrorDetails([]);
    if (initialReport) {
      setDirty(true);
      return;
    }
    setProducts(createFormValues(nextDate, data.reports, initialReport));
    setDirty(false);
  };

  const submit = async (status: ProductionWeighingFormData["status"]) => {
    const issues: string[] = [];
    if (!reportDate) {
      issues.push("Tanggal laporan wajib diisi.");
    }

    const existingReport =
      initialReport?.reportDate === reportDate
        ? initialReport
        : findReportForDate(data.reports, reportDate);
    if (
      initialReport &&
      existingReport &&
      existingReport.id !== initialReport.id
    ) {
      issues.push("Tanggal tersebut sudah memiliki laporan timbangan produksi.");
    }
    if (
      existingReport &&
      existingReport.status !== "draft" &&
      existingReport.status !== "revision_requested"
    ) {
      issues.push(
        `Laporan tanggal ${reportDate} sudah dikirim dan tidak dapat ditimpa.`,
      );
    }

    const parsedProducts: ProductionWeighing["products"] = [];
    for (const product of products) {
      const palletRecords: ProductionWeighing["products"][number]["palletRecords"] =
        [];
      const palletLabels = new Set<string>();

      for (const [recordIdx, record] of product.palletRecords.entries()) {
        const palletLabel = record.palletLabel.trim();
        const hasLabel = palletLabel.length > 0;
        const hasQuantity = record.quantityZak.trim().length > 0;
        if (!hasLabel && !hasQuantity) continue;
        if (!hasLabel || !hasQuantity) {
          const missingPart = !hasLabel ? "nomor palet" : "jumlah timbangan (zak)";
          issues.push(
            `${product.productType} baris ${recordIdx + 1}: lengkapi ${missingPart}.`,
          );
          continue;
        }

        const quantityZak = Number(record.quantityZak);
        if (
          !Number.isSafeInteger(quantityZak) ||
          quantityZak < 1 ||
          quantityZak > 9_999_999
        ) {
          issues.push(
            `${product.productType} (${palletLabel}): timbangan harus berupa bilangan bulat minimal 1 zak.`,
          );
          continue;
        }

        const normalizedLabel = palletLabel.toLocaleLowerCase();
        if (palletLabels.has(normalizedLabel)) {
          issues.push(
            `${product.productType}: nomor palet "${palletLabel}" tercatat lebih dari sekali.`,
          );
          continue;
        }
        palletLabels.add(normalizedLabel);
        palletRecords.push({ palletLabel, quantityZak });
      }

      parsedProducts.push({ productType: product.productType, palletRecords });
    }

    if (
      status === "submitted" &&
      !parsedProducts.some((product) => product.palletRecords.length > 0)
    ) {
      issues.push("Isi minimal satu data palet sebelum mengirim laporan.");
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
      await onSave(
        {
          reportDate,
          submittedBy: submittedBy.trim(),
          status,
          productionWeighing: { products: parsedProducts },
        },
        existingReport,
      );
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
    <div className="mx-auto max-w-5xl space-y-5">
      <DraftAutoSaveBanner
        savedAt={draftSavedAt}
        restored={draftRestored}
        onResetDraft={handleResetLocalDraft}
      />
      <FormErrorAlert message={error} details={errorDetails} />

      <Card>
        <CardHeader
          title={
            dailyReport
              ? "Edit Laporan Harian Timbangan Hasil Produksi"
              : "Laporan Harian Timbangan Hasil Produksi"
          }
          description="Catat semua produk dalam satu laporan. Tekan Enter pada baris terakhir untuk menambah palet secara cepat."
        />
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Tanggal laporan" required>
              <input
                type="date"
                required
                value={reportDate}
                onChange={(event) => changeReportDate(event.target.value)}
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
                  <span className="truncate">{submittedBy}</span>
                </span>
                <span className="shrink-0 text-[11px] font-normal text-slate-500">
                  {dailyReport ? "Tercatat" : "Dari akun login"}
                </span>
              </div>
            </div>
          </div>
          {dailyReport && (
            <Alert tone="warning">
              Sudah ada laporan untuk tanggal ini dengan status{" "}
              <strong>{getReportStatusLabel(dailyReport.status)}</strong>.
              {canEditDailyReport
                ? " Perubahan akan memperbarui laporan tersebut."
                : " Laporan hanya dapat dilihat dan tidak bisa ditimpa."}
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Tab / Pill Selector per Produk */}
      <div
        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs"
        role="tablist"
        aria-label="Pilih produk timbangan"
      >
        {products.map((product, idx) => {
          const isSelected = idx === activeProductIndex;
          const totalZak = product.palletRecords.reduce(
            (sum, rec) => sum + (Number(rec.quantityZak) || 0),
            0,
          );
          const count = product.palletRecords.length;
          return (
            <button
              key={product.productType}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveProductIndex(idx)}
              className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                isSelected
                  ? "bg-navy-900 text-white shadow-xs"
                  : "bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <span>{product.productType}</span>
              {count > 0 && (
                <span
                  className={`tabular rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    isSelected
                      ? "bg-emerald-400/25 text-emerald-200"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {count} palet · {totalZak.toLocaleString("id-ID")} zak
                </span>
              )}
            </button>
          );
        })}
      </div>

      {(() => {
        const product = products[activeProductIndex] ?? products[0];
        const productIndex = activeProductIndex;
        const productTotalZak = product.palletRecords.reduce(
          (sum, rec) => sum + (Number(rec.quantityZak) || 0),
          0,
        );
        return (
          <Card key={product.productType}>
            <CardHeader
              title={product.productType}
              description={`${product.palletRecords.length} palet tercatat · Total ${productTotalZak.toLocaleString("id-ID")} zak · Tekan Enter pada baris terakhir untuk menambah palet.`}
              action={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => addPallet(productIndex)}
                  disabled={
                    !canEditDailyReport || product.palletRecords.length >= 200
                  }
                >
                  <Plus size={14} /> Tambah Palet
                </Button>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Nomor / label palet</th>
                    <th className="px-4 py-3">Timbangan (zak)</th>
                    <th className="w-24 px-5 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {product.palletRecords.map((record, palletIndex) => (
                    <tr key={palletIndex}>
                      <td className="px-5 py-2">
                        <input
                          type="text"
                          maxLength={80}
                          value={record.palletLabel}
                          ref={(input) =>
                            setPalletInputRef(
                              productIndex,
                              palletIndex,
                              "palletLabel",
                              input,
                            )
                          }
                          onKeyDown={(event) =>
                            handlePalletInputKeyDown(
                              event,
                              productIndex,
                              palletIndex,
                              "palletLabel",
                            )
                          }
                          onChange={(event) =>
                            updatePallet(
                              productIndex,
                              palletIndex,
                              "palletLabel",
                              event.target.value,
                            )
                          }
                          disabled={!canEditDailyReport}
                          aria-label={`${product.productType} nomor palet ${palletIndex + 1}`}
                          className={`${controlCompactClass} min-h-9`}
                        />
                      </td>
                      <td className="px-4 py-2">
                        <input
                          type="number"
                          min="1"
                          max="9999999"
                          step="1"
                          value={record.quantityZak}
                          ref={(input) =>
                            setPalletInputRef(
                              productIndex,
                              palletIndex,
                              "quantityZak",
                              input,
                            )
                          }
                          onFocus={(event) => event.currentTarget.select()}
                          onKeyDown={(event) =>
                            handlePalletInputKeyDown(
                              event,
                              productIndex,
                              palletIndex,
                              "quantityZak",
                            )
                          }
                          onChange={(event) =>
                            updatePallet(
                              productIndex,
                              palletIndex,
                              "quantityZak",
                              event.target.value,
                            )
                          }
                          disabled={!canEditDailyReport}
                          aria-label={`${product.productType} timbangan palet ${record.palletLabel || palletIndex + 1} dalam zak`}
                          className={`${controlCompactClass} tabular min-h-9`}
                        />
                      </td>
                      <td className="px-5 py-2 text-right">
                        <Button
                          variant="danger-outline"
                          size="xs"
                          onClick={() => removePallet(productIndex, palletIndex)}
                          disabled={!canEditDailyReport}
                          aria-label={`Hapus palet ${palletIndex + 1}`}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {!product.palletRecords.length && (
                    <tr>
                      <td
                        colSpan={3}
                        className="px-5 py-4 text-xs text-slate-500"
                      >
                        Belum ada catatan palet untuk produk ini. Klik{" "}
                        <strong>+ Tambah Palet</strong> untuk mulai mencatat.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        );
      })()}

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/95 px-5 py-3.5 shadow-md backdrop-blur-xs">
        <p className="tabular text-xs font-medium text-slate-600">
          Total semua produk:{" "}
          <strong className="text-slate-900">
            {products.reduce((s, p) => s + p.palletRecords.length, 0)} palet
          </strong>{" "}
          ·{" "}
          <strong className="text-emerald-700">
            {products
              .reduce(
                (s, p) =>
                  s +
                  p.palletRecords.reduce(
                    (ps, r) => ps + (Number(r.quantityZak) || 0),
                    0,
                  ),
                0,
              )
              .toLocaleString("id-ID")}{" "}
            zak
          </strong>
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="md"
            onClick={() => {
              flushDraft();
              onCancel();
            }}
            disabled={saving}
          >
            Kembali
          </Button>
          <Button
            variant="secondary"
            size="md"
            onClick={() => void submit("draft")}
            disabled={saving || !canEditDailyReport}
          >
            {saving ? "Menyimpan..." : "Simpan Draft"}
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={() => void submit("submitted")}
            disabled={saving || !canEditDailyReport}
          >
            {saving ? "Menyimpan..." : "Kirim Laporan"}
          </Button>
        </div>
      </div>
    </div>
  );
}
