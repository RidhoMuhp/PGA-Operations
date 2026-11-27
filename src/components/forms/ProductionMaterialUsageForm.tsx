"use client";

import { useState } from "react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";
import {
  productionMaterialTypes,
  type ProductionMaterialUsage,
  type ProductionMaterialType,
} from "@/types/productionMaterialUsage";

const reportSlug = "pemakaian-bahan-baku-produksi";
const machineNumbers = Array.from({ length: 12 }, (_, index) => index + 1);
const palletNumbers = Array.from({ length: 20 }, (_, index) => index + 1);

type MachineFormValues = {
  openingStock: string;
  palletQuantities: string[];
  used: string;
};

type MaterialFormValues = {
  materialType: ProductionMaterialType;
  machines: MachineFormValues[];
};

type UsageTableRow =
  | { key: "openingStock"; label: string; kind: "openingStock" }
  | {
      key: `pallet-${number}`;
      label: string;
      kind: "pallet";
      palletIndex: number;
    }
  | { key: "used"; label: string; kind: "used" }
  | { key: "remaining"; label: string; kind: "remaining" };

export interface ProductionMaterialUsageFormData {
  reportDate: string;
  submittedBy: string;
  status: "draft" | "submitted";
  productionMaterialUsage: ProductionMaterialUsage;
}

function findReportForDate(
  reports: OperationsReport[],
  reportDate: string,
): OperationsReport | undefined {
  return reports.find(
    (report) =>
      report.reportTypeSlug === reportSlug &&
      report.reportDate === reportDate &&
      report.productionMaterialUsage,
  );
}

/** Uses the latest earlier report as the next opening balance, even across skipped dates. */
function findPreviousReport(
  reports: OperationsReport[],
  reportDate: string,
): OperationsReport | undefined {
  return reports
    .filter(
      (report) =>
        report.reportTypeSlug === reportSlug &&
        report.reportDate < reportDate &&
        report.productionMaterialUsage,
    )
    .sort(
      (first, second) =>
        second.reportDate.localeCompare(first.reportDate) ||
        second.createdAt.localeCompare(first.createdAt),
    )[0];
}

/** Loads that date's saved entry or initializes opening stock from the prior balance. */
function createFormValues(
  reportDate: string,
  reports: OperationsReport[],
  initialReport?: OperationsReport,
): MaterialFormValues[] {
  const savedReport =
    initialReport?.reportDate === reportDate
      ? initialReport
      : findReportForDate(reports, reportDate);
  if (savedReport?.productionMaterialUsage) {
    return savedReport.productionMaterialUsage.materials.map((material) => ({
      materialType: material.materialType,
      machines: material.machines.map((machine) => ({
        openingStock: String(machine.openingStock),
        palletQuantities: machine.palletQuantities.map(String),
        used: String(machine.used),
      })),
    }));
  }

  const previousReport = findPreviousReport(reports, reportDate);
  return productionMaterialTypes.map((materialType) => ({
    materialType,
    machines: machineNumbers.map((machineNumber) => {
      const previousMachine = previousReport?.productionMaterialUsage?.materials
        .find((material) => material.materialType === materialType)
        ?.machines.find((machine) => machine.machineNumber === machineNumber);
      return {
        openingStock: String(previousMachine?.remaining ?? 0),
        palletQuantities: palletNumbers.map(() => "0"),
        used: "0",
      };
    }),
  }));
}

function quantityFromInput(value: string): number | undefined {
  const quantity = value === "" ? 0 : Number(value);
  return Number.isSafeInteger(quantity) && quantity >= 0
    ? quantity
    : undefined;
}

