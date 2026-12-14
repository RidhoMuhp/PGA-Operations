"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import { getReporterNameForRole } from "@/lib/authRoles";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesWarning,
} from "@/lib/useUnsavedChangesWarning";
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
  const { role } = useAuthSession();
  const { data } = useOperations();
  const initialDate = initialReport?.reportDate ?? getLocalDateString();
  const [reportDate, setReportDate] = useState(initialDate);
  const [materials, setMaterials] = useState(() =>
    createFormValues(initialDate, data.reports, initialReport),
  );
  const [activeMaterialIndex, setActiveMaterialIndex] = useState(0);
  const [extraPalletsByMaterial, setExtraPalletsByMaterial] = useState<
    Record<number, number>
  >({});
  const cellRefs = useRef(new Map<string, HTMLInputElement>());
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useUnsavedChangesWarning(dirty && !saving);

  const dailyReport =
    initialReport?.reportDate === reportDate
      ? initialReport
      : findReportForDate(data.reports, reportDate);
  const submittedBy = dailyReport?.submittedBy ?? getReporterNameForRole(role);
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
    setDirty(true);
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
    setDirty(true);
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
    setExtraPalletsByMaterial({});
    setDirty(false);
    setError("");
  };

  const submit = async (status: ProductionMaterialUsageFormData["status"]) => {
    if (!reportDate) {
      setError("Tanggal laporan wajib diisi.");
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

  const activeMaterial = materials[activeMaterialIndex] ?? materials[0];

  const getVisiblePalletCount = (
    material: MaterialFormValues,
    materialIdx: number,
  ) => {
    let highestUsedIndex = -1;
    for (const machine of material.machines) {
      for (let idx = machine.palletQuantities.length - 1; idx >= 0; idx -= 1) {
        if ((Number(machine.palletQuantities[idx]) || 0) > 0) {
          if (idx > highestUsedIndex) highestUsedIndex = idx;
          break;
        }
      }
    }
    const baseCount = Math.min(
      palletNumbers.length,
      Math.max(5, highestUsedIndex + 2),
    );
    const manualCount = extraPalletsByMaterial[materialIdx] ?? baseCount;
    return Math.min(palletNumbers.length, Math.max(baseCount, manualCount));
  };

  const visiblePalletCount = getVisiblePalletCount(
    activeMaterial,
    activeMaterialIndex,
  );

  const tableRows: UsageTableRow[] = [
    { key: "openingStock", label: "Stok awal", kind: "openingStock" },
    ...palletNumbers.slice(0, visiblePalletCount).map((palletNumber, palletIndex) => ({
      key: `pallet-${palletNumber}` as const,
      label: `Palet ${palletNumber}`,
      kind: "pallet" as const,
      palletIndex,
    })),
    { key: "used", label: "Terpakai", kind: "used" },
    { key: "remaining", label: "Sisa", kind: "remaining" },
  ];

  const editableRowKeys: string[] = tableRows
    .filter((row) => row.kind !== "remaining")
    .map((row) => row.key);

  const handleCellKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    rowKey: string,
    machineIndex: number,
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const currentPos = editableRowKeys.indexOf(rowKey);
    if (currentPos === -1) return;
    const nextKey = editableRowKeys[currentPos + 1];
    if (!nextKey) return;
    const nextInput = cellRefs.current.get(
      `${activeMaterialIndex}:${nextKey}:${machineIndex}`,
    );
    nextInput?.focus();
    nextInput?.select();
  };

  const getMaterialActivitySummary = (material: MaterialFormValues) => {
    let totalUsed = 0;
    let totalAdded = 0;
    let hasNonZero = false;
    for (const machine of material.machines) {
      const opening = Number(machine.openingStock) || 0;
      const used = Number(machine.used) || 0;
      const added = machine.palletQuantities.reduce(
        (sum, q) => sum + (Number(q) || 0),
        0,
      );
      totalUsed += used;
      totalAdded += added;
      if (opening > 0 || used > 0 || added > 0) hasNonZero = true;
    }
    return { totalUsed, totalAdded, hasNonZero };
  };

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

      {/* Tab selector per merek bahan baku */}
      <div
        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-xs"
        role="tablist"
        aria-label="Pilih merek bahan baku"
      >
        {materials.map((material, idx) => {
          const isSelected = idx === activeMaterialIndex;
          const summary = getMaterialActivitySummary(material);
          return (
            <button
              key={material.materialType}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setActiveMaterialIndex(idx)}
              className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                isSelected
                  ? "bg-navy-900 text-white shadow-xs"
                  : "bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              <span>{material.materialType}</span>
              {summary.hasNonZero && (
                <span
                  className={`tabular rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                    isSelected
                      ? "bg-emerald-400/25 text-emerald-200"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {summary.totalUsed > 0
                    ? `${summary.totalUsed} terpakai`
                    : summary.totalAdded > 0
                      ? `+${summary.totalAdded} zak`
                      : "Ada stok"}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <Card key={activeMaterial.materialType}>
        <CardHeader
          title={activeMaterial.materialType}
          description={`Quantity dalam zak · Menampilkan Palet 1–${visiblePalletCount} dari 20 · Tekan Enter untuk pindah ke baris bawah.`}
          action={
            visiblePalletCount < palletNumbers.length ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!canEditDailyReport}
                  onClick={() =>
                    setExtraPalletsByMaterial((current) => ({
                      ...current,
                      [activeMaterialIndex]: Math.min(
                        palletNumbers.length,
                        visiblePalletCount + 1,
                      ),
                    }))
                  }
                >
                  <Plus size={14} /> Tambah Palet ({visiblePalletCount + 1})
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!canEditDailyReport}
                  onClick={() =>
                    setExtraPalletsByMaterial((current) => ({
                      ...current,
                      [activeMaterialIndex]: palletNumbers.length,
                    }))
                  }
                >
                  Tampilkan 20 Palet
                </Button>
              </div>
            ) : undefined
          }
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
                  {activeMaterial.machines.map((machine, machineIndex) => {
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
                            ref={(el) => {
                              const cellKey = `${activeMaterialIndex}:${row.key}:${machineIndex}`;
                              if (el) cellRefs.current.set(cellKey, el);
                              else cellRefs.current.delete(cellKey);
                            }}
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
                            onFocus={(event) => event.currentTarget.select()}
                            onKeyDown={(event) =>
                              handleCellKeyDown(event, row.key, machineIndex)
                            }
                            onChange={(event) => {
                              if (
                                row.kind === "openingStock" ||
                                row.kind === "used"
                              ) {
                                updateQuantity(
                                  activeMaterialIndex,
                                  machineIndex,
                                  row.kind,
                                  event.target.value,
                                );
                              } else {
                                updatePalletQuantity(
                                  activeMaterialIndex,
                                  machineIndex,
                                  row.palletIndex,
                                  event.target.value,
                                );
                              }
                            }}
                            disabled={!canEditDailyReport}
                            aria-label={`${activeMaterial.materialType} ${row.label} M${machineIndex + 1}`}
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

      <div className="sticky bottom-3 z-10 flex flex-wrap justify-end gap-2 rounded-xl border border-slate-200 bg-white/95 px-5 py-3.5 shadow-md backdrop-blur-xs">
        <Button
          variant="secondary"
          size="md"
          onClick={() => {
            if (!confirmDiscardUnsavedChanges(dirty)) return;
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
  );
}
