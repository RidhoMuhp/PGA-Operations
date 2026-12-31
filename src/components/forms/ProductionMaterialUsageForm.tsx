"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CheckCircle2, Plus, ShieldCheck } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import { getReporterNameForRole } from "@/lib/authRoles";
import { extractApiError } from "@/lib/operationsApiError";
import { useFormDraftAutoSave } from "@/lib/useFormDraftAutoSave";
import DraftAutoSaveBanner from "@/components/operations/DraftAutoSaveBanner";
import type { OperationsReport } from "@/types/operations";
import {
  productionMaterialTypes,
  productionMaterialVariantOptions,
  type ProductionMaterialType,
  type ProductionMaterialUsage,
  type ProductionMaterialVariant,
  type ProductionMaterialVariantUsage,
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
  FormErrorAlert,
} from "@/components/ui";
import { getReportStatusLabel } from "@/components/reports/ReportStatusBadge";

const reportSlug = "pemakaian-bahan-baku-produksi";
const machineNumbers = Array.from({ length: 13 }, (_, index) => index + 1);
const palletNumbers = Array.from({ length: 20 }, (_, index) => index + 1);

type MachineFormValues = {
  openingStock: string;
  palletQuantities: string[];
  remaining: string;
};

type MaterialFormValues = {
  materialType: ProductionMaterialType;
  machines: MachineFormValues[];
};

type VariantMaterialsState = Record<
  ProductionMaterialVariant,
  MaterialFormValues[]
>;

type UsageTableRow =
  | { key: "openingStock"; label: string; kind: "openingStock" }
  | {
      key: `pallet-${number}`;
      label: string;
      kind: "pallet";
      palletIndex: number;
    }
  | { key: "remaining"; label: string; kind: "remaining" }
  | { key: "used"; label: string; kind: "used" };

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

function toBlankIfZero(value: number | null | undefined): string {
  return value && value > 0 ? String(value) : "";
}

function createEmptyMaterials(): MaterialFormValues[] {
  return productionMaterialTypes.map((materialType) => ({
    materialType,
    machines: machineNumbers.map(() => ({
      openingStock: "",
      palletQuantities: palletNumbers.map(() => ""),
      remaining: "",
    })),
  }));
}

function mapSavedMaterialsToForm(
  savedMaterials: ProductionMaterialUsage["materials"],
): MaterialFormValues[] {
  return productionMaterialTypes.map((materialType) => {
    const saved = savedMaterials.find((m) => m.materialType === materialType);
    return {
      materialType,
      machines: machineNumbers.map((machineNumber) => {
        const machine = saved?.machines.find(
          (m) => m.machineNumber === machineNumber,
        );
        return {
          openingStock: toBlankIfZero(machine?.openingStock),
          palletQuantities: palletNumbers.map((_, pIdx) =>
            toBlankIfZero(machine?.palletQuantities[pIdx]),
          ),
          remaining: toBlankIfZero(machine?.remaining),
        };
      }),
    };
  });
}