export default function ProductionMaterialUsageForm({
  onSave,
  onCancel,
  initialReport,
}: {
  onSave: (
    data: ProductionMaterialUsageFormData,
    existingReport?: OperationsReport,
  ) => Promise<void>;
  onCancel: () => void;
  initialReport?: OperationsReport;
}) {
  const { data } = useOperations();
  const initialDate = initialReport?.reportDate ?? getLocalDateString();
  const [reportDate, setReportDate] = useState(initialDate);
  const [submittedBy, setSubmittedBy] = useState(() => {
    const sameDayReport = initialReport ?? findReportForDate(data.reports, initialDate);
    return sameDayReport?.submittedBy ?? "";
  });
  const [materials, setMaterials] = useState(() =>
    createFormValues(initialDate, data.reports, initialReport),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const dailyReport =
    initialReport?.reportDate === reportDate
      ? initialReport
      : findReportForDate(data.reports, reportDate);
  const previousReport = dailyReport
    ? undefined
    : findPreviousReport(data.reports, reportDate);
  const canEditDailyReport =
    !dailyReport ||
    dailyReport.status === "draft" ||
    dailyReport.status === "revision_requested";

  const updateQuantity = (
    materialIndex: number,
    machineIndex: number,
    field: "openingStock" | "used",
    value: string,
  ) => {
    setMaterials((current) =>
      current.map((material, currentMaterialIndex) =>
        currentMaterialIndex !== materialIndex
          ? material
          : {
              ...material,
              machines: material.machines.map((machine, currentMachineIndex) =>
                currentMachineIndex !== machineIndex
                  ? machine
                  : { ...machine, [field]: value },
              ),
            },
      ),
    );
  };

  const updatePalletQuantity = (
    materialIndex: number,
    machineIndex: number,
    palletIndex: number,
    value: string,
  ) => {
    setMaterials((current) =>
      current.map((material, currentMaterialIndex) =>
        currentMaterialIndex !== materialIndex
          ? material
          : {
              ...material,
              machines: material.machines.map((machine, currentMachineIndex) =>
                currentMachineIndex !== machineIndex
                  ? machine
                  : {
                      ...machine,
                      palletQuantities: machine.palletQuantities.map(
                        (quantity, currentPalletIndex) =>
                          currentPalletIndex === palletIndex ? value : quantity,
                      ),
                    },
              ),
            },
      ),
    );
  };

  const changeReportDate = (nextDate: string) => {
    setReportDate(nextDate);
    setMaterials(createFormValues(nextDate, data.reports, initialReport));
    const sameDayReport =
      initialReport?.reportDate === nextDate
        ? initialReport
        : findReportForDate(data.reports, nextDate);
    if (sameDayReport) setSubmittedBy(sameDayReport.submittedBy);
    setError("");
  };

  const submit = async (status: ProductionMaterialUsageFormData["status"]) => {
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
      setError("Tanggal tersebut sudah memiliki laporan pemakaian bahan baku.");
      return;
    }
    if (existingReport && !canEditDailyReport) {
      setError(
        `Laporan tanggal ${reportDate} sudah dikirim dan tidak dapat ditimpa.`,
      );
      return;
    }

    const parsedMaterials: ProductionMaterialUsage["materials"] = [];
    for (const material of materials) {
      const parsedMachines: ProductionMaterialUsage["materials"][number]["machines"] =
        [];
      for (const [machineIndex, machine] of material.machines.entries()) {
        const openingStock = quantityFromInput(machine.openingStock);
        const used = quantityFromInput(machine.used);
        const palletValues: number[] = [];
        for (const palletQuantity of machine.palletQuantities) {
          const quantity = quantityFromInput(palletQuantity);
          if (quantity === undefined) {
            setError(
              `Quantity harus berupa bilangan bulat nol atau lebih untuk ${material.materialType}, M${machineIndex + 1}.`,
            );
            return;
          }
          palletValues.push(quantity);
        }
        if (openingStock === undefined || used === undefined) {
          setError(
            `Quantity harus berupa bilangan bulat nol atau lebih untuk ${material.materialType}, M${machineIndex + 1}.`,
          );
          return;
        }

        const availableStock =
          openingStock +
          palletValues.reduce((total, quantity) => total + quantity, 0);
        if (!Number.isSafeInteger(availableStock) || used > availableStock) {
          setError(
            `Quantity terpakai melebihi stok tersedia untuk ${material.materialType}, M${machineIndex + 1}.`,
          );
          return;
        }

        parsedMachines.push({
          machineNumber: machineIndex + 1,
          openingStock,
          palletQuantities: palletValues,
          used,
          remaining: availableStock - used,
        });
      }
      parsedMaterials.push({
        materialType: material.materialType,
        machines: parsedMachines,
      });
    }

    setError("");
    setSaving(true);
    try {
      await onSave(
        {
          reportDate,
          submittedBy: submittedBy.trim(),
          status,
          productionMaterialUsage: { materials: parsedMaterials },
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

  const tableRows: UsageTableRow[] = [
    { key: "openingStock", label: "Stok awal", kind: "openingStock" },
    ...palletNumbers.map((palletNumber, palletIndex) => ({
      key: `pallet-${palletNumber}` as const,
      label: `Palet ${palletNumber}`,
      kind: "pallet" as const,
      palletIndex,
    })),
    { key: "used", label: "Terpakai", kind: "used" },
    { key: "remaining", label: "Sisa", kind: "remaining" },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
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
            {dailyReport ? "Edit Catatan Pemakaian Bahan Baku" : "Catatan Pemakaian Bahan Baku Produksi"}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Satu laporan untuk setiap tanggal. Quantity dicatat dalam zak.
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
            Sudah ada laporan tanggal ini dengan status {dailyReport.status}.
            {canEditDailyReport
              ? " Perubahan akan memperbarui laporan tersebut."
              : " Laporan hanya dapat dilihat dan tidak bisa ditimpa."}
          </p>
        )}
        {!dailyReport && previousReport && (
          <p className="border-t border-slate-100 px-5 py-3 text-sm text-emerald-900">
            Stok awal otomatis diambil dari sisa laporan tanggal{" "}
            {previousReport.reportDate}; quantity stok awal tetap dapat dikoreksi.
          </p>
        )}
        {!dailyReport && !previousReport && (
          <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600">
            Belum ada laporan sebelumnya. Isi stok awal secara manual untuk
            memulai pencatatan.
          </p>
        )}
      </section>

      {materials.map((material, materialIndex) => (
        <section
          key={material.materialType}
          className="overflow-hidden rounded-xl border border-slate-200 bg-white"
        >
          <div className="border-b px-5 py-4">
            <h3 className="font-bold text-slate-900">{material.materialType}</h3>
            <p className="mt-1 text-xs text-slate-500">
              Quantity dalam zak · Sisa = stok awal + jumlah Palet 1–20 − terpakai.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1320px] border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="sticky left-0 z-10 min-w-36 border-b bg-slate-50 px-4 py-3 text-left">
                    Keterangan
                  </th>
                  {machineNumbers.map((machineNumber) => (
                    <th
                      key={machineNumber}
                      className="min-w-24 border-b px-3 py-3 text-center"
                    >
                      M{machineNumber}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tableRows.map((row) => (
                  <tr key={row.key} className="border-b last:border-0">
                    <th className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-medium text-slate-700">
                      {row.label}
                    </th>
                    {material.machines.map((machine, machineIndex) => {
                      const openingStock =
                        Number(machine.openingStock) || 0;
                      const used = Number(machine.used) || 0;
                      const added = machine.palletQuantities.reduce(
                        (total, quantity) => total + (Number(quantity) || 0),
                        0,
                      );
                      const remaining = openingStock + added - used;

                      return (
                        <td
                          key={machineIndex}
                          className="px-2 py-1.5 text-center"
                        >
                          {row.kind === "remaining" ? (
                            <span
                              className={
                                remaining < 0
                                  ? "font-semibold text-red-700"
                                  : "font-medium text-slate-800"
                              }
                            >
                              {remaining.toLocaleString("id-ID")}
                            </span>
                          ) : (
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={
                                row.kind === "openingStock"
                                  ? machine.openingStock
                                  : row.kind === "used"
                                    ? machine.used
                                    : machine.palletQuantities[row.palletIndex]
                              }
                              onChange={(event) => {
                                if (
                                  row.kind === "openingStock" ||
                                  row.kind === "used"
                                ) {
                                  updateQuantity(
                                    materialIndex,
                                    machineIndex,
                                    row.kind,
                                    event.target.value,
                                  );
                                } else {
                                  updatePalletQuantity(
                                    materialIndex,
                                    machineIndex,
                                    row.palletIndex,
                                    event.target.value,
                                  );
                                }
                              }}
                              disabled={!canEditDailyReport}
                              aria-label={`${material.materialType} ${row.label} M${machineIndex + 1}`}
                              className="w-full rounded-md border border-slate-300 px-2 py-2 text-right"
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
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
