"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";
import {
  productionWeighingProductTypes,
  type ProductionWeighing,
  type ProductionWeighingProductType,
} from "@/types/productionWeighing";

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
  const { data } = useOperations();
  const initialDate = initialReport?.reportDate ?? getLocalDateString();
  const [reportDate, setReportDate] = useState(initialDate);
  const [submittedBy, setSubmittedBy] = useState(() => {
    const sameDayReport =
      initialReport ?? findReportForDate(data.reports, initialDate);
    return sameDayReport?.submittedBy ?? "";
  });
  const [products, setProducts] = useState(() =>
    createFormValues(initialDate, data.reports, initialReport),
  );
  const palletInputRefs = useRef(new Map<string, HTMLInputElement>());
  const pendingPalletFocus = useRef<PendingPalletFocus | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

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

  const addPallet = (productIndex: number) => {
    setProducts((current) =>
      current.map((product, currentProductIndex) => {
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
      }),
    );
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

    pendingPalletFocus.current = {
      productIndex,
      palletIndex: product.palletRecords.length,
      field,
    };
    addPallet(productIndex);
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
    setProducts(createFormValues(nextDate, data.reports, initialReport));
    const sameDayReport =
      initialReport?.reportDate === nextDate
        ? initialReport
        : findReportForDate(data.reports, nextDate);
    if (sameDayReport) setSubmittedBy(sameDayReport.submittedBy);
    setError("");
  };

  const submit = async (status: ProductionWeighingFormData["status"]) => {
    if (!reportDate || !submittedBy.trim()) {
      setError("Tanggal laporan dan pegawai pelapor wajib diisi.");
      return;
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
      setError("Tanggal tersebut sudah memiliki laporan timbangan produksi.");
      return;
    }
    if (
      existingReport &&
      existingReport.status !== "draft" &&
      existingReport.status !== "revision_requested"
    ) {
      setError(
        `Laporan tanggal ${reportDate} sudah dikirim dan tidak dapat ditimpa.`,
      );
      return;
    }

    const parsedProducts: ProductionWeighing["products"] = [];
    for (const product of products) {
      const palletRecords: ProductionWeighing["products"][number]["palletRecords"] =
        [];
      const palletLabels = new Set<string>();

      for (const record of product.palletRecords) {
        const palletLabel = record.palletLabel.trim();
        const hasLabel = palletLabel.length > 0;
        const hasQuantity = record.quantityZak.trim().length > 0;
        if (!hasLabel && !hasQuantity) continue;
        if (!hasLabel || !hasQuantity) {
          setError(
            `Lengkapi nomor palet dan timbangan untuk ${product.productType}.`,
          );
          return;
        }

        const quantityZak = Number(record.quantityZak);
        if (
          !Number.isSafeInteger(quantityZak) ||
          quantityZak < 1 ||
          quantityZak > 9_999_999
        ) {
          setError(
            `Timbangan ${product.productType} harus berupa bilangan bulat zak lebih dari nol.`,
          );
          return;
        }

        const normalizedLabel = palletLabel.toLocaleLowerCase();
        if (palletLabels.has(normalizedLabel)) {
          setError(
            `Nomor palet ${palletLabel} tercatat lebih dari sekali untuk ${product.productType}.`,
          );
          return;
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
      setError("Isi minimal satu data palet sebelum mengirim laporan.");
      return;
    }

    setError("");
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
    <div className="mx-auto max-w-5xl space-y-5">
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
            {dailyReport
              ? "Edit Laporan Harian Timbangan Hasil Produksi"
              : "Laporan Harian Timbangan Hasil Produksi"}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Catat semua produk dalam satu laporan. Setiap baris mewakili satu
            palet dan timbangan dicatat dalam zak.
          </p>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Tanggal laporan *
            <input
              type="date"
              required
              value={reportDate}
              onChange={(event) => changeReportDate(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>
          <label className="text-sm font-medium">
            Pegawai pelapor *
            <select
              required
              value={submittedBy}
              onChange={(event) => setSubmittedBy(event.target.value)}
              disabled={!canEditDailyReport}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
            >
              <option value="">Pilih pegawai</option>
              {submittedBy &&
                !data.employees.some((employee) => employee.name === submittedBy) && (
                  <option value={submittedBy}>{submittedBy}</option>
                )}
              {data.employees.map((employee) => (
                <option key={employee.id} value={employee.name}>
                  {employee.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {dailyReport && (
          <p className="border-t border-slate-100 px-5 py-3 text-sm text-amber-900">
            Sudah ada laporan untuk tanggal ini dengan status {dailyReport.status}.
            {canEditDailyReport
              ? " Perubahan akan memperbarui laporan tersebut."
              : " Laporan hanya dapat dilihat dan tidak bisa ditimpa."}
          </p>
        )}
      </section>

      {products.map((product, productIndex) => (
        <section
          key={product.productType}
          className="rounded-xl border border-slate-200 bg-white"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
            <div>
              <h3 className="font-bold text-slate-900">{product.productType}</h3>
              <p className="mt-1 text-xs text-slate-500">
                Tambahkan satu baris untuk setiap palet yang ditimbang.
              </p>
            </div>
            <button
              type="button"
              onClick={() => addPallet(productIndex)}
              disabled={!canEditDailyReport || product.palletRecords.length >= 200}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Tambah palet
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-600">
                <tr>
                  <th className="px-5 py-3">Nomor / label palet</th>
                  <th className="px-5 py-3">Timbangan (zak)</th>
                  <th className="w-24 px-5 py-3">Aksi</th>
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
                        className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      />
                    </td>
                    <td className="px-5 py-2">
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
                        className="w-full rounded-lg border border-slate-300 px-3 py-2"
                      />
                    </td>
                    <td className="px-5 py-2">
                      <button
                        type="button"
                        onClick={() => removePallet(productIndex, palletIndex)}
                        disabled={!canEditDailyReport}
                        className="rounded-lg px-2 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                      >
                        Hapus
                      </button>
                    </td>
                  </tr>
                ))}
                {!product.palletRecords.length && (
                  <tr>
                    <td colSpan={3} className="px-5 py-4 text-sm text-slate-500">
                      Belum ada catatan palet untuk produk ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          Kembali
        </button>
        <button
          type="button"
          onClick={() => void submit("draft")}
          disabled={saving || !canEditDailyReport}
          className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          {saving ? "Menyimpan..." : "Simpan Draft"}
        </button>
        <button
          type="button"
          onClick={() => void submit("submitted")}
          disabled={saving || !canEditDailyReport}
          className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          {saving ? "Menyimpan..." : "Kirim Laporan"}
        </button>
      </div>
    </div>
  );
}