/** Loads saved per-variant entries (or migrates legacy single-sheet data into the default variant). */
function createVariantFormValues(
  reportDate: string,
  reports: OperationsReport[],
  initialReport?: OperationsReport,
): VariantMaterialsState {
  const savedReport =
    initialReport?.reportDate === reportDate
      ? initialReport
      : findReportForDate(reports, reportDate);

  const state = Object.fromEntries(
    productionMaterialVariantOptions.map((option) => [
      option.value,
      createEmptyMaterials(),
    ]),
  ) as VariantMaterialsState;

  if (savedReport?.productionMaterialUsage) {
    const usage = savedReport.productionMaterialUsage;
    if (usage.variantEntries?.length) {
      for (const entry of usage.variantEntries) {
        state[entry.variant] = mapSavedMaterialsToForm(entry.materials);
      }
      return state;
    }

    // Legacy compatibility: restore old report without variantEntries into "1 kg" (or per-machine variant if tagged)
    const hasPerMachineVariant = usage.materials.some((mat) =>
      mat.machines.some((m) => m.productVariant),
    );
    if (hasPerMachineVariant) {
      for (const mat of usage.materials) {
        const matIdx = productionMaterialTypes.indexOf(mat.materialType);
        if (matIdx < 0) continue;
        for (const machine of mat.machines) {
          const targetVariant: ProductionMaterialVariant =
            machine.productVariant ?? "1 kg";
          const mIdx = machine.machineNumber - 1;
          if (mIdx >= 0 && mIdx < machineNumbers.length) {
            state[targetVariant][matIdx].machines[mIdx] = {
              openingStock: toBlankIfZero(machine.openingStock),
              palletQuantities: palletNumbers.map((_, pIdx) =>
                toBlankIfZero(machine.palletQuantities[pIdx]),
              ),
              remaining: toBlankIfZero(machine.remaining),
            };
          }
        }
      }
    } else {
      state["1 kg"] = mapSavedMaterialsToForm(usage.materials);
    }
    return state;
  }

  // New date: prefill opening stock from previous report's remaining balance per variant
  const previousReport = findPreviousReport(reports, reportDate);
  if (previousReport?.productionMaterialUsage) {
    const prevUsage = previousReport.productionMaterialUsage;
    if (prevUsage.variantEntries?.length) {
      for (const entry of prevUsage.variantEntries) {
        state[entry.variant] = productionMaterialTypes.map((materialType) => {
          const prevMat = entry.materials.find(
            (m) => m.materialType === materialType,
          );
          return {
            materialType,
            machines: machineNumbers.map((machineNumber) => {
              const prevMachine = prevMat?.machines.find(
                (m) => m.machineNumber === machineNumber,
              );
              const carried = toBlankIfZero(prevMachine?.remaining);
              return {
                openingStock: carried,
                palletQuantities: palletNumbers.map(() => ""),
                remaining: carried,
              };
            }),
          };
        });
      }
    } else {
      state["1 kg"] = productionMaterialTypes.map((materialType) => {
        const prevMat = prevUsage.materials.find(
          (m) => m.materialType === materialType,
        );
        return {
          materialType,
          machines: machineNumbers.map((machineNumber) => {
            const prevMachine = prevMat?.machines.find(
              (m) => m.machineNumber === machineNumber,
            );
            const carried = toBlankIfZero(prevMachine?.remaining);
            return {
              openingStock: carried,
              palletQuantities: palletNumbers.map(() => ""),
              remaining: carried,
            };
          }),
        };
      });
    }
  }

  return state;
}

function quantityFromInput(value: string): number | undefined {
  const quantity = value === "" ? 0 : Number(value);
  return Number.isSafeInteger(quantity) && quantity >= 0
    ? quantity
    : undefined;
}

function hasAnyInputInMaterials(materials: MaterialFormValues[]): boolean {
  return materials.some((mat) =>
    mat.machines.some(
      (m) =>
        m.openingStock.trim() !== "" ||
        m.remaining.trim() !== "" ||
        m.palletQuantities.some((q) => q.trim() !== ""),
    ),
  );
}

