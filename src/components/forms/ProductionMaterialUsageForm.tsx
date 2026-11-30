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
    const sameDayReport =
      initialReport ?? findReportForDate(data.reports, initialDate);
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
      {error && <Alert tone="danger">{error}</Alert>}

      <Card>
        <CardHeader
          title={
            dailyReport
              ? "Edit Catatan Pemakaian Bahan Baku"
              : "Catatan Pemakaian Bahan Baku Produksi"
          }
          description="Satu laporan untuk setiap tanggal. Quantity dicatat dalam satuan zak."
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
              Sudah ada laporan tanggal ini dengan status{" "}
              <strong>{getReportStatusLabel(dailyReport.status)}</strong>.
              {canEditDailyReport
                ? " Perubahan akan memperbarui laporan tersebut."
                : " Laporan hanya dapat dilihat dan tidak bisa ditimpa."}
            </Alert>
          )}
          {!dailyReport && previousReport && (
            <Alert tone="success">
              Stok awal otomatis diambil dari sisa laporan tanggal{" "}
              <span className="tabular font-semibold">
                {previousReport.reportDate}
              </span>
              ; quantity stok awal tetap dapat dikoreksi.
            </Alert>
          )}
          {!dailyReport && !previousReport && (
            <Alert tone="info">
              Belum ada laporan sebelumnya. Isi stok awal secara manual untuk memulai pencatatan.
            </Alert>
          )}
        </CardContent>
      </Card>

      {materials.map((material, materialIndex) => (
        <Card key={material.materialType}>
          <CardHeader
            title={material.materialType}
            description="Quantity dalam zak · Sisa = stok awal + jumlah Palet 1–20 − terpakai."
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1280px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="sticky left-0 z-10 min-w-36 bg-slate-50 px-4 py-3 text-left">
                    Keterangan
                  </th>
                  {machineNumbers.map((machineNumber) => (
                    <th
                      key={machineNumber}
                      className="min-w-24 px-2.5 py-3 text-center"
                    >
                      M{machineNumber}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tableRows.map((row) => (
                  <tr
                    key={row.key}
                    className={
                      row.kind === "remaining" ? "bg-emerald-50/70" : undefined
                    }
                  >
                    <th
                      className={`sticky left-0 z-10 px-4 py-2 text-left ${
                        row.kind === "remaining"
                          ? "bg-emerald-50 font-semibold text-emerald-900"
                          : row.kind === "openingStock" || row.kind === "used"
                            ? "bg-white font-semibold text-slate-800"
                            : "bg-white font-normal text-slate-600"
                      }`}
                    >
                      {row.label}
                    </th>
                    {material.machines.map((machine, machineIndex) => {
                      const openingStock = Number(machine.openingStock) || 0;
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
                              className={`tabular font-semibold ${
                                remaining < 0
                                  ? "text-red-700"
                                  : "text-emerald-800"
                              }`}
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
                              className={`${controlCompactClass} tabular min-h-9 text-right`}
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
