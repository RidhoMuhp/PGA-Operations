"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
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
      {error && <Alert tone="danger">{error}</Alert>}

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
            <FieldLabel label="Pegawai pelapor" required>
              <select
                required
                value={submittedBy}
                onChange={(event) => setSubmittedBy(event.target.value)}
                disabled={!canEditDailyReport}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="">Pilih pegawai</option>
                {submittedBy &&
                  !data.employees.some(
                    (employee) => employee.name === submittedBy,
                  ) && <option value={submittedBy}>{submittedBy}</option>}
                {data.employees.map((employee) => (
                  <option key={employee.id} value={employee.name}>
                    {employee.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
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

      {products.map((product, productIndex) => (
        <Card key={product.productType}>
          <CardHeader
            title={product.productType}
            description={`${product.palletRecords.length} palet tercatat · Tambahkan satu baris untuk setiap palet yang ditimbang.`}
            action={
              <Button
                variant="secondary"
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
                      Belum ada catatan palet untuk produk ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>
      ))}

      <div className="sticky bottom-3 z-10 flex flex-wrap justify-end gap-2 rounded-xl border border-slate-200 bg-white/95 px-5 py-3.5 shadow-md backdrop-blur-xs">
        <Button
          variant="secondary"
          size="md"
          onClick={onCancel}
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
  );
}