function resolveInitialActiveVariant(
  initialReport?: OperationsReport,
): ProductionMaterialVariant | "" {
  const usage = initialReport?.productionMaterialUsage;
  if (!usage) return "";
  if (usage.variantEntries?.length) {
    return usage.variantEntries[0].variant;
  }
  for (const mat of usage.materials) {
    for (const machine of mat.machines) {
      if (machine.productVariant) return machine.productVariant;
    }
  }
  return "1 kg";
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
  const [variantState, setVariantState] = useState<VariantMaterialsState>(() =>
    createVariantFormValues(initialDate, data.reports, initialReport),
  );
  const [activeVariant, setActiveVariant] = useState<
    ProductionMaterialVariant | ""
  >(() => resolveInitialActiveVariant(initialReport));
  const [activeMaterialIndex, setActiveMaterialIndex] = useState(0);
  const [extraPalletsByKey, setExtraPalletsByKey] = useState<
    Record<string, number>
  >({});
  const cellRefs = useRef(new Map<string, HTMLInputElement>());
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
    () => ({
      reportDate,
      activeVariant,
      activeMaterialIndex,
      extraPalletsByKey,
      variantState,
    }),
    [
      activeMaterialIndex,
      activeVariant,
      extraPalletsByKey,
      reportDate,
      variantState,
    ],
  );

  const {
    savedAt: draftSavedAt,
    restored: draftRestored,
    flushDraft,
    clearDraft,
  } = useFormDraftAutoSave<typeof draftState>({
    storageKey: `material-usage:${initialReport?.id ?? "new"}`,
    state: draftState,
    dirty,
    onRestore: (draft) => {
      if (typeof draft.reportDate === "string" && draft.reportDate) {
        setReportDate(draft.reportDate);
      }
      if (typeof draft.activeVariant === "string") {
        setActiveVariant(draft.activeVariant);
      }
      if (typeof draft.activeMaterialIndex === "number") {
        setActiveMaterialIndex(draft.activeMaterialIndex);
      }
      if (draft.extraPalletsByKey) {
        setExtraPalletsByKey(draft.extraPalletsByKey);
      }
      if (draft.variantState) {
        const base = createVariantFormValues(
          draft.reportDate || initialDate,
          data.reports,
          initialReport,
        );
        const merged = { ...base };
        for (const opt of productionMaterialVariantOptions) {
          const savedList = draft.variantState[opt.value];
          if (Array.isArray(savedList)) {
            merged[opt.value] = productionMaterialTypes.map((materialType) => {
              const found = savedList.find(
                (item) => item.materialType === materialType,
              );
              return (
                found ?? {
                  materialType,
                  machines: machineNumbers.map(() => ({
                    openingStock: "",
                    palletQuantities: palletNumbers.map(() => ""),
                    remaining: "",
                  })),
                }
              );
            });
          }
        }
        setVariantState(merged);
      }
    },
  });

  const handleResetLocalDraft = () => {
    clearDraft({ resetBaseline: true });
    setDirty(false);
    setReportDate(initialDate);
    setVariantState(createVariantFormValues(initialDate, data.reports, initialReport));
    setActiveVariant(resolveInitialActiveVariant(initialReport));
    setActiveMaterialIndex(0);
    setExtraPalletsByKey({});
    setError("");
    setErrorDetails([]);
  };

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

  const activeVariantKey: ProductionMaterialVariant = activeVariant || "1 kg";
  const materials = variantState[activeVariantKey];
  const canEditCells = canEditDailyReport && activeVariant !== "";

  const updateQuantity = (
    materialIndex: number,
    machineIndex: number,
    field: "openingStock" | "remaining",
    value: string,
  ) => {
    if (!activeVariant) return;
    setDirty(true);
    setVariantState((current) => ({
      ...current,
      [activeVariant]: current[activeVariant].map((material, idx) =>
        idx !== materialIndex
          ? material
          : {
              ...material,
              machines: material.machines.map((machine, mIdx) =>
                mIdx !== machineIndex
                  ? machine
                  : { ...machine, [field]: value },
              ),
            },
      ),
    }));
  };

  const updatePalletQuantity = (
    materialIndex: number,
    machineIndex: number,
    palletIndex: number,
    value: string,
  ) => {
    if (!activeVariant) return;
    setDirty(true);
    setVariantState((current) => ({
      ...current,
      [activeVariant]: current[activeVariant].map((material, idx) =>
        idx !== materialIndex
          ? material
          : {
              ...material,
              machines: material.machines.map((machine, mIdx) =>
                mIdx !== machineIndex
                  ? machine
                  : {
                      ...machine,
                      palletQuantities: machine.palletQuantities.map(
                        (quantity, pIdx) =>
                          pIdx === palletIndex ? value : quantity,
                      ),
                    },
              ),
            },
      ),
    }));
  };

  const changeReportDate = (nextDate: string) => {
    setReportDate(nextDate);
    setError("");
    setErrorDetails([]);
    if (initialReport) {
      setDirty(true);
      return;
    }
    setVariantState(createVariantFormValues(nextDate, data.reports, initialReport));
    setExtraPalletsByKey({});
    setDirty(false);
  };

  const submit = async (status: ProductionMaterialUsageFormData["status"]) => {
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
      issues.push("Tanggal tersebut sudah memiliki laporan pemakaian bahan baku.");
    }
    if (existingReport && !canEditDailyReport) {
      issues.push(
        `Laporan tanggal ${reportDate} sudah dikirim dan tidak dapat ditimpa.`,
      );
    }

    const parsedVariantEntries: ProductionMaterialVariantUsage[] = [];

    for (const option of productionMaterialVariantOptions) {
      const variant = option.value;
      const variantMaterials = variantState[variant];
      if (!hasAnyInputInMaterials(variantMaterials)) continue;

      const parsedMaterials: ProductionMaterialUsage["materials"] = [];
      for (const material of variantMaterials) {
        const parsedMachines: ProductionMaterialUsage["materials"][number]["machines"] =
          [];
        for (const [machineIndex, machine] of material.machines.entries()) {
          const openingStock = quantityFromInput(machine.openingStock);
          const remaining = quantityFromInput(machine.remaining);
          const palletValues: number[] = [];
          let hasInvalidPallet = false;
          for (const palletQuantity of machine.palletQuantities) {
            const quantity = quantityFromInput(palletQuantity);
            if (quantity === undefined) {
              hasInvalidPallet = true;
              palletValues.push(0);
              continue;
            }
            palletValues.push(quantity);
          }
          if (hasInvalidPallet || openingStock === undefined || remaining === undefined) {
            issues.push(
              `${option.label} · ${material.materialType} (M${machineIndex + 1}): stok awal, palet, dan sisa harus berupa bilangan bulat 0 atau lebih.`,
            );
            continue;
          }

          const totalAdded = palletValues.reduce(
            (total, quantity) => total + quantity,
            0,
          );
          const availableStock = openingStock + totalAdded;
          if (!Number.isSafeInteger(availableStock) || remaining > availableStock) {
            issues.push(
              `${option.label} · ${material.materialType} (M${machineIndex + 1}): sisa (${remaining}) melebihi stok tersedia (${availableStock}).`,
            );
            continue;
          }
          const used = availableStock - remaining;

          parsedMachines.push({
            machineNumber: machineIndex + 1,
            openingStock,
            palletQuantities: palletValues,
            used,
            remaining,
          });
        }
        parsedMaterials.push({
          materialType: material.materialType,
          machines: parsedMachines,
        });
      }

      parsedVariantEntries.push({
        variant,
        materials: parsedMaterials,
      });
    }

    if (issues.length > 0) {
      const capped =
        issues.length > 10
          ? [...issues.slice(0, 10), `...dan ${issues.length - 10} kesalahan lainnya.`]
          : issues;
      reportFormError(
        "Belum dapat disimpan — periksa bagian berikut terlebih dahulu:",
        capped,
      );
      return;
    }

    // Aggregate all filled variant entries into top-level materials (backward-compatible summary)
    const aggregatedMaterials: ProductionMaterialUsage["materials"] =
      productionMaterialTypes.map((materialType, matIdx) => ({
        materialType,
        machines: machineNumbers.map((machineNumber, mIdx) => {
          let openingStock = 0;
          let used = 0;
          let remaining = 0;
          const palletQuantities = palletNumbers.map(() => 0);

          for (const entry of parsedVariantEntries) {
            const m = entry.materials[matIdx].machines[mIdx];
            openingStock += m.openingStock;
            used += m.used;
            remaining += m.remaining;
            for (let p = 0; p < palletNumbers.length; p += 1) {
              palletQuantities[p] += m.palletQuantities[p] ?? 0;
            }
          }

          return {
            machineNumber,
            openingStock,
            palletQuantities,
            used,
            remaining,
          };
        }),
      }));

    setError("");
    setErrorDetails([]);
    setSaving(true);
    try {
      await onSave(
        {
          reportDate,
          submittedBy: submittedBy.trim(),
          status,
          productionMaterialUsage: {
            materials: aggregatedMaterials,
            ...(parsedVariantEntries.length > 0
              ? { variantEntries: parsedVariantEntries }
              : {}),
          },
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

  const activeMaterial = materials[activeMaterialIndex] ?? materials[0];
  const palletStateKey = `${activeVariantKey}:${activeMaterialIndex}`;

  const getVisiblePalletCount = (
    material: MaterialFormValues,
    key: string,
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
    const manualCount = extraPalletsByKey[key] ?? baseCount;
    return Math.min(palletNumbers.length, Math.max(baseCount, manualCount));
  };

  const visiblePalletCount = getVisiblePalletCount(
    activeMaterial,
    palletStateKey,
  );

  const tableRows: UsageTableRow[] = [
    { key: "openingStock", label: "Stok awal", kind: "openingStock" },
    ...palletNumbers.slice(0, visiblePalletCount).map((palletNumber, palletIndex) => ({
      key: `pallet-${palletNumber}` as const,
      label: `Palet ${palletNumber}`,
      kind: "pallet" as const,
      palletIndex,
    })),
    { key: "remaining", label: "Sisa", kind: "remaining" },
    { key: "used", label: "Terpakai", kind: "used" },
  ];

  const editableRowKeys: string[] = tableRows
    .filter((row) => row.kind !== "used")
    .map((row) => row.key);

  const handleCellKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    rowKey: string,
    machineIndex: number,
  ) => {
    const isEnterLike =
      event.key === "Enter" ||
      event.key === "Go" ||
      event.key === "Next" ||
      event.keyCode === 13;
    if (!isEnterLike) return;

    event.preventDefault();
    const currentPos = editableRowKeys.indexOf(rowKey);
    if (currentPos === -1) return;

    const nextKey = editableRowKeys[currentPos + 1];
    let targetInput: HTMLInputElement | undefined;
    if (nextKey) {
      targetInput = cellRefs.current.get(
        `${activeVariantKey}:${activeMaterialIndex}:${nextKey}:${machineIndex}`,
      );
    } else if (machineIndex + 1 < machineNumbers.length) {
      targetInput = cellRefs.current.get(
        `${activeVariantKey}:${activeMaterialIndex}:${editableRowKeys[0]}:${machineIndex + 1}`,
      );
    }
    if (targetInput) {
      targetInput.focus();
      targetInput.select();
      targetInput.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };

  const getMaterialActivitySummary = (material: MaterialFormValues) => {
    let totalUsed = 0;
    let totalAdded = 0;
    let hasNonZero = false;
    for (const machine of material.machines) {
      const opening = Number(machine.openingStock) || 0;
      const rem = Number(machine.remaining) || 0;
      const added = machine.palletQuantities.reduce(
        (sum, q) => sum + (Number(q) || 0),
        0,
      );
      const used = opening + added - rem;
      if (used > 0) totalUsed += used;
      totalAdded += added;
      if (opening > 0 || added > 0 || rem > 0) hasNonZero = true;
    }
    return { totalUsed, totalAdded, hasNonZero };
  };

  const activeMaterialSummary = getMaterialActivitySummary(activeMaterial);
  const activeVariantMeta = productionMaterialVariantOptions.find(
    (option) => option.value === activeVariant,
  );

  // Rekap total bahan baku terpakai (zak) per varian lintas semua merek bahan baku & mesin M1–M13
  const variantTotalsSummary = (() => {
    const emptyByMaterial = (): Record<ProductionMaterialType, number> => ({
      SPM: 0,
      CAM: 0,
      "Mekar Mas": 0,
      Sagu: 0,
      Tereos: 0,
      Terong: 0,
      Mayora: 0,
      BMN: 0,
    });

    const rows = productionMaterialVariantOptions.map((option) => {
      const byMaterial = emptyByMaterial();
      let totalUsed = 0;
      const variantMaterials = variantState[option.value];
      const hasInput = hasAnyInputInMaterials(variantMaterials);

      for (const material of variantMaterials) {
        const summary = getMaterialActivitySummary(material);
        byMaterial[material.materialType] = summary.totalUsed;
        totalUsed += summary.totalUsed;
      }

      return {
        key: option.value,
        label: option.label,
        byMaterial,
        totalUsed,
        hasInput,
      };
    });

    const grandByMaterial = emptyByMaterial();
    let grandTotal = 0;
    for (const row of rows) {
      grandTotal += row.totalUsed;
      for (const materialType of productionMaterialTypes) {
        grandByMaterial[materialType] += row.byMaterial[materialType];
      }
    }

    return { rows, grandByMaterial, grandTotal };
  })();

  const filledVariants = variantTotalsSummary.rows.filter((r) => r.hasInput);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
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
              ? "Edit Catatan Pemakaian Bahan Baku"
              : "Catatan Pemakaian Bahan Baku Produksi"
          }
          description="Satu laporan untuk setiap tanggal. Pilih varian produk, isi per bahan baku & mesin, lalu ganti varian lain — semua data tetap tersimpan."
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
                  <ShieldCheck
                    size={15}
                    className="shrink-0 text-brand-600"
                    aria-hidden="true"
                  />
                  <span className="truncate">{submittedBy}</span>
                </span>
                <span className="shrink-0 text-[11px] font-normal text-slate-500">
                  {dailyReport ? "Tercatat" : "Dari akun login"}
                </span>
              </div>
            </div>
          </div>

          {filledVariants.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-950">
              <span className="font-semibold">Varian sudah diisi:</span>
              {filledVariants.map((row) => (
                <button
                  key={row.key}
                  type="button"
                  onClick={() => setActiveVariant(row.key)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium transition-colors ${
                    activeVariant === row.key
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-emerald-300 bg-white text-emerald-900 hover:border-brand-400"
                  }`}
                >
                  <CheckCircle2 size={12} aria-hidden="true" />
                  <span>{row.key}</span>
                  <span className="tabular opacity-80">
                    ({row.totalUsed.toLocaleString("id-ID")} zak)
                  </span>
                </button>
              ))}
            </div>
          )}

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
              Belum ada laporan sebelumnya. Pilih varian pada dropdown di tabel lalu isi stok awal, palet, dan sisa secara manual.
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

      <Card key={`${activeVariantKey}-${activeMaterial.materialType}`}>
        <CardHeader
          title={
            activeVariantMeta
              ? `${activeMaterial.materialType} — ${activeVariantMeta.label}`
              : activeMaterial.materialType
          }
          description={
            activeVariantMeta
              ? `Quantity dalam zak · Terpakai otomatis (Stok awal + Total tambahan − Sisa) · Total terpakai ${activeMaterial.materialType} (${activeVariant}): ${activeMaterialSummary.totalUsed.toLocaleString("id-ID")} zak.`
              : "Pilih Varian lalu isi stok awal, palet, dan sisa."
          }
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={activeVariant}
                onChange={(event) =>
                  setActiveVariant(
                    event.target.value as ProductionMaterialVariant,
                  )
                }
                aria-label="Varian"
                className={`h-9 w-32 shrink-0 rounded-lg border bg-white px-2.5 text-xs font-semibold transition-colors focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/20 ${
                  !activeVariant
                    ? "border-brand-400 text-brand-700"
                    : "border-slate-300 text-slate-900"
                }`}
              >
                <option value="" disabled>
                  Varian
                </option>
                {productionMaterialVariantOptions.map((option) => {
                  const row = variantTotalsSummary.rows.find(
                    (r) => r.key === option.value,
                  );
                  return (
                    <option key={option.value} value={option.value}>
                      {option.value}
                      {row?.hasInput ? " ✓" : ""}
                    </option>
                  );
                })}
              </select>
              {visiblePalletCount < palletNumbers.length && (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="h-9 whitespace-nowrap"
                    disabled={!canEditDailyReport}
                    onClick={() =>
                      setExtraPalletsByKey((current) => ({
                        ...current,
                        [palletStateKey]: Math.min(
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
                    className="h-9 whitespace-nowrap"
                    disabled={!canEditDailyReport}
                    onClick={() =>
                      setExtraPalletsByKey((current) => ({
                        ...current,
                        [palletStateKey]: palletNumbers.length,
                      }))
                    }
                  >
                    Tampilkan 20 Palet
                  </Button>
                </>
              )}
            </div>
          }
        />
        <div className="overflow-x-auto">
          {/* Column-major layout: DOM focus order goes top-to-bottom per machine so Mobile/Tablet Next & Enter always move down to the next pallet row */}
          <div
            className="flex min-w-max text-sm"
            role="grid"
            aria-label={`${activeMaterial.materialType} ${activeVariantMeta?.label ?? "Varian"}`}
          >
            {/* Sticky Left Label Column */}
            <div className="sticky left-0 z-10 flex w-36 shrink-0 flex-col border-r border-slate-200 bg-white">
              <div className="flex h-10 items-center border-b border-slate-200 bg-slate-50 px-4 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Keterangan
              </div>
              {tableRows.map((row) => (
                <div
                  key={row.key}
                  className={`flex h-12 items-center border-b border-slate-100 px-4 last:border-b-0 ${
                    row.kind === "used"
                      ? "bg-emerald-50 font-semibold text-emerald-900"
                      : row.kind === "openingStock" || row.kind === "remaining"
                        ? "bg-white font-semibold text-slate-800"
                        : "bg-white font-normal text-slate-600"
                  }`}
                >
                  {row.label}
                </div>
              ))}
            </div>

            {/* Machine Columns M1..M13 */}
            {activeMaterial.machines.map((machine, machineIndex) => {
              const openingStock = Number(machine.openingStock) || 0;
              const remaining = Number(machine.remaining) || 0;
              const added = machine.palletQuantities.reduce(
                (total, quantity) => total + (Number(quantity) || 0),
                0,
              );
              const hasAnyInput =
                machine.openingStock.trim() !== "" ||
                machine.remaining.trim() !== "" ||
                machine.palletQuantities.some((q) => q.trim() !== "");
              const used = openingStock + added - remaining;

              return (
                <div
                  key={machineIndex}
                  className="flex w-24 shrink-0 flex-col border-r border-slate-100 last:border-r-0"
                >
                  <div className="flex h-10 items-center justify-center border-b border-slate-200 bg-slate-50/80 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    M{machineIndex + 1}
                  </div>
                  {tableRows.map((row) => (
                    <div
                      key={row.key}
                      className={`flex h-12 items-center justify-center border-b border-slate-100 px-2 last:border-b-0 ${
                        row.kind === "used" ? "bg-emerald-50/70" : ""
                      }`}
                    >
                      {row.kind === "used" ? (
                        <span
                          className={`tabular font-semibold ${
                            !activeVariant || !hasAnyInput
                              ? "text-slate-300"
                              : used < 0
                                ? "text-red-700"
                                : "text-emerald-800"
                          }`}
                        >
                          {activeVariant && hasAnyInput
                            ? used.toLocaleString("id-ID")
                            : ""}
                        </span>
                      ) : (
                        <input
                          ref={(el) => {
                            const cellKey = `${activeVariantKey}:${activeMaterialIndex}:${row.key}:${machineIndex}`;
                            if (el) cellRefs.current.set(cellKey, el);
                            else cellRefs.current.delete(cellKey);
                          }}
                          type="number"
                          inputMode="numeric"
                          enterKeyHint="next"
                          min="0"
                          step="1"
                          value={
                            !activeVariant
                              ? ""
                              : row.kind === "openingStock"
                                ? machine.openingStock
                                : row.kind === "remaining"
                                  ? machine.remaining
                                  : machine.palletQuantities[row.palletIndex]
                          }
                          onFocus={(event) => event.currentTarget.select()}
                          onKeyDown={(event) =>
                            handleCellKeyDown(event, row.key, machineIndex)
                          }
                          onChange={(event) => {
                            if (
                              row.kind === "openingStock" ||
                              row.kind === "remaining"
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
                          disabled={!canEditCells}
                          aria-label={`${activeVariant || "Varian"} ${activeMaterial.materialType} ${row.label} M${machineIndex + 1}`}
                          className={`${controlCompactClass} tabular min-h-9 text-right`}
                        />
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Rekap Total Bahan Baku Terpakai per Varian */}
      <Card>
        <CardHeader
          title="Total Bahan Baku Terpakai per Varian"
          description="Otomatis menjumlahkan Terpakai (Stok awal + Total tambahan − Sisa) untuk setiap varian lintas semua bahan baku & mesin M1–M13. Klik baris varian untuk membuka inputannya."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-5 py-3 text-left">Varian</th>
                {productionMaterialTypes.map((materialType) => (
                  <th key={materialType} className="px-3 py-3 text-right">
                    {materialType}
                  </th>
                ))}
                <th className="px-5 py-3 text-right text-emerald-800">
                  Total Terpakai (zak)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {variantTotalsSummary.rows.map((row) => {
                const isSelected = activeVariant === row.key;
                return (
                  <tr
                    key={row.key}
                    onClick={() => setActiveVariant(row.key)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-brand-50/70"
                        : row.totalUsed > 0
                          ? "bg-white hover:bg-slate-50"
                          : "bg-slate-50/30 text-slate-400 hover:bg-slate-50"
                    }`}
                  >
                    <th
                      className={`px-5 py-2.5 text-left font-medium ${
                        isSelected
                          ? "font-semibold text-brand-900"
                          : row.totalUsed > 0
                            ? "text-slate-900"
                            : "text-slate-400"
                      }`}
                    >
                      {row.label}
                    </th>
                    {productionMaterialTypes.map((materialType) => {
                      const amount = row.byMaterial[materialType];
                      return (
                        <td
                          key={materialType}
                          className="tabular px-3 py-2.5 text-right"
                        >
                          {amount > 0 ? amount.toLocaleString("id-ID") : "—"}
                        </td>
                      );
                    })}
                    <td
                      className={`tabular px-5 py-2.5 text-right font-semibold ${
                        row.totalUsed > 0
                          ? "text-emerald-800"
                          : "text-slate-300"
                      }`}
                    >
                      {row.totalUsed > 0
                        ? `${row.totalUsed.toLocaleString("id-ID")} zak`
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-emerald-200 bg-emerald-50/80 font-semibold text-emerald-950">
                <th className="px-5 py-3 text-left">Total Keseluruhan</th>
                {productionMaterialTypes.map((materialType) => {
                  const amount =
                    variantTotalsSummary.grandByMaterial[materialType];
                  return (
                    <td
                      key={materialType}
                      className="tabular px-3 py-3 text-right"
                    >
                      {amount > 0 ? amount.toLocaleString("id-ID") : "—"}
                    </td>
                  );
                })}
                <td className="tabular px-5 py-3 text-right text-emerald-900">
                  {variantTotalsSummary.grandTotal.toLocaleString("id-ID")} zak
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <div className="sticky bottom-3 z-10 flex flex-wrap justify-end gap-2 rounded-xl border border-slate-200 bg-white/95 px-5 py-3.5 shadow-md backdrop-blur-xs">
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
  );
}
