"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { useOperations } from "@/components/operations/OperationsProvider";
import ProductionQuickSwitcherBar, {
  getNextUnfilledSwitcherTarget,
  normalizeSwitcherKeyFromProductionType,
} from "@/components/operations/ProductionQuickSwitcherBar";
import {
  parseMachineNumberFromLabel,
  resolveProductionLineAttendance,
} from "@/lib/attendance";
import { getReporterNameForRole } from "@/lib/authRoles";
import { extractApiError } from "@/lib/operationsApiError";
import { useFormDraftAutoSave } from "@/lib/useFormDraftAutoSave";
import DraftAutoSaveBanner from "@/components/operations/DraftAutoSaveBanner";
import {
  Button,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
  FormErrorAlert,
  PageHeader,
} from "@/components/ui";
import {
  getLocalDateString,
  ProductionType,
} from "@/data/mockOperations";
import AttendanceNameInput from "@/components/operations/AttendanceNameInput";
import ProductionLineIcon from "@/components/operations/ProductionLineIcon";
import type { OperationsReport } from "@/types/operations";
import {
  MAIZENA_MAX_ROLL_ROWS_PER_VARIANT,
  MAIZENA_RAW_MATERIAL_KG_PER_SACK,
  maizenaProductTypes,
  maizenaRawMaterialTypes,
  maizenaRollVariants,
  type MaizenaRollVariant,
} from "@/types/maizenaProduction";
import {
  SAGU_MAX_ROLL_ROWS_PER_VARIANT,
  SAGU_RAW_MATERIAL_KG_PER_SACK,
  saguProductTypes,
  saguRawMaterialTypes,
  saguRollVariants,
  type SaguRollVariant,
} from "@/types/saguProduction";
import {
  cinnamonProductTypes,
  cinnamonRawMaterialTypes,
} from "@/types/cinnamonProduction";
import {
  createTapiocaProductionFormValues,
  tapiocaProductTypes,
  type TapiocaProduction,
  type TapiocaProductionFormValues,
  type TapiocaProductType,
} from "@/types/tapiocaProduction";
import TapiocaProductionFields from "@/components/operations/TapiocaProductionFields";
import VariantRollInputSection, {
  type VariantRollEntryFormValue,
} from "@/components/operations/VariantRollInputSection";
import type { AttendanceRole } from "@/types/operations";

const MAIZENA_ROLL_VARIANT_OPTIONS = maizenaRollVariants.map((variant) => ({
  value: variant,
  label: variant,
}));

const SAGU_ROLL_VARIANT_OPTIONS = saguRollVariants.map((variant) => ({
  value: variant,
  label: variant.replace(/^Sagu Merpati /, ""),
}));

type MaizenaFormValues = {
  selectedProductTypes: (typeof maizenaProductTypes)[number][];
  operatorName: string;
  technicianName: string;
  machineCounters: {
    machineNumber: string;
    counter: string;
    isError?: boolean;
  }[];
  productionStaffNames: string[];
  maizenaRoll: string;
  maizenaRollKilograms: string;
  rollEntries: VariantRollEntryFormValue[];
  products: {
    productType: (typeof maizenaProductTypes)[number];
    kilograms: string;
    dus: string;
  }[];
  rawMaterials: {
    materialType: (typeof maizenaRawMaterialTypes)[number];
    kilograms: string;
    sacks: string;
  }[];
};

type SaguFormValues = {
  operatorNames: string[];
  technicianNames: string[];
  machineCounters: {
    machineNumber: string;
    counter: string;
    isError?: boolean;
  }[];
  productionStaffNames: string[];
  rollCounts: string[];
  rollWeightsKg: string[];
  rollEntries: VariantRollEntryFormValue[];
  responsibleName: string;
  products: {
    productType: (typeof saguProductTypes)[number];
    dus: string;
  }[];
  rawMaterials: {
    materialType: (typeof saguRawMaterialTypes)[number];
    kilograms: string;
    sacks: string;
  }[];
};

type CinnamonFormValues = {
  operatorNames: string[];
  technicianNames: string[];
  machineCounters: {
    machineNumber: string;
    counter: string;
    isError?: boolean;
  }[];
  productionStaffNames: string[];
  rollCounts: string[];
  rollWeightsKg: string[];
  responsibleName: string;
  products: {
    productType: (typeof cinnamonProductTypes)[number];
    dus: string;
  }[];
  rawMaterials: {
    materialType: (typeof cinnamonRawMaterialTypes)[number];
    kilograms: string;
  }[];
};

function parseAmount(
  value: string,
  mustBeInteger: boolean,
): number | null | undefined {
  if (!value.trim()) return null;
  const amount = Number(value);
  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    (mustBeInteger && !Number.isSafeInteger(amount))
  ) {
    return undefined;
  }
  return amount;
}

/** Membaca selisih counter yang dapat bernilai negatif, nol, atau positif. */
function parseSignedAmount(
  value: string,
  mustBeInteger: boolean,
): number | null | undefined {
  if (!value.trim()) return null;
  const amount = Number(value);
  if (
    !Number.isFinite(amount) ||
    (mustBeInteger && !Number.isSafeInteger(amount))
  ) {
    return undefined;
  }
  return amount;
}

function calculateRawMaterialKg(
  sacksInput: string,
  kgPerSack: number,
): string {
  const trimmed = sacksInput.trim();
  if (!trimmed) return "";
  const sacks = Number(trimmed);
  if (!Number.isFinite(sacks) || sacks < 0) return "";
  return String(Math.round(sacks * kgPerSack * 100) / 100);
}

function pickNextMachineNumber(
  existingNumbers: readonly string[],
  max = 13,
): string {
  const used = new Set(existingNumbers.map((val) => val.trim()).filter(Boolean));
  for (let num = 1; num <= max; num += 1) {
    if (!used.has(String(num))) return String(num);
  }
  return "";
}

export default function ProductionReportForm({
  type,
  initialReport,
  onCancel,
  onSaved,
  backHref,
  backLabel,
}: {
  type: ProductionType;
  initialReport?: OperationsReport;
  onCancel?: () => void;
  onSaved?: () => void;
  backHref?: string;
  backLabel?: string;
}) {
  const router = useRouter();
  const { role } = useAuthSession();
  const { data, ready, saveReport, updateReport } = useOperations();
  const [reportDate, setReportDate] = useState(
    () => initialReport?.reportDate ?? getLocalDateString(),
  );
  const submittedBy = initialReport?.submittedBy ?? getReporterNameForRole(role);
  const [notes, setNotes] = useState(() => initialReport?.notes ?? "");
  const [maizena, setMaizena] = useState<MaizenaFormValues>(() => {
    const saved = initialReport?.maizenaProduction;
    const savedMachineCounters = saved?.machineCounters?.map((row) => ({
      machineNumber:
        row.machineNumber === null ? "" : String(row.machineNumber),
      counter: row.counter === null ? "" : String(row.counter),
      ...(row.isError ? { isError: true } : {}),
    }));
    const savedSelectedProductTypes: (typeof maizenaProductTypes)[number][] =
      saved?.selectedProductTypes?.length
        ? [...saved.selectedProductTypes]
        : saved
          ? (() => {
              const filled = saved.products
                .filter(
                  (item) =>
                    (item.dus !== null && item.dus !== undefined) ||
                    (item.kilograms !== null && item.kilograms !== undefined),
                )
                .map((item) => item.productType);
              return filled.length > 0 ? filled : [...maizenaProductTypes];
            })()
          : [];
    return {
      selectedProductTypes: savedSelectedProductTypes,
      operatorName: saved?.operatorName ?? "",
      technicianName: saved?.technicianName ?? "",
      machineCounters:
        savedMachineCounters?.length
          ? savedMachineCounters
          : saved?.machineCounter !== null && saved?.machineCounter !== undefined
            ? [{ machineNumber: "", counter: String(saved.machineCounter) }]
            : [{ machineNumber: "", counter: "" }],
      productionStaffNames:
        saved?.productionStaffNames?.length
          ? [...saved.productionStaffNames]
          : saved?.productionStaffName
            ? [saved.productionStaffName]
            : [""],
      maizenaRoll:
        saved?.maizenaRoll === null || saved?.maizenaRoll === undefined
          ? ""
          : String(saved.maizenaRoll),
      maizenaRollKilograms:
        saved?.maizenaRollKilograms === null ||
        saved?.maizenaRollKilograms === undefined
          ? ""
          : String(saved.maizenaRollKilograms),
      rollEntries: saved?.rollEntries?.length
        ? saved.rollEntries.map((row) => ({
            variant: row.variant ?? "",
            rollCount:
              row.rollCount === null || row.rollCount === undefined
                ? ""
                : String(row.rollCount),
            kilograms:
              row.kilograms === null || row.kilograms === undefined
                ? ""
                : String(row.kilograms),
          }))
        : (saved?.maizenaRoll !== null && saved?.maizenaRoll !== undefined) ||
            (saved?.maizenaRollKilograms !== null &&
              saved?.maizenaRollKilograms !== undefined)
          ? [
              {
                variant: "",
                rollCount:
                  saved?.maizenaRoll === null || saved?.maizenaRoll === undefined
                    ? ""
                    : String(saved.maizenaRoll),
                kilograms:
                  saved?.maizenaRollKilograms === null ||
                  saved?.maizenaRollKilograms === undefined
                    ? ""
                    : String(saved.maizenaRollKilograms),
              },
            ]
          : [],
      products: maizenaProductTypes.map((productType) => {
        const product = saved?.products.find((item) => item.productType === productType);
        return {
          productType,
          kilograms:
            product?.kilograms === null || product?.kilograms === undefined
              ? ""
              : String(product.kilograms),
          dus:
            product?.dus === null || product?.dus === undefined
              ? ""
              : String(product.dus),
        };
      }),
      rawMaterials: maizenaRawMaterialTypes.map((materialType) => {
        const material = saved?.rawMaterials.find(
          (item) => item.materialType === materialType,
        );
        const resolvedKg =
          material?.kilograms ??
          (material?.sacks !== null && material?.sacks !== undefined
            ? material.sacks * MAIZENA_RAW_MATERIAL_KG_PER_SACK
            : null);
        return {
          materialType,
          kilograms:
            resolvedKg === null || resolvedKg === undefined
              ? ""
              : String(resolvedKg),
          sacks:
            material?.sacks === null || material?.sacks === undefined
              ? ""
              : String(material.sacks),
        };
      }),
    };
  });
  const [sagu, setSagu] = useState<SaguFormValues>(() => {
    const saved = initialReport?.saguProduction;
    return {
      operatorNames: saved?.operatorNames.length
        ? [...saved.operatorNames]
        : [""],
      technicianNames: saved?.technicianNames.length
        ? [...saved.technicianNames]
        : [""],
      machineCounters: saved?.machineCounters.length
        ? saved.machineCounters.map((row) => ({
            machineNumber:
              row.machineNumber === null ? "" : String(row.machineNumber),
            counter: row.counter === null ? "" : String(row.counter),
            ...(row.isError ? { isError: true } : {}),
          }))
        : [{ machineNumber: "", counter: "" }],
      productionStaffNames: saved?.productionStaffNames.length
        ? [...saved.productionStaffNames]
        : [""],
      rollCounts: saved?.rollCounts.length
        ? saved.rollCounts.map(String)
        : [""],
      rollWeightsKg: saved?.rollCounts.length
        ? saved.rollCounts.map((_, idx) => {
            const weight = saved.rollWeightsKg?.[idx];
            return weight === null || weight === undefined ? "" : String(weight);
          })
        : [""],
      rollEntries: saved?.rollEntries?.length
        ? saved.rollEntries.map((row) => ({
            variant: row.variant ?? "",
            rollCount:
              row.rollCount === null || row.rollCount === undefined
                ? ""
                : String(row.rollCount),
            kilograms:
              row.kilograms === null || row.kilograms === undefined
                ? ""
                : String(row.kilograms),
          }))
        : saved?.rollCounts.length
          ? saved.rollCounts.map((count, idx) => {
              const weight = saved.rollWeightsKg?.[idx];
              return {
                variant: "",
                rollCount: String(count),
                kilograms:
                  weight === null || weight === undefined ? "" : String(weight),
              };
            })
          : [],
      responsibleName: saved?.responsibleName ?? "",
      products: saguProductTypes.map((productType) => {
        const product = saved?.products.find((item) => item.productType === productType);
        return {
          productType,
          dus: product?.dus === null || product?.dus === undefined
            ? ""
            : String(product.dus),
        };
      }),
      rawMaterials: saguRawMaterialTypes.map((materialType) => {
        const material = saved?.rawMaterials.find(
          (item) => item.materialType === materialType,
        );
        const resolvedKg =
          material?.kilograms ??
          (material?.sacks !== null && material?.sacks !== undefined
            ? material.sacks * SAGU_RAW_MATERIAL_KG_PER_SACK
            : null);
        return {
          materialType,
          kilograms:
            resolvedKg === null || resolvedKg === undefined
              ? ""
              : String(resolvedKg),
          sacks:
            material?.sacks === null || material?.sacks === undefined
              ? ""
              : String(material.sacks),
        };
      }),
    };
  });
  const [tapioca, setTapioca] = useState<TapiocaProductionFormValues>(() =>
    createTapiocaProductionFormValues(initialReport?.tapiocaProduction),
  );
  const [cinnamon, setCinnamon] = useState<CinnamonFormValues>(() => {
    const saved = initialReport?.cinnamonProduction;
    return {
      operatorNames: saved?.operatorNames.length
        ? [...saved.operatorNames]
        : [""],
      technicianNames: saved?.technicianNames.length
        ? [...saved.technicianNames]
        : [""],
      machineCounters: saved?.machineCounters.length
        ? saved.machineCounters.map((row) => ({
            machineNumber:
              row.machineNumber === null ? "" : String(row.machineNumber),
            counter: row.counter === null ? "" : String(row.counter),
            ...(row.isError ? { isError: true } : {}),
          }))
        : [{ machineNumber: "", counter: "" }],
      productionStaffNames: saved?.productionStaffNames.length
        ? [...saved.productionStaffNames]
        : [""],
      rollCounts: saved?.rollCounts.length
        ? saved.rollCounts.map(String)
        : [""],
      rollWeightsKg: saved?.rollCounts.length
        ? saved.rollCounts.map((_, idx) => {
            const weight = saved.rollWeightsKg?.[idx];
            return weight === null || weight === undefined ? "" : String(weight);
          })
        : [""],
      responsibleName: saved?.responsibleName ?? "",
      products: cinnamonProductTypes.map((productType) => {
        const product = saved?.products.find(
          (item) => item.productType === productType,
        );
        return {
          productType,
          dus:
            product?.dus === null || product?.dus === undefined
              ? ""
              : String(product.dus),
        };
      }),
      rawMaterials: cinnamonRawMaterialTypes.map((materialType) => {
        const material = saved?.rawMaterials.find(
          (item) => item.materialType === materialType,
        );
        return {
          materialType,
          kilograms:
            material?.kilograms === null || material?.kilograms === undefined
              ? ""
              : String(material.kilograms),
        };
      }),
    };
  });
  const updateMaizenaProductSelection = (
    productType: (typeof maizenaProductTypes)[number],
    isSelected: boolean,
  ) => {
    setDirty(true);
    setMaizena((current) => {
      if (current.selectedProductTypes.includes(productType) === isSelected) {
        return current;
      }
      const selectedProductTypes = isSelected
        ? [...current.selectedProductTypes, productType]
        : current.selectedProductTypes.filter((item) => item !== productType);
      return {
        ...current,
        selectedProductTypes,
      };
    });
  };
  const updateTapiocaProductSelection = (
    productType: TapiocaProductType,
    isSelected: boolean,
  ) => {
    setDirty(true);
    setTapioca((current) => {
      if (current.selectedProductTypes.includes(productType) === isSelected) {
        return current;
      }
      const selectedProductTypes = isSelected
        ? [...current.selectedProductTypes, productType]
        : current.selectedProductTypes.filter((item) => item !== productType);

      return {
        ...current,
        selectedProductTypes,
        machineCounters: current.machineCounters.filter((row) =>
          selectedProductTypes.includes(row.productType),
        ),
        products: selectedProductTypes.map(
          (item) =>
            current.products.find((row) => row.productType === item) ?? {
              productType: item,
              sacks: "",
            },
        ),
        kanjiReworkProducts: selectedProductTypes.map(
          (item) =>
            current.kanjiReworkProducts.find(
              (row) => row.productType === item,
            ) ?? {
              productType: item,
              totalResult: "",
            },
        ),
      };
    });
  };
  const resolvedLineAttendance = useMemo(
    () =>
      resolveProductionLineAttendance({
        attendance: data.attendance,
        employees: data.employees,
        reportDate,
        productionTypeId: type.id,
      }),
    [data.attendance, data.employees, reportDate, type.id],
  );
  const attendanceByRole = resolvedLineAttendance.byRole;
  const operationalTaskAttended = resolvedLineAttendance.operationalTasks;
  const orderedTapiocaTasks = resolvedLineAttendance.orderedTapiocaTasks;
  const lineWorkersAttended = resolvedLineAttendance.lineWorkers;
  const allAttendedInLine = resolvedLineAttendance.allInLine;
  const totalAttendedTeamCount =
    attendanceByRole.machine_operator.length + lineWorkersAttended.length;

  const mergeUniqueNames = (existing: string[], incoming: string[]) => {
    const cleaned = existing.map((name) => name.trim()).filter(Boolean);
    const seen = new Set(cleaned.map((name) => name.toLocaleLowerCase()));
    const additions = incoming.filter(
      (name) => !seen.has(name.toLocaleLowerCase()),
    );
    const merged = [...cleaned, ...additions];
    return merged.length > 0 ? merged : [""];
  };

  const teamManuallyEditedRef = useRef(false);
  const lastAutoFilledSignatureRef = useRef("");

  const resolveAttendedMachineNumbers = (
    entries: readonly { workMachine: string | null }[],
  ): string[] => {
    const unique = new Set<string>();
    for (const entry of entries) {
      const parsed = parseMachineNumberFromLabel(entry.workMachine);
      if (parsed.number && parsed.prefix !== "MJ") {
        unique.add(parsed.number);
      }
    }
    return Array.from(unique).sort((a, b) => Number(a) - Number(b));
  };

  const mapTapiocaLineToProductType = (
    productionTypeId: string | null | undefined,
  ): TapiocaProductType | null => {
    switch (productionTypeId) {
      case "tapioka-1kg":
        return "Tepung Tapioka 1 kg";
      case "tapioka-500gr":
        return "Tepung Tapioka 500 gr";
      case "tapioka-200gr":
        return "Tepung Tapioka 200 gr";
      case "tapioka-2kg":
        return "Tepung Tapioka 2 kg";
      default:
        return null;
    }
  };

  const [dirty, setDirty] = useState(false);

  const draftStorageKey = `production:${type.id.startsWith("tapioka-") ? "tapioka" : type.id}:${initialReport?.id ?? "new"}`;
  const draftState = useMemo(
    () => ({
      reportDate,
      notes,
      ...(type.id === "maizena-rk" ? { maizena } : {}),
      ...(type.id === "sagu" ? { sagu } : {}),
      ...(type.id === "kayu-manis" ? { cinnamon } : {}),
      ...(type.id.startsWith("tapioka-") ? { tapioca } : {}),
    }),
    [cinnamon, maizena, notes, reportDate, sagu, tapioca, type.id],
  );

  const {
    savedAt: draftSavedAt,
    restored: draftRestored,
    flushDraft,
    clearDraft,
    markSystemUpdate,
  } = useFormDraftAutoSave<typeof draftState>({
    storageKey: draftStorageKey,
    state: draftState,
    dirty,
    onRestore: (draft) => {
      const hasSavedTeamInDraft =
        (type.id === "maizena-rk" &&
          Boolean(
            draft.maizena?.operatorName?.trim() ||
              draft.maizena?.productionStaffNames?.some((n) => n.trim()),
          )) ||
        (type.id === "sagu" &&
          Boolean(
            draft.sagu?.operatorNames?.some((n) => n.trim()) ||
              draft.sagu?.productionStaffNames?.some((n) => n.trim()),
          )) ||
        (type.id === "kayu-manis" &&
          Boolean(
            draft.cinnamon?.operatorNames?.some((n) => n.trim()) ||
              draft.cinnamon?.productionStaffNames?.some((n) => n.trim()),
          )) ||
        (type.id.startsWith("tapioka-") &&
          Boolean(
            draft.tapioca?.operatorNames?.some((n) => n.trim()) ||
              draft.tapioca?.staffAssignments?.some((r) => r.name.trim()),
          ));
      if (hasSavedTeamInDraft) {
        teamManuallyEditedRef.current = true;
      }
      if (typeof draft.reportDate === "string" && draft.reportDate) {
        setReportDate(draft.reportDate);
      }
      if (typeof draft.notes === "string") {
        setNotes(draft.notes);
      }
      if (draft.maizena && type.id === "maizena-rk") {
        setMaizena((current) => ({
          ...current,
          ...draft.maizena,
          selectedProductTypes: Array.isArray(draft.maizena?.selectedProductTypes)
            ? draft.maizena.selectedProductTypes.filter((item) =>
                (maizenaProductTypes as readonly string[]).includes(item),
              )
            : current.selectedProductTypes,
          rollEntries: Array.isArray(draft.maizena?.rollEntries)
            ? draft.maizena.rollEntries
            : current.rollEntries,
          products: maizenaProductTypes.map((productType) => {
            const found = draft.maizena?.products?.find(
              (item) => item.productType === productType,
            );
            return found ?? { productType, kilograms: "", dus: "" };
          }),
          rawMaterials: maizenaRawMaterialTypes.map((materialType) => {
            const found = draft.maizena?.rawMaterials?.find(
              (item) => item.materialType === materialType,
            );
            return found ?? { materialType, kilograms: "", sacks: "" };
          }),
        }));
      }
      if (draft.sagu && type.id === "sagu") {
        setSagu((current) => ({
          ...current,
          ...draft.sagu,
          rollEntries: Array.isArray(draft.sagu?.rollEntries)
            ? draft.sagu.rollEntries
            : current.rollEntries,
        }));
      }
      if (draft.cinnamon && type.id === "kayu-manis") {
        setCinnamon((current) => ({ ...current, ...draft.cinnamon }));
      }
      if (draft.tapioca && type.id.startsWith("tapioka-")) {
        setTapioca((current) => {
          const restoredTypes = Array.isArray(draft.tapioca?.selectedProductTypes)
            ? draft.tapioca.selectedProductTypes.filter((item) =>
                (tapiocaProductTypes as readonly string[]).includes(item),
              )
            : current.selectedProductTypes;
          const restoredProducts = restoredTypes.map(
            (item) =>
              draft.tapioca?.products?.find(
                (row) => row.productType === item,
              ) ?? { productType: item, sacks: "" },
          );
          const restoredRework = Array.isArray(draft.tapioca?.kanjiReworkProducts)
            ? restoredTypes.map(
                (item) =>
                  draft.tapioca?.kanjiReworkProducts?.find(
                    (row) => row.productType === item,
                  ) ?? { productType: item, totalResult: "" },
              )
            : restoredTypes.map((item) => ({
                productType: item,
                totalResult: "",
              }));
          return {
            ...current,
            ...draft.tapioca,
            selectedProductTypes: restoredTypes,
            products: restoredProducts,
            kanjiReworkProducts: restoredRework,
          };
        });
      }
    },
  });

  useEffect(() => {
    if (initialReport || !ready || teamManuallyEditedRef.current) return;
    const operators = attendanceByRole.machine_operator.map((e) => e.name);
    const tumpahEntries = attendanceByRole.tumpah;
    const combinedWorkers = lineWorkersAttended.map((e) => e.name);

    const taskFingerprint = orderedTapiocaTasks
      .map((e) => `${e.name}:${e.task}:${e.workMachine ?? ""}`)
      .join(",");
    const machineFingerprint = [
      ...attendanceByRole.machine_operator,
      ...lineWorkersAttended,
    ]
      .map((e) => `${e.name}:${e.workMachine ?? ""}`)
      .join(",");

    const signature = `${reportDate}|${operators.join(",")}|${combinedWorkers.join(",")}|${taskFingerprint}|${machineFingerprint}`;
    if (lastAutoFilledSignatureRef.current === signature) return;
    if (
      operators.length === 0 &&
      combinedWorkers.length === 0 &&
      lastAutoFilledSignatureRef.current === ""
    ) {
      return;
    }
    lastAutoFilledSignatureRef.current = signature;

    const attendedMachineNumbers = resolveAttendedMachineNumbers([
      ...attendanceByRole.machine_operator,
      ...tumpahEntries,
    ]);

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || teamManuallyEditedRef.current) return;
      markSystemUpdate();

      if (type.id === "sagu") {
        setSagu((current) => {
          const countersAreEmpty = current.machineCounters.every(
            (row) => !row.machineNumber.trim() && !row.counter.trim(),
          );
          return {
            ...current,
            operatorNames: operators.length > 0 ? operators : [""],
            productionStaffNames:
              combinedWorkers.length > 0 ? combinedWorkers : [""],
            machineCounters:
              countersAreEmpty && attendedMachineNumbers.length > 0
                ? attendedMachineNumbers.map((machineNumber) => ({
                    machineNumber,
                    counter: "",
                  }))
                : current.machineCounters,
          };
        });
        return;
      }

      if (type.id === "kayu-manis") {
        setCinnamon((current) => {
          const countersAreEmpty = current.machineCounters.every(
            (row) => !row.machineNumber.trim() && !row.counter.trim(),
          );
          return {
            ...current,
            operatorNames: operators.length > 0 ? operators : [""],
            productionStaffNames:
              combinedWorkers.length > 0 ? combinedWorkers : [""],
            machineCounters:
              countersAreEmpty && attendedMachineNumbers.length > 0
                ? attendedMachineNumbers.map((machineNumber) => ({
                    machineNumber,
                    counter: "",
                  }))
                : current.machineCounters,
          };
        });
        return;
      }

      if (type.id === "maizena-rk") {
        setMaizena((current) => {
          const countersAreEmpty = current.machineCounters.every(
            (row) => !row.machineNumber.trim() && !row.counter.trim(),
          );
          return {
            ...current,
            operatorName: operators[0] ?? "",
            productionStaffNames:
              combinedWorkers.length > 0 ? combinedWorkers : [""],
            machineCounters:
              countersAreEmpty && attendedMachineNumbers.length > 0
                ? attendedMachineNumbers.map((machineNumber) => ({
                    machineNumber,
                    counter: "",
                  }))
                : current.machineCounters,
          };
        });
        return;
      }

      if (type.id.startsWith("tapioka-")) {
        setTapioca((current) => {
          const countersAreEmpty = current.machineCounters.every(
            (row) => !row.machineNumber.trim() && !row.counter.trim(),
          );
          const autoCounters: TapiocaProductionFormValues["machineCounters"] = [];
          if (countersAreEmpty) {
            const seenCounterKeys = new Set<string>();
            for (const entry of [
              ...attendanceByRole.machine_operator,
              ...tumpahEntries,
            ]) {
              const parsed = parseMachineNumberFromLabel(entry.workMachine);
              if (!parsed.number || parsed.prefix === "MJ") continue;
              const productType =
                mapTapiocaLineToProductType(entry.productionTypeId) ??
                current.selectedProductTypes[0];
              if (
                !productType ||
                !current.selectedProductTypes.includes(productType)
              ) {
                continue;
              }
              const counterKey = `${productType}:${parsed.number}`;
              if (seenCounterKeys.has(counterKey)) continue;
              seenCounterKeys.add(counterKey);
              autoCounters.push({
                productType,
                machineNumber: parsed.number,
                counter: "",
              });
            }
          }

          return {
            ...current,
            operatorNames: operators.length > 0 ? operators : [""],
            machineCounters:
              autoCounters.length > 0 ? autoCounters : current.machineCounters,
            staffAssignments:
              orderedTapiocaTasks.length > 0
                ? orderedTapiocaTasks.map(({ name, task, workMachine }) => {
                    const existing = current.staffAssignments.find(
                      (row) =>
                        row.name.trim().toLocaleLowerCase() ===
                        name.toLocaleLowerCase(),
                    );
                    const parsedMachine =
                      parseMachineNumberFromLabel(workMachine);
                    const defaultSewingMachine =
                      task === "packing" && parsedMachine.number
                        ? parsedMachine.number
                        : "";
                    const defaultTumpahMachine =
                      task === "tumpah" && parsedMachine.number
                        ? parsedMachine.number
                        : "";
                    return existing
                      ? {
                          ...existing,
                          task,
                          sewingMachineNumber:
                            task === "packing"
                              ? existing.sewingMachineNumber ||
                                defaultSewingMachine
                              : "",
                          machineNumber:
                            task === "tumpah"
                              ? existing.machineNumber || defaultTumpahMachine
                              : "",
                          color: task === "packing" ? existing.color : "",
                        }
                      : {
                          name,
                          task,
                          machineNumber: defaultTumpahMachine,
                          sewingMachineNumber: defaultSewingMachine,
                          color: "",
                        };
                  })
                : [
                    {
                      name: "",
                      task: "packing" as const,
                      machineNumber: "",
                      sewingMachineNumber: "",
                      color: "",
                    },
                  ],
          };
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [
    attendanceByRole,
    initialReport,
    lineWorkersAttended,
    markSystemUpdate,
    orderedTapiocaTasks,
    ready,
    reportDate,
    type.id,
  ]);

  const fillAllTeamFromAttendance = () => {
    setDirty(true);
    teamManuallyEditedRef.current = false;
    const operators = attendanceByRole.machine_operator.map((e) => e.name);
    const combinedWorkers = lineWorkersAttended.map((e) => e.name);

    if (type.id === "sagu") {
      setSagu((current) => ({
        ...current,
        operatorNames: mergeUniqueNames(current.operatorNames, operators),
        productionStaffNames: mergeUniqueNames(
          current.productionStaffNames,
          combinedWorkers,
        ),
      }));
      return;
    }

    if (type.id === "kayu-manis") {
      setCinnamon((current) => ({
        ...current,
        operatorNames: mergeUniqueNames(current.operatorNames, operators),
        productionStaffNames: mergeUniqueNames(
          current.productionStaffNames,
          combinedWorkers,
        ),
      }));
      return;
    }

    if (type.id === "maizena-rk") {
      setMaizena((current) => ({
        ...current,
        operatorName: current.operatorName.trim() || operators[0] || "",
        productionStaffNames: mergeUniqueNames(
          current.productionStaffNames,
          combinedWorkers,
        ),
      }));
      return;
    }

    if (type.id.startsWith("tapioka-")) {
      setTapioca((current) => {
        const cleanedAssignments = current.staffAssignments.filter(
          (row) => row.name.trim() !== "",
        );
        const incomingByName = new Map(
          orderedTapiocaTasks.map((item) => [
            item.name.toLocaleLowerCase(),
            item,
          ]),
        );
        const seenNames = new Set<string>();
        const updatedExisting = cleanedAssignments.map((row) => {
          const key = row.name.trim().toLocaleLowerCase();
          seenNames.add(key);
          const matched = incomingByName.get(key);
          if (!matched) return row;
          const parsedMachine = parseMachineNumberFromLabel(matched.workMachine);
          if (row.task !== matched.task) {
            return {
              ...row,
              task: matched.task,
              machineNumber:
                matched.task === "tumpah" && parsedMachine.number
                  ? parsedMachine.number
                  : "",
              sewingMachineNumber:
                matched.task === "packing" && parsedMachine.number
                  ? parsedMachine.number
                  : "",
              color: matched.task === "packing" ? row.color : "",
            };
          }
          return {
            ...row,
            machineNumber:
              matched.task === "tumpah"
                ? row.machineNumber || (parsedMachine.number ?? "")
                : "",
            sewingMachineNumber:
              matched.task === "packing"
                ? row.sewingMachineNumber || (parsedMachine.number ?? "")
                : "",
          };
        });

        const newAssignments = orderedTapiocaTasks
          .filter(({ name }) => {
            const key = name.toLocaleLowerCase();
            if (seenNames.has(key)) return false;
            seenNames.add(key);
            return true;
          })
          .map(({ name, task, workMachine }) => {
            const parsedMachine = parseMachineNumberFromLabel(workMachine);
            return {
              name,
              task,
              machineNumber:
                task === "tumpah" && parsedMachine.number
                  ? parsedMachine.number
                  : "",
              sewingMachineNumber:
                task === "packing" && parsedMachine.number
                  ? parsedMachine.number
                  : "",
              color: "",
            };
          });
        const nextAssignments = [...updatedExisting, ...newAssignments];
        return {
          ...current,
          operatorNames: mergeUniqueNames(current.operatorNames, operators),
          staffAssignments:
            nextAssignments.length > 0
              ? nextAssignments
              : current.staffAssignments,
        };
      });
    }
  };

  const [error, setError] = useState("");
  const [missingFields, setMissingFields] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const reportValidationError = (message: string, missing: string[] = []) => {
    setError(message);
    setMissingFields(missing);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleResetLocalDraft = () => {
    clearDraft({ resetBaseline: true });
    setDirty(false);
    teamManuallyEditedRef.current = false;
    lastAutoFilledSignatureRef.current = "";
    setReportDate(initialReport?.reportDate ?? getLocalDateString());
    setNotes(initialReport?.notes ?? "");
    if (type.id === "maizena-rk") {
      setMaizena({
        selectedProductTypes:
          initialReport?.maizenaProduction?.selectedProductTypes?.length
            ? [...initialReport.maizenaProduction.selectedProductTypes]
            : [],
        operatorName: initialReport?.maizenaProduction?.operatorName ?? "",
        technicianName: initialReport?.maizenaProduction?.technicianName ?? "",
        machineCounters: [{ machineNumber: "", counter: "" }],
        productionStaffNames: [""],
        maizenaRoll: "",
        maizenaRollKilograms: "",
        rollEntries: [],
        products: maizenaProductTypes.map((productType) => ({
          productType,
          kilograms: "",
          dus: "",
        })),
        rawMaterials: maizenaRawMaterialTypes.map((materialType) => ({
          materialType,
          kilograms: "",
          sacks: "",
        })),
      });
    } else if (type.id === "sagu") {
      setSagu({
        operatorNames: [""],
        technicianNames: [""],
        machineCounters: [{ machineNumber: "", counter: "" }],
        productionStaffNames: [""],
        rollCounts: [""],
        rollWeightsKg: [""],
        rollEntries: [],
        responsibleName: "",
        products: saguProductTypes.map((productType) => ({
          productType,
          dus: "",
        })),
        rawMaterials: saguRawMaterialTypes.map((materialType) => ({
          materialType,
          kilograms: "",
          sacks: "",
        })),
      });
    } else if (type.id === "kayu-manis") {
      setCinnamon({
        operatorNames: [""],
        technicianNames: [""],
        machineCounters: [{ machineNumber: "", counter: "" }],
        productionStaffNames: [""],
        rollCounts: [""],
        rollWeightsKg: [""],
        responsibleName: "",
        products: cinnamonProductTypes.map((productType) => ({
          productType,
          dus: "",
        })),
        rawMaterials: cinnamonRawMaterialTypes.map((materialType) => ({
          materialType,
          kilograms: "",
        })),
      });
    } else if (type.id.startsWith("tapioka-")) {
      setTapioca(createTapiocaProductionFormValues(initialReport?.tapiocaProduction));
    }
  };

  const updateMaizenaField = (
    field:
      | "operatorName"
      | "technicianName"
      | "maizenaRoll"
      | "maizenaRollKilograms",
    value: string,
  ) => {
    setDirty(true);
    if (field === "operatorName" || field === "technicianName") {
      teamManuallyEditedRef.current = true;
    }
    setMaizena((current) => ({ ...current, [field]: value }));
  };

  const updateMaizenaStaff = (index: number, value: string) => {
    setDirty(true);
    teamManuallyEditedRef.current = true;
    setMaizena((current) => ({
      ...current,
      productionStaffNames: current.productionStaffNames.map((name, rowIndex) =>
        rowIndex === index ? value : name,
      ),
    }));
  };

  const addMaizenaStaff = () => {
    setDirty(true);
    teamManuallyEditedRef.current = true;
    setMaizena((current) => ({
      ...current,
      productionStaffNames: [...current.productionStaffNames, ""],
    }));
  };

  const removeMaizenaStaff = (index: number) => {
    setDirty(true);
    teamManuallyEditedRef.current = true;
    setMaizena((current) => {
      const next = current.productionStaffNames.filter(
        (_, rowIndex) => rowIndex !== index,
      );
      return {
        ...current,
        productionStaffNames: next.length > 0 ? next : [""],
      };
    });
  };

  const addAttendedMaizenaStaff = () => {
    setDirty(true);
    const presentNames = [
      ...attendanceByRole.packing.map((e) => e.name),
      ...attendanceByRole.tumpah.map((e) => e.name),
      ...attendanceByRole.pallet_output.map((e) => e.name),
      ...attendanceByRole.production_staff.map((e) => e.name),
    ];
    setMaizena((current) => ({
      ...current,
      productionStaffNames: mergeUniqueNames(
        current.productionStaffNames,
        presentNames,
      ),
    }));
  };

  const updateMaizenaCounter = (
    index: number,
    field: "machineNumber" | "counter",
    value: string,
  ) => {
    setDirty(true);
    setMaizena((current) => ({
      ...current,
      machineCounters: current.machineCounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: value } : row,
      ),
    }));
  };

  const toggleMaizenaCounterError = (index: number) => {
    setDirty(true);
    setMaizena((current) => ({
      ...current,
      machineCounters: current.machineCounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, isError: !row.isError } : row,
      ),
    }));
  };

  const addMaizenaCounter = () => {
    setDirty(true);
    setMaizena((current) =>
      current.machineCounters.length >= 13
        ? current
        : {
            ...current,
            machineCounters: [
              ...current.machineCounters,
              {
                machineNumber: pickNextMachineNumber(
                  current.machineCounters.map((row) => row.machineNumber),
                ),
                counter: "",
              },
            ],
          },
    );
  };

  const removeMaizenaCounter = (index: number) => {
    setMaizena((current) => ({
      ...current,
      machineCounters: current.machineCounters.filter(
        (_, rowIndex) => rowIndex !== index,
      ),
    }));
  };

  const updateMaizenaProduct = (
    index: number,
    field: "kilograms" | "dus",
    value: string,
  ) => {
    setMaizena((current) => ({
      ...current,
      products: current.products.map((product, productIndex) =>
        productIndex === index ? { ...product, [field]: value } : product,
      ),
    }));
  };

  const updateMaizenaMaterialSacks = (index: number, sacksValue: string) => {
    const kilograms = calculateRawMaterialKg(
      sacksValue,
      MAIZENA_RAW_MATERIAL_KG_PER_SACK,
    );
    setMaizena((current) => ({
      ...current,
      rawMaterials: current.rawMaterials.map((material, materialIndex) =>
        materialIndex === index
          ? { ...material, sacks: sacksValue, kilograms }
          : material,
      ),
    }));
  };

  const updateSaguName = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    index: number,
    value: string,
  ) => {
    setDirty(true);
    teamManuallyEditedRef.current = true;
    setSagu((current) => {
      const list = current[field].length > 0 ? current[field] : [""];
      return {
        ...current,
        [field]: list.map((name, rowIndex) =>
          rowIndex === index ? value : name,
        ),
      };
    });
  };

  const addSaguName = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
  ) => {
    teamManuallyEditedRef.current = true;
    setSagu((current) => ({
      ...current,
      [field]: [...current[field], ""],
    }));
  };

  const removeSaguName = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    index: number,
  ) => {
    teamManuallyEditedRef.current = true;
    setSagu((current) => ({
      ...current,
      [field]: current[field].filter((_, rowIndex) => rowIndex !== index),
    }));
  };

  const addAttendedSaguNames = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    role: AttendanceRole,
  ) => {
    const presentNames =
      field === "productionStaffNames"
        ? lineWorkersAttended.map((employee) => employee.name)
        : attendanceByRole[role].map((employee) => employee.name);
    setDirty(true);
    setSagu((current) => {
      const currentNames = current[field].map((name) => name.trim()).filter(Boolean);
      const existingNames = new Set(
        currentNames.map((name) => name.toLocaleLowerCase()),
      );
      const newNames = presentNames.filter(
        (name) => !existingNames.has(name.toLocaleLowerCase()),
      );
      return {
        ...current,
        [field]: [...currentNames, ...newNames].length > 0
          ? [...currentNames, ...newNames]
          : [""],
      };
    });
  };

  const updateSaguCounter = (
    index: number,
    field: "machineNumber" | "counter",
    value: string,
  ) => {
    setDirty(true);
    setSagu((current) => ({
      ...current,
      machineCounters: current.machineCounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: value } : row,
      ),
    }));
  };

  const toggleSaguCounterError = (index: number) => {
    setDirty(true);
    setSagu((current) => ({
      ...current,
      machineCounters: current.machineCounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, isError: !row.isError } : row,
      ),
    }));
  };

  const updateSaguRollEntries = (nextEntries: VariantRollEntryFormValue[]) => {
    setDirty(true);
    setSagu((current) => ({
      ...current,
      rollEntries: nextEntries,
    }));
  };

  const updateMaizenaRollEntries = (
    nextEntries: VariantRollEntryFormValue[],
  ) => {
    setDirty(true);
    setMaizena((current) => ({
      ...current,
      rollEntries: nextEntries,
    }));
  };

  const addSaguCounter = () => {
    setDirty(true);
    setSagu((current) =>
      current.machineCounters.length >= 13
        ? current
        : {
            ...current,
            machineCounters: [
              ...current.machineCounters,
              {
                machineNumber: pickNextMachineNumber(
                  current.machineCounters.map((row) => row.machineNumber),
                ),
                counter: "",
              },
            ],
          },
    );
  };

  const removeSaguCounter = (index: number) => {
    setSagu((current) => ({
      ...current,
      machineCounters: current.machineCounters.filter(
        (_, rowIndex) => rowIndex !== index,
      ),
    }));
  };

  const updateSaguProduct = (index: number, value: string) => {
    setSagu((current) => ({
      ...current,
      products: current.products.map((product, productIndex) =>
        productIndex === index ? { ...product, dus: value } : product,
      ),
    }));
  };

  const updateSaguMaterialSacks = (index: number, sacksValue: string) => {
    const kilograms = calculateRawMaterialKg(
      sacksValue,
      SAGU_RAW_MATERIAL_KG_PER_SACK,
    );
    setSagu((current) => ({
      ...current,
      rawMaterials: current.rawMaterials.map((material, materialIndex) =>
        materialIndex === index
          ? { ...material, sacks: sacksValue, kilograms }
          : material,
      ),
    }));
  };

  const updateCinnamonName = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    index: number,
    value: string,
  ) => {
    setDirty(true);
    teamManuallyEditedRef.current = true;
    setCinnamon((current) => {
      const list = current[field].length > 0 ? current[field] : [""];
      return {
        ...current,
        [field]: list.map((name, rowIndex) =>
          rowIndex === index ? value : name,
        ),
      };
    });
  };

  const addCinnamonName = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
  ) => {
    teamManuallyEditedRef.current = true;
    setCinnamon((current) => ({
      ...current,
      [field]: [...current[field], ""],
    }));
  };

  const removeCinnamonName = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    index: number,
  ) => {
    teamManuallyEditedRef.current = true;
    setCinnamon((current) => ({
      ...current,
      [field]: current[field].filter((_, rowIndex) => rowIndex !== index),
    }));
  };

  const addAttendedCinnamonNames = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    role: AttendanceRole,
  ) => {
    const presentNames =
      field === "productionStaffNames"
        ? lineWorkersAttended.map((employee) => employee.name)
        : attendanceByRole[role].map((employee) => employee.name);
    setDirty(true);
    setCinnamon((current) => {
      const currentNames = current[field]
        .map((name) => name.trim())
        .filter(Boolean);
      const existingNames = new Set(
        currentNames.map((name) => name.toLocaleLowerCase()),
      );
      const newNames = presentNames.filter(
        (name) => !existingNames.has(name.toLocaleLowerCase()),
      );
      return {
        ...current,
        [field]: [...currentNames, ...newNames].length > 0
          ? [...currentNames, ...newNames]
          : [""],
      };
    });
  };

  const updateCinnamonCounter = (
    index: number,
    field: "machineNumber" | "counter",
    value: string,
  ) => {
    setDirty(true);
    setCinnamon((current) => ({
      ...current,
      machineCounters: current.machineCounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: value } : row,
      ),
    }));
  };

  const toggleCinnamonCounterError = (index: number) => {
    setDirty(true);
    setCinnamon((current) => ({
      ...current,
      machineCounters: current.machineCounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, isError: !row.isError } : row,
      ),
    }));
  };

  const addCinnamonCounter = () => {
    setDirty(true);
    setCinnamon((current) =>
      current.machineCounters.length >= 13
        ? current
        : {
            ...current,
            machineCounters: [
              ...current.machineCounters,
              {
                machineNumber: pickNextMachineNumber(
                  current.machineCounters.map((row) => row.machineNumber),
                ),
                counter: "",
              },
            ],
          },
    );
  };

  const removeCinnamonCounter = (index: number) => {
    setCinnamon((current) => ({
      ...current,
      machineCounters: current.machineCounters.filter(
        (_, rowIndex) => rowIndex !== index,
      ),
    }));
  };

  const updateCinnamonRoll = (index: number, value: string) => {
    setCinnamon((current) => ({
      ...current,
      rollCounts: current.rollCounts.map((count, rowIndex) =>
        rowIndex === index ? value : count,
      ),
    }));
  };

  const updateCinnamonRollWeight = (index: number, value: string) => {
    setCinnamon((current) => ({
      ...current,
      rollWeightsKg: current.rollWeightsKg.map((weight, rowIndex) =>
        rowIndex === index ? value : weight,
      ),
    }));
  };

  const addCinnamonRoll = () => {
    setCinnamon((current) =>
      current.rollCounts.length >= 10
        ? current
        : {
            ...current,
            rollCounts: [...current.rollCounts, ""],
            rollWeightsKg: [...current.rollWeightsKg, ""],
          },
    );
  };

  const removeCinnamonRoll = (index: number) => {
    setCinnamon((current) => ({
      ...current,
      rollCounts: current.rollCounts.filter((_, rowIndex) => rowIndex !== index),
      rollWeightsKg: current.rollWeightsKg.filter(
        (_, rowIndex) => rowIndex !== index,
      ),
    }));
  };

  const updateCinnamonProduct = (index: number, value: string) => {
    setCinnamon((current) => ({
      ...current,
      products: current.products.map((product, productIndex) =>
        productIndex === index ? { ...product, dus: value } : product,
      ),
    }));
  };

  const updateCinnamonMaterial = (index: number, value: string) => {
    setCinnamon((current) => ({
      ...current,
      rawMaterials: current.rawMaterials.map((material, materialIndex) =>
        materialIndex === index
          ? { ...material, kilograms: value }
          : material,
      ),
    }));
  };

  const save = async (status: "draft" | "submitted", nextHref?: string) => {
    const precheckErrors: string[] = [];
    if (!reportDate) {
      precheckErrors.push("Tanggal laporan wajib diisi.");
    }
    if (
      type.id.startsWith("tapioka-") &&
      tapioca.selectedProductTypes.length === 0
    ) {
      precheckErrors.push(
        "Pilih minimal satu varian produksi Tapioka sebelum menyimpan laporan.",
      );
    }
    if (
      type.id === "maizena-rk" &&
      maizena.selectedProductTypes.length === 0
    ) {
      precheckErrors.push(
        "Pilih minimal satu varian produksi Maizena (1 kg atau 200 gr) sebelum menyimpan laporan.",
      );
    }
    if (precheckErrors.length > 0) {
      reportValidationError(
        "Belum dapat menyimpan — periksa bagian berikut terlebih dahulu:",
        precheckErrors,
      );
      return;
    }

    let maizenaProduction: OperationsReport["maizenaProduction"];
    if (type.id === "maizena-rk") {
      const activeMaizenaRollEntries = maizena.rollEntries
        .filter(
          (row) => row.rollCount.trim() !== "" || row.kilograms.trim() !== "",
        )
        .map((row) => {
          const parsedCount = parseAmount(row.rollCount, true);
          const parsedKg = parseAmount(row.kilograms, false);
          const matchedVariant = maizenaRollVariants.find(
            (candidate) => candidate === row.variant,
          );
          return {
            variant: (matchedVariant ?? null) as MaizenaRollVariant | null,
            rollCount:
              parsedCount !== null
                ? parsedCount
                : parsedKg !== null && parsedKg !== undefined
                  ? 1
                  : null,
            kilograms: parsedKg,
          };
        });
      const hasInvalidMaizenaRollEntry = activeMaizenaRollEntries.some(
        (row) => row.rollCount === undefined || row.kilograms === undefined,
      );
      const maizenaRollCountValues = activeMaizenaRollEntries
        .map((row) => row.rollCount)
        .filter((val): val is number => typeof val === "number");
      const maizenaRollKgValues = activeMaizenaRollEntries
        .map((row) => row.kilograms)
        .filter((val): val is number => typeof val === "number");
      const maizenaRoll = hasInvalidMaizenaRollEntry
        ? undefined
        : maizenaRollCountValues.length > 0
          ? maizenaRollCountValues.reduce((sum, val) => sum + val, 0)
          : parseAmount(maizena.maizenaRoll, true);
      const maizenaRollKilograms = hasInvalidMaizenaRollEntry
        ? undefined
        : maizenaRollKgValues.length > 0
          ? Math.round(
              maizenaRollKgValues.reduce((sum, val) => sum + val, 0) * 100,
            ) / 100
          : parseAmount(maizena.maizenaRollKilograms, false);
      const machineCounters = maizena.machineCounters
        .filter(
          (row) =>
            row.machineNumber !== "" ||
            row.counter.trim() !== "" ||
            row.isError === true,
        )
        .map((row) => ({
          machineNumber: row.machineNumber ? Number(row.machineNumber) : null,
          counter: parseAmount(row.counter, true),
          isError: Boolean(row.isError),
        }));
      const products = maizena.products.map((product) => {
        const isSelected = maizena.selectedProductTypes.includes(
          product.productType,
        );
        return {
          productType: product.productType,
          kilograms: isSelected ? parseAmount(product.kilograms, false) : null,
          dus: isSelected ? parseAmount(product.dus, true) : null,
        };
      });
      const rawMaterials = maizena.rawMaterials.map((material) => ({
        materialType: material.materialType,
        kilograms: parseAmount(material.kilograms, false),
        sacks: parseAmount(material.sacks, true),
      }));

      const maizenaNumericErrors: string[] = [];
      if (maizenaRoll === undefined || maizenaRollKilograms === undefined) {
        maizenaNumericErrors.push(
          "Roll plastik Maizena: jumlah atau berat (kg) harus berupa angka 0 atau lebih.",
        );
      }
      for (const [idx, row] of machineCounters.entries()) {
        if (
          row.counter === undefined ||
          (row.machineNumber !== null &&
            (!Number.isInteger(row.machineNumber) ||
              row.machineNumber < 1 ||
              row.machineNumber > 13))
        ) {
          const mLabel = row.machineNumber ? `M${row.machineNumber}` : `baris ${idx + 1}`;
          maizenaNumericErrors.push(
            `Counter mesin (${mLabel}): nomor mesin harus M1–M13 dan angka counter berupa bilangan bulat >= 0.`,
          );
        }
      }
      for (const product of products) {
        if (product.kilograms === undefined || product.dus === undefined) {
          maizenaNumericErrors.push(
            `Hasil produksi ${product.productType}: quantity dus harus berupa bilangan bulat >= 0.`,
          );
        }
      }
      for (const material of rawMaterials) {
        if (material.kilograms === undefined || material.sacks === undefined) {
          maizenaNumericErrors.push(
            `Bahan baku ${material.materialType}: quantity zak dan kg harus berupa angka >= 0.`,
          );
        }
      }
      if (maizenaNumericErrors.length > 0) {
        reportValidationError(
          "Terdapat isian angka yang tidak valid — periksa bagian berikut:",
          maizenaNumericErrors,
        );
        return;
      }

      const selectedMachines = machineCounters
        .map((row) => row.machineNumber)
        .filter((machineNumber): machineNumber is number => machineNumber !== null);
      if (new Set(selectedMachines).size !== selectedMachines.length) {
        reportValidationError(
          "Data counter mesin tidak valid:",
          ["Mesin yang sama tidak boleh dipilih lebih dari satu kali."],
        );
        return;
      }

      const productionStaffNames = maizena.productionStaffNames
        .map((name) => name.trim())
        .filter(Boolean);

      maizenaProduction = {
        selectedProductTypes: [...maizena.selectedProductTypes],
        operatorName: maizena.operatorName.trim(),
        technicianName: maizena.technicianName.trim(),
        machineCounters: machineCounters.map((row) => ({
          machineNumber: row.machineNumber,
          counter: row.counter ?? null,
          ...(row.isError ? { isError: true } : {}),
        })),
        productionStaffNames,
        maizenaRoll: maizenaRoll ?? null,
        ...(maizenaRollKilograms !== null && maizenaRollKilograms !== undefined
          ? { maizenaRollKilograms }
          : {}),
        ...(activeMaizenaRollEntries.length > 0
          ? {
              rollEntries: activeMaizenaRollEntries.map((row) => ({
                ...(row.variant ? { variant: row.variant } : {}),
                rollCount: row.rollCount ?? null,
                kilograms: row.kilograms ?? null,
              })),
            }
          : {}),
        products: products.map((product) => ({
          productType: product.productType,
          kilograms: product.kilograms ?? null,
          dus: product.dus ?? null,
        })),
        rawMaterials: rawMaterials.map((material) => ({
          materialType: material.materialType,
          kilograms: material.kilograms ?? null,
          sacks: material.sacks ?? null,
        })),
      };

      if (status === "submitted") {
        const missing: string[] = [];
        if (!maizenaProduction.operatorName) {
          missing.push("Nama operator mesin");
        }
        if (!maizenaProduction.machineCounters.length) {
          missing.push("Counter mesin terpakai (minimal 1 mesin)");
        } else {
          for (const [idx, row] of maizenaProduction.machineCounters.entries()) {
            if (row.machineNumber === null) {
              missing.push(`Counter mesin baris ${idx + 1}: pilih nomor mesin`);
            } else if (row.counter === null && !row.isError) {
              missing.push(
                `Counter mesin M${row.machineNumber}: isi nilai counter atau tandai Error`,
              );
            }
          }
        }
        if (maizenaProduction.maizenaRoll === null || maizenaProduction.maizenaRoll <= 0) {
          missing.push("Roll plastik Maizena (isi minimal 1 berat roll dalam kg)");
        }
        if (
          !maizenaProduction.products.some(
            (product) =>
              (product.kilograms ?? 0) > 0 || (product.dus ?? 0) > 0,
          )
        ) {
          missing.push("Hasil produksi (isi minimal 1 produk dalam dus)");
        }
        if (
          !maizenaProduction.rawMaterials.some(
            (material) =>
              (material.kilograms ?? 0) > 0 || (material.sacks ?? 0) > 0,
          )
        ) {
          missing.push(
            "Bahan baku terpakai (isi minimal 1 bahan dalam zak)",
          );
        }
        if (missing.length > 0) {
          reportValidationError(
            "Belum dapat dikirim — lengkapi bagian berikut terlebih dahulu:",
            missing,
          );
          return;
        }
      }
    }

    let saguProduction: OperationsReport["saguProduction"];
    if (type.id === "sagu") {
      const activeSaguRollEntries = sagu.rollEntries
        .filter(
          (row) => row.rollCount.trim() !== "" || row.kilograms.trim() !== "",
        )
        .map((row) => {
          const parsedCount = parseAmount(row.rollCount, true);
          const parsedKg = parseAmount(row.kilograms, false);
          const matchedVariant = saguRollVariants.find(
            (candidate) => candidate === row.variant,
          );
          return {
            variant: (matchedVariant ?? null) as SaguRollVariant | null,
            rollCount:
              parsedCount !== null
                ? parsedCount
                : parsedKg !== null && parsedKg !== undefined
                  ? 1
                  : null,
            kilograms: parsedKg,
          };
        });
      const hasInvalidSaguRollEntry = activeSaguRollEntries.some(
        (row) => row.rollCount === undefined || row.kilograms === undefined,
      );
      const saguRollCountValues = activeSaguRollEntries
        .map((row) => row.rollCount)
        .filter((val): val is number => typeof val === "number");
      const saguRollKgValues = activeSaguRollEntries
        .map((row) => row.kilograms)
        .filter((val): val is number => typeof val === "number");
      const totalRollCount = saguRollCountValues.reduce(
        (total, count) => total + count,
        0,
      );
      const totalRollWeightKg =
        saguRollKgValues.length > 0
          ? Math.round(
              saguRollKgValues.reduce((total, w) => total + w, 0) * 100,
            ) / 100
          : null;
      const machineCounters = sagu.machineCounters
        .filter(
          (row) =>
            row.machineNumber !== "" ||
            row.counter.trim() !== "" ||
            row.isError === true,
        )
        .map((row) => ({
          machineNumber: row.machineNumber ? Number(row.machineNumber) : null,
          counter: parseAmount(row.counter, true),
          isError: Boolean(row.isError),
        }));
      const products = sagu.products.map((product) => ({
        productType: product.productType,
        dus: parseAmount(product.dus, true),
      }));
      const rawMaterials = sagu.rawMaterials.map((material) => ({
        materialType: material.materialType,
        kilograms: parseAmount(material.kilograms, false),
        sacks: parseAmount(material.sacks, true),
      }));

      const saguNumericErrors: string[] = [];
      if (hasInvalidSaguRollEntry || !Number.isSafeInteger(totalRollCount)) {
        saguNumericErrors.push(
          "Roll plastik Sagu: berat (kg) harus berupa angka 0 atau lebih.",
        );
      }
      for (const [idx, row] of machineCounters.entries()) {
        if (
          row.counter === undefined ||
          (row.machineNumber !== null &&
            (!Number.isInteger(row.machineNumber) ||
              row.machineNumber < 1 ||
              row.machineNumber > 13))
        ) {
          const mLabel = row.machineNumber ? `M${row.machineNumber}` : `baris ${idx + 1}`;
          saguNumericErrors.push(
            `Counter mesin (${mLabel}): nomor mesin harus M1–M13 dan angka counter berupa bilangan bulat >= 0.`,
          );
        }
      }
      for (const product of products) {
        if (product.dus === undefined) {
          saguNumericErrors.push(
            `Hasil produksi ${product.productType}: quantity dus harus berupa bilangan bulat >= 0.`,
          );
        }
      }
      for (const material of rawMaterials) {
        if (material.kilograms === undefined || material.sacks === undefined) {
          saguNumericErrors.push(
            `Bahan baku ${material.materialType}: quantity zak dan kg harus berupa angka >= 0.`,
          );
        }
      }
      if (saguNumericErrors.length > 0) {
        reportValidationError(
          "Terdapat isian angka yang tidak valid — periksa bagian berikut:",
          saguNumericErrors,
        );
        return;
      }

      const selectedMachines = machineCounters
        .map((row) => row.machineNumber)
        .filter((machineNumber): machineNumber is number => machineNumber !== null);
      if (new Set(selectedMachines).size !== selectedMachines.length) {
        reportValidationError(
          "Data counter mesin tidak valid:",
          ["Mesin yang sama tidak boleh dipilih lebih dari satu kali."],
        );
        return;
      }

      saguProduction = {
        operatorNames: sagu.operatorNames.map((name) => name.trim()).filter(Boolean),
        technicianNames: sagu.technicianNames.map((name) => name.trim()).filter(Boolean),
        machineCounters: machineCounters.map((row) => ({
          machineNumber: row.machineNumber,
          counter: row.counter ?? null,
          ...(row.isError ? { isError: true } : {}),
        })),
        productionStaffNames: sagu.productionStaffNames
          .map((name) => name.trim())
          .filter(Boolean),
        rollCounts: totalRollCount > 0 ? [totalRollCount] : [],
        ...(totalRollWeightKg !== null
          ? { rollWeightsKg: [totalRollWeightKg] }
          : {}),
        ...(activeSaguRollEntries.length > 0
          ? {
              rollEntries: activeSaguRollEntries.map((row) => ({
                ...(row.variant ? { variant: row.variant } : {}),
                rollCount: row.rollCount ?? null,
                kilograms: row.kilograms ?? null,
              })),
            }
          : {}),
        responsibleName: sagu.responsibleName.trim(),
        products: products.map((product) => ({
          productType: product.productType,
          dus: product.dus ?? null,
        })),
        rawMaterials: rawMaterials.map((material) => ({
          materialType: material.materialType,
          kilograms: material.kilograms ?? null,
          sacks: material.sacks ?? null,
        })),
      };

      if (status === "submitted") {
        const missing: string[] = [];
        if (!saguProduction.operatorNames.length) {
          missing.push("Operator mesin (minimal 1 nama)");
        }
        if (!saguProduction.responsibleName) {
          missing.push("Penanggung jawab");
        }
        if (!saguProduction.rollCounts.length) {
          missing.push("Roll plastik sagu (isi minimal 1 berat roll dalam kg)");
        }
        if (!saguProduction.machineCounters.length) {
          missing.push("Counter mesin terpakai (minimal 1 mesin)");
        } else {
          for (const [idx, row] of saguProduction.machineCounters.entries()) {
            if (row.machineNumber === null) {
              missing.push(`Counter mesin baris ${idx + 1}: pilih nomor mesin`);
            } else if (row.counter === null && !row.isError) {
              missing.push(
                `Counter mesin M${row.machineNumber}: isi nilai counter atau tandai Error`,
              );
            }
          }
        }
        if (!saguProduction.products.some((product) => (product.dus ?? 0) > 0)) {
          missing.push("Hasil produksi (isi minimal 1 varian dalam dus)");
        }
        if (
          !saguProduction.rawMaterials.some(
            (material) =>
              (material.kilograms ?? 0) > 0 || (material.sacks ?? 0) > 0,
          )
        ) {
          missing.push(
            "Bahan baku terpakai (isi minimal 1 bahan dalam zak)",
          );
        }
        if (missing.length > 0) {
          reportValidationError(
            "Belum dapat dikirim — lengkapi bagian berikut terlebih dahulu:",
            missing,
          );
          return;
        }
      }
    }

    let cinnamonProduction: OperationsReport["cinnamonProduction"];
    if (type.id === "kayu-manis") {
      const activeRollEntries = cinnamon.rollCounts
        .map((count, index) => ({
          countRaw: count.trim(),
          weightRaw: (cinnamon.rollWeightsKg[index] ?? "").trim(),
        }))
        .filter((entry) => entry.countRaw !== "" || entry.weightRaw !== "");
      const rollCounts = activeRollEntries.map((entry) =>
        parseAmount(entry.countRaw, true),
      );
      const rollWeightsKg = activeRollEntries.map((entry) =>
        parseAmount(entry.weightRaw, false),
      );
      const validRollCounts = rollCounts.filter(
        (count): count is number => typeof count === "number",
      );
      const totalRollCount = validRollCounts.reduce(
        (total, count) => total + count,
        0,
      );
      const machineCounters = cinnamon.machineCounters
        .filter(
          (row) =>
            row.machineNumber !== "" ||
            row.counter.trim() !== "" ||
            row.isError === true,
        )
        .map((row) => ({
          machineNumber: row.machineNumber ? Number(row.machineNumber) : null,
          counter: parseAmount(row.counter, true),
          isError: Boolean(row.isError),
        }));
      const products = cinnamon.products.map((product) => ({
        productType: product.productType,
        dus: parseAmount(product.dus, true),
      }));
      const rawMaterials = cinnamon.rawMaterials.map((material) => ({
        materialType: material.materialType,
        kilograms: parseAmount(material.kilograms, false),
      }));

      const cinnamonNumericErrors: string[] = [];
      if (
        rollCounts.some((count) => count === undefined || count === null) ||
        rollWeightsKg.some((weight) => weight === undefined) ||
        !Number.isSafeInteger(totalRollCount)
      ) {
        cinnamonNumericErrors.push(
          "Pencatatan roll: jumlah roll harus bilangan bulat >= 0 dan berat (kg) berupa angka >= 0.",
        );
      }
      for (const [idx, row] of machineCounters.entries()) {
        if (
          row.counter === undefined ||
          (row.machineNumber !== null &&
            (!Number.isInteger(row.machineNumber) ||
              row.machineNumber < 1 ||
              row.machineNumber > 13))
        ) {
          const mLabel = row.machineNumber ? `M${row.machineNumber}` : `baris ${idx + 1}`;
          cinnamonNumericErrors.push(
            `Counter mesin (${mLabel}): nomor mesin harus M1–M13 dan angka counter berupa bilangan bulat >= 0.`,
          );
        }
      }
      for (const product of products) {
        if (product.dus === undefined) {
          cinnamonNumericErrors.push(
            `Hasil produksi ${product.productType}: quantity dus harus berupa bilangan bulat >= 0.`,
          );
        }
      }
      for (const material of rawMaterials) {
        if (material.kilograms === undefined) {
          cinnamonNumericErrors.push(
            `Bahan baku ${material.materialType}: berat (kg) harus berupa angka >= 0.`,
          );
        }
      }
      if (cinnamonNumericErrors.length > 0) {
        reportValidationError(
          "Terdapat isian angka yang tidak valid — periksa bagian berikut:",
          cinnamonNumericErrors,
        );
        return;
      }

      const selectedMachines = machineCounters
        .map((row) => row.machineNumber)
        .filter((machineNumber): machineNumber is number => machineNumber !== null);
      if (new Set(selectedMachines).size !== selectedMachines.length) {
        reportValidationError(
          "Data counter mesin tidak valid:",
          ["Mesin yang sama tidak boleh dipilih lebih dari satu kali."],
        );
        return;
      }

      const normalizedRollWeights = rollWeightsKg.map(
        (weight) => weight ?? null,
      );
      const hasAnyRollWeight = normalizedRollWeights.some(
        (weight) => weight !== null,
      );
      cinnamonProduction = {
        operatorNames: cinnamon.operatorNames
          .map((name) => name.trim())
          .filter(Boolean),
        technicianNames: cinnamon.technicianNames
          .map((name) => name.trim())
          .filter(Boolean),
        machineCounters: machineCounters.map((row) => ({
          machineNumber: row.machineNumber,
          counter: row.counter ?? null,
          ...(row.isError ? { isError: true } : {}),
        })),
        productionStaffNames: cinnamon.productionStaffNames
          .map((name) => name.trim())
          .filter(Boolean),
        rollCounts: validRollCounts,
        ...(hasAnyRollWeight ? { rollWeightsKg: normalizedRollWeights } : {}),
        responsibleName: cinnamon.responsibleName.trim(),
        products: products.map((product) => ({
          productType: product.productType,
          dus: product.dus ?? null,
        })),
        rawMaterials: rawMaterials.map((material) => ({
          materialType: material.materialType,
          kilograms: material.kilograms ?? null,
        })),
      };

      if (status === "submitted") {
        const missing: string[] = [];
        if (!cinnamonProduction.operatorNames.length) {
          missing.push("Operator mesin (minimal 1 nama)");
        }
        if (!cinnamonProduction.rollCounts.length) {
          missing.push("Pencatatan roll (minimal 1 baris jumlah roll)");
        }
        if (!cinnamonProduction.machineCounters.length) {
          missing.push("Counter mesin terpakai (minimal 1 mesin)");
        } else {
          for (const [idx, row] of cinnamonProduction.machineCounters.entries()) {
            if (row.machineNumber === null) {
              missing.push(`Counter mesin baris ${idx + 1}: pilih nomor mesin`);
            } else if (row.counter === null && !row.isError) {
              missing.push(
                `Counter mesin M${row.machineNumber}: isi nilai counter atau tandai Error`,
              );
            }
          }
        }
        if (
          !cinnamonProduction.products.some((product) => (product.dus ?? 0) > 0)
        ) {
          missing.push("Hasil produksi (isi minimal 1 merk dalam dus)");
        }
        if (
          !cinnamonProduction.rawMaterials.some(
            (material) => (material.kilograms ?? 0) > 0,
          )
        ) {
          missing.push("Bahan baku terpakai (isi minimal 1 bahan dalam kg)");
        }
        if (missing.length > 0) {
          reportValidationError(
            "Belum dapat dikirim — lengkapi bagian berikut terlebih dahulu:",
            missing,
          );
          return;
        }
      }
    }

    let tapiocaProduction: TapiocaProduction | undefined;
    if (type.id.startsWith("tapioka-")) {
      const machineCounters = tapioca.machineCounters
        .filter(
          (row) =>
            tapioca.selectedProductTypes.includes(row.productType) &&
            (row.machineNumber !== "" ||
              row.counter.trim() !== "" ||
              row.isError === true),
        )
        .map((row) => ({
          productType: row.productType,
          machineNumber: row.machineNumber ? Number(row.machineNumber) : null,
          counter: parseAmount(row.counter, true),
          isError: Boolean(row.isError),
        }));
      const staffAssignments = tapioca.staffAssignments
        .filter(
          (row) =>
            row.name.trim() ||
            row.machineNumber ||
            row.sewingMachineNumber ||
            row.color.trim(),
        )
        .map((row) => ({
          name: row.name.trim(),
          task: row.task,
          machineNumber:
            row.task === "tumpah" ? parseAmount(row.machineNumber, true) : null,
          sewingMachineNumber:
            row.task === "packing"
              ? parseAmount(row.sewingMachineNumber, true)
              : null,
          color: row.task === "packing" ? row.color.trim() || null : null,
        }));
      const wasteRecords = tapioca.wasteRecords
        .filter(
          (row) =>
            row.machineNumber ||
            row.usedLeavesKg ||
            row.peSheets,
        )
        .map((row) => ({
          machineNumber: row.machineNumber ? Number(row.machineNumber) : null,
          usedLeavesKg: parseAmount(row.usedLeavesKg, false),
          peSheets: parseAmount(row.peSheets, true),
        }));
      const wasteTotals = {
        rejectSheets: parseAmount(tapioca.wasteTotals.rejectSheets, true),
        wastePeKg: parseAmount(tapioca.wasteTotals.wastePeKg, false),
        wasteCoverRollKg: parseAmount(
          tapioca.wasteTotals.wasteCoverRollKg,
          false,
        ),
        wasteCardboardRollKg: parseAmount(
          tapioca.wasteTotals.wasteCardboardRollKg,
          false,
        ),
      };
      const products = tapioca.selectedProductTypes.map((productType) => {
        const existing = tapioca.products.find(
          (row) => row.productType === productType,
        );
        return {
          productType,
          sacks: parseAmount(existing?.sacks ?? "", true),
        };
      });
      const parsedMaterialsByVariant = tapiocaProductTypes
        .map((productType) => {
          const rows = tapioca.rawMaterialsByVariant[productType] ?? [];
          const hasAnyInput = rows.some(
            (row) => row.kilograms.trim() !== "" || row.sacks.trim() !== "",
          );
          if (!hasAnyInput) return null;
          return {
            productType,
            materials: rows.map((row) => ({
              materialType: row.materialType,
              kilograms: parseAmount(row.kilograms, false),
              sacks: parseAmount(row.sacks, true),
            })),
          };
        })
        .filter(
          (
            entry,
          ): entry is {
            productType: TapiocaProductType;
            materials: {
              materialType: (typeof tapioca.rawMaterials)[number]["materialType"];
              kilograms: number | null | undefined;
              sacks: number | null | undefined;
            }[];
          } => entry !== null,
        );
      const hasInvalidVariantMaterial = parsedMaterialsByVariant.some((entry) =>
        entry.materials.some(
          (row) => row.kilograms === undefined || row.sacks === undefined,
        ),
      );
      const rawMaterials = tapioca.rawMaterials.map((row) => ({
        materialType: row.materialType,
        kilograms: parseAmount(row.kilograms, false),
        sacks: parseAmount(row.sacks, true),
      }));
      const kanjiReworkProducts = tapioca.selectedProductTypes.map(
        (productType) => {
          const existing = tapioca.kanjiReworkProducts.find(
            (row) => row.productType === productType,
          );
          return {
            productType,
            totalResult: parseAmount(existing?.totalResult ?? "", false),
          };
        },
      );
      const activeConveyorEntries = tapioca.conveyorEntries
        .filter(
          (row) => row.counter.trim() !== "" || row.difference.trim() !== "",
        )
        .map((row) => ({
          counter: parseAmount(row.counter, true),
          difference: parseSignedAmount(row.difference, true),
        }));
      const activePlasticRollEntries = tapioca.plasticRollEntries
        .filter(
          (row) =>
            row.rollCount.trim() !== "" || row.kilograms.trim() !== "",
        )
        .map((row) => {
          const parsedCount = parseAmount(row.rollCount, true);
          const parsedKg = parseAmount(row.kilograms, false);
          return {
            rollType: row.rollType || null,
            variant: row.variant || null,
            rollCount:
              parsedCount !== null
                ? parsedCount
                : parsedKg !== null && parsedKg !== undefined
                  ? 1
                  : null,
            kilograms: parsedKg,
          };
        });

      const hasInvalidConveyorEntry = activeConveyorEntries.some(
        (row) => row.counter === undefined || row.difference === undefined,
      );
      const hasInvalidPlasticRollEntry = activePlasticRollEntries.some(
        (row) => row.rollCount === undefined || row.kilograms === undefined,
      );

      const conveyorCounterValues = activeConveyorEntries
        .map((row) => row.counter)
        .filter((val): val is number => typeof val === "number");
      const counterDiffValues = activeConveyorEntries
        .map((row) => row.difference)
        .filter((val): val is number => typeof val === "number");
      const plasticRollCountValues = activePlasticRollEntries
        .map((row) => row.rollCount)
        .filter((val): val is number => typeof val === "number");
      const plasticRollKgValues = activePlasticRollEntries
        .map((row) => row.kilograms)
        .filter((val): val is number => typeof val === "number");

      const conveyorCounter = hasInvalidConveyorEntry
        ? undefined
        : conveyorCounterValues.length > 0
          ? conveyorCounterValues.reduce((sum, val) => sum + val, 0)
          : parseAmount(tapioca.conveyorCounter, true);
      const counterDifference = hasInvalidConveyorEntry
        ? undefined
        : counterDiffValues.length > 0
          ? counterDiffValues.reduce((sum, val) => sum + val, 0)
          : parseSignedAmount(tapioca.counterDifference, true);
      const plasticRollCount = hasInvalidPlasticRollEntry
        ? undefined
        : plasticRollCountValues.length > 0
          ? plasticRollCountValues.reduce((sum, val) => sum + val, 0)
          : parseAmount(tapioca.plasticRollCount, true);
      const plasticRollKilograms = hasInvalidPlasticRollEntry
        ? undefined
        : plasticRollKgValues.length > 0
          ? Math.round(
              plasticRollKgValues.reduce((sum, val) => sum + val, 0) * 100,
            ) / 100
          : parseAmount(tapioca.plasticRollKilograms, false);

      const tapiocaNumericErrors: string[] = [];
      for (const [idx, row] of machineCounters.entries()) {
        if (
          row.counter === undefined ||
          (row.machineNumber !== null &&
            (!Number.isSafeInteger(row.machineNumber) ||
              row.machineNumber < 1 ||
              row.machineNumber > 13))
        ) {
          const mLabel = row.machineNumber ? `M${row.machineNumber}` : `baris ${idx + 1}`;
          tapiocaNumericErrors.push(
            `Counter mesin ${row.productType} (${mLabel}): nomor mesin harus M1–M13 dan angka counter berupa bilangan bulat >= 0.`,
          );
        }
      }
      for (const [idx, row] of staffAssignments.entries()) {
        if (
          row.machineNumber === undefined ||
          row.sewingMachineNumber === undefined ||
          (row.machineNumber !== null &&
            (row.machineNumber < 1 || row.machineNumber > 13)) ||
          (row.sewingMachineNumber !== null &&
            (row.sewingMachineNumber < 1 || row.sewingMachineNumber > 13))
        ) {
          tapiocaNumericErrors.push(
            `Pembagian tugas staf (${row.name || `baris ${idx + 1}`}): nomor mesin harus 1–13.`,
          );
        }
      }
      for (const [idx, row] of wasteRecords.entries()) {
        if (
          row.usedLeavesKg === undefined ||
          row.peSheets === undefined ||
          (row.machineNumber !== null &&
            (!Number.isInteger(row.machineNumber) ||
              row.machineNumber < 1 ||
              row.machineNumber > 13))
        ) {
          tapiocaNumericErrors.push(
            `Catatan waste baris ${idx + 1}: nomor mesin, daun bekas (kg), dan lembar PE harus berupa angka valid >= 0.`,
          );
        }
      }
      if (Object.values(wasteTotals).some((amount) => amount === undefined)) {
        tapiocaNumericErrors.push(
          "Ringkasan waste (reject, waste PE, bungkus roll, kones): semua nilai harus berupa angka >= 0.",
        );
      }
      for (const row of products) {
        if (row.sacks === undefined) {
          tapiocaNumericErrors.push(
            `Hasil produksi ${row.productType}: jumlah zak harus berupa bilangan bulat >= 0.`,
          );
        }
      }
      for (const row of kanjiReworkProducts) {
        if (row.totalResult === undefined) {
          tapiocaNumericErrors.push(
            `Kanji perbaikan ${row.productType}: total hasil harus berupa angka >= 0.`,
          );
        }
      }
      if (
        rawMaterials.some(
          (row) => row.kilograms === undefined || row.sacks === undefined,
        ) ||
        hasInvalidVariantMaterial
      ) {
        tapiocaNumericErrors.push(
          "Bahan baku terpakai Tapioka: jumlah zak dan kg harus berupa angka >= 0.",
        );
      }
      if (conveyorCounter === undefined || counterDifference === undefined) {
        tapiocaNumericErrors.push(
          "Counter conveyor: nilai counter dan selisih harus berupa bilangan bulat valid.",
        );
      }
      if (plasticRollCount === undefined || plasticRollKilograms === undefined) {
        tapiocaNumericErrors.push(
          "Plastik roll: berat (kg) harus berupa angka >= 0.",
        );
      }
      if (tapiocaNumericErrors.length > 0) {
        reportValidationError(
          "Terdapat isian angka yang tidak valid — periksa bagian berikut:",
          tapiocaNumericErrors,
        );
        return;
      }

      const selectedCounters = machineCounters
        .filter(
          (row): row is typeof row & { machineNumber: number } =>
            row.machineNumber !== null,
        )
        .map((row) => `${row.productType}:${row.machineNumber}`);
      if (new Set(selectedCounters).size !== selectedCounters.length) {
        reportValidationError(
          "Data counter mesin tidak valid:",
          ["Mesin yang sama tidak boleh dicatat dua kali untuk varian yang sama."],
        );
        return;
      }
      const selectedWasteMachines = wasteRecords
        .map((row) => row.machineNumber)
        .filter((machineNumber): machineNumber is number => machineNumber !== null);
      if (
        new Set(selectedWasteMachines).size !== selectedWasteMachines.length
      ) {
        reportValidationError(
          "Data catatan waste tidak valid:",
          ["Mesin waste yang sama hanya boleh dicatat satu kali."],
        );
        return;
      }

      tapiocaProduction = {
        selectedProductTypes: [...tapioca.selectedProductTypes],
        operatorNames: tapioca.operatorNames.map((name) => name.trim()).filter(Boolean),
        technicianNames: tapioca.technicianNames.map((name) => name.trim()).filter(Boolean),
        machineCounters: machineCounters.map((row) => ({
          productType: row.productType,
          machineNumber: row.machineNumber,
          counter: row.counter ?? null,
          ...(row.isError ? { isError: true } : {}),
        })),
        staffAssignments: staffAssignments.map((row) => ({
          name: row.name,
          task: row.task,
          machineNumber: row.machineNumber ?? null,
          sewingMachineNumber: row.sewingMachineNumber ?? null,
          color: row.color,
        })),
        conveyorCounter: conveyorCounter ?? null,
        counterDifference: counterDifference ?? null,
        ...(activeConveyorEntries.length > 1
          ? {
              conveyorCounterEntries: activeConveyorEntries.map((row) => ({
                counter: row.counter ?? null,
                difference: row.difference ?? null,
              })),
            }
          : {}),
        ...(plasticRollCount !== null && plasticRollCount !== undefined
          ? { plasticRollCount }
          : {}),
        plasticRollKilograms: plasticRollKilograms ?? null,
        ...(activePlasticRollEntries.length > 0
          ? {
              plasticRollEntries: activePlasticRollEntries.map((row) => ({
                ...(row.rollType ? { rollType: row.rollType } : {}),
                ...(row.variant ? { variant: row.variant } : {}),
                rollCount: row.rollCount ?? null,
                kilograms: row.kilograms ?? null,
              })),
            }
          : {}),
        wasteTotals: {
          rejectSheets: wasteTotals.rejectSheets ?? null,
          wastePeKg: wasteTotals.wastePeKg ?? null,
          wasteCoverRollKg: wasteTotals.wasteCoverRollKg ?? null,
          wasteCardboardRollKg: wasteTotals.wasteCardboardRollKg ?? null,
        },
        wasteRecords: wasteRecords.map((row) => ({
          machineNumber: row.machineNumber,
          usedLeavesKg: row.usedLeavesKg ?? null,
          peSheets: row.peSheets ?? null,
        })),
        products: products.map((row) => ({
          productType: row.productType,
          sacks: row.sacks ?? null,
        })),
        ...(kanjiReworkProducts.some(
          (row) => row.totalResult !== null && row.totalResult !== undefined,
        )
          ? {
              kanjiReworkProducts: kanjiReworkProducts.map((row) => ({
                productType: row.productType,
                totalResult: row.totalResult ?? null,
              })),
            }
          : {}),
        rawMaterials: rawMaterials.map((row) => ({
          materialType: row.materialType,
          kilograms: row.kilograms ?? null,
          sacks: row.sacks ?? null,
        })),
        ...(parsedMaterialsByVariant.length > 0
          ? {
              rawMaterialsByVariant: parsedMaterialsByVariant.map((entry) => ({
                productType: entry.productType,
                materials: entry.materials.map((row) => ({
                  materialType: row.materialType,
                  kilograms: row.kilograms ?? null,
                  sacks: row.sacks ?? null,
                })),
              })),
            }
          : {}),
      };

      if (status === "submitted") {
        const missing: string[] = [];
        if (!tapiocaProduction.operatorNames.length) {
          missing.push("Operator mesin (minimal 1 nama)");
        }
        if (!tapiocaProduction.machineCounters.length) {
          missing.push("Counter mesin per varian (minimal 1 baris)");
        } else {
          for (const [idx, row] of tapiocaProduction.machineCounters.entries()) {
            const variantLabel = row.productType.replace("Tepung Tapioka ", "");
            if (row.machineNumber === null) {
              missing.push(
                `Counter mesin ${variantLabel} baris ${idx + 1}: pilih nomor mesin`,
              );
            } else if (row.counter === null && !row.isError) {
              missing.push(
                `Counter mesin ${variantLabel} (M${row.machineNumber}): isi angka counter atau tandai Error`,
              );
            }
          }
        }
        if (!tapiocaProduction.staffAssignments.length) {
          missing.push("Pembagian tugas staf (minimal 1 petugas)");
        } else {
          for (const [idx, row] of tapiocaProduction.staffAssignments.entries()) {
            const label = row.name || `baris ${idx + 1}`;
            if (!row.name) {
              missing.push(`Nama petugas pada baris ${idx + 1}`);
            } else if (
              row.task === "packing" &&
              (row.sewingMachineNumber === null || !row.color)
            ) {
              const parts = [
                row.sewingMachineNumber === null ? "mesin jahit (MJ)" : null,
                !row.color ? "warna benang" : null,
              ].filter(Boolean);
              missing.push(
                `Tugas Packing (${label}): lengkapi ${parts.join(" & ")}`,
              );
            } else if (row.task === "tumpah" && row.machineNumber === null) {
              missing.push(`Tugas Tumpah (${label}): pilih mesin tumpah`);
            }
          }
        }
        if (tapiocaProduction.plasticRollKilograms === null) {
          missing.push("Berat plastik roll (kg)");
        }
        for (const [idx, row] of tapiocaProduction.wasteRecords.entries()) {
          if (
            row.machineNumber === null &&
            [row.usedLeavesKg, row.peSheets].some((amount) => amount !== null)
          ) {
            missing.push(
              `Catatan waste baris ${idx + 1}: pilih nomor mesin untuk data waste yang sudah diisi`,
            );
          }
        }
        if (!tapiocaProduction.products.some((row) => (row.sacks ?? 0) > 0)) {
          missing.push("Hasil produksi (isi minimal 1 varian dalam zak)");
        }
        if (
          !tapiocaProduction.rawMaterials.some(
            (row) =>
              (row.kilograms ?? 0) > 0 || (row.sacks ?? 0) > 0,
          )
        ) {
          missing.push(
            "Bahan baku terpakai (isi minimal 1 bahan dalam zak)",
          );
        }
        if (missing.length > 0) {
          reportValidationError(
            "Belum dapat dikirim — lengkapi bagian berikut terlebih dahulu:",
            missing,
          );
          return;
        }
      }
    }

    setSaving(true);
    setError("");
    setMissingFields([]);
    try {
      const reportData = {
        reportName: type.id.startsWith("tapioka-")
          ? `Laporan Produksi Harian Tepung Tapioka ${tapioca.selectedProductTypes
              .map((productType) =>
                productType.replace("Tepung Tapioka ", ""),
              )
              .join(", ")}`
          : type.id === "maizena-rk" && maizena.selectedProductTypes.length > 0
            ? `Laporan Produksi Harian Maizena RK ${maizena.selectedProductTypes
                .map((productType) =>
                  productType.replace("Maizena Rumah Kelinci ", ""),
                )
                .join(", ")}`
            : `Laporan Harian ${type.product}`,
        department: "Produksi",
        divisionId: "production",
        productionTypeId: type.id,
        reportTypeSlug: type.id,
        reportDate,
        submittedBy,
        status,
        notes: notes.trim() || undefined,
        ...(maizenaProduction ? { maizenaProduction } : {}),
        ...(saguProduction ? { saguProduction } : {}),
        ...(cinnamonProduction ? { cinnamonProduction } : {}),
        ...(tapiocaProduction ? { tapiocaProduction } : {}),
      } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;
      if (initialReport) await updateReport(initialReport.id, reportData);
      else await saveReport(reportData);
      clearDraft();
      setDirty(false);
      if (nextHref) router.push(nextHref);
      else if (onSaved) onSaved();
      else router.push(`/divisions/production/${type.id}/reports`);
    } catch (saveError) {
      const apiErr = extractApiError(
        saveError,
        "Laporan gagal disimpan. Silakan coba kembali.",
      );
      reportValidationError(apiErr.message, apiErr.details);
    } finally {
      setSaving(false);
    }
  };

  const renderSaguNames = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    label: string,
    role: AttendanceRole,
  ) => (
    <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">{label}</h4>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="xs"
            onClick={() => addSaguName(field)}
          >
            <Plus size={13} /> Tambah Nama
          </Button>
          <Button
            variant="secondary"
            size="xs"
            disabled={!attendanceByRole[role].length}
            onClick={() => addAttendedSaguNames(field, role)}
            className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
          >
            <Users size={13} /> Tambahkan yang Hadir
          </Button>
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {sagu[field].map((name, index) => (
          <div key={index} className="flex items-end gap-2">
            <FieldLabel label={`${label} ${index + 1}`} className="flex-1">
              <AttendanceNameInput
                value={name}
                onChange={(nextName) => updateSaguName(field, index, nextName)}
                attendedEmployees={attendanceByRole[role]}
                placeholder={`Masukkan nama ${label.toLocaleLowerCase()}`}
              />
            </FieldLabel>
            <Button
              variant="danger-outline"
              size="xs"
              onClick={() => removeSaguName(field, index)}
              className="min-h-9"
              aria-label={`Hapus ${label.toLocaleLowerCase()} ${index + 1}`}
            >
              <Trash2 size={13} />
            </Button>
          </div>
        ))}
      </div>
      <p className="mt-2.5 text-xs text-slate-500">
        Absensi tanggal <span className="tabular font-medium">{reportDate}</span>:{" "}
        <strong className="tabular text-slate-700">
          {ready ? attendanceByRole[role].length : "—"}
        </strong>{" "}
        hadir.{" "}
        {attendanceByRole[role].length
          ? "Pilih dari dropdown atau gunakan Input manual."
          : "Nama dapat dimasukkan manual."}
      </p>
    </section>
  );

  const renderCinnamonNames = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    label: string,
    role: AttendanceRole,
  ) => (
    <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">{label}</h4>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="xs"
            onClick={() => addCinnamonName(field)}
          >
            <Plus size={13} /> Tambah Nama
          </Button>
          <Button
            variant="secondary"
            size="xs"
            disabled={!attendanceByRole[role].length}
            onClick={() => addAttendedCinnamonNames(field, role)}
            className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
          >
            <Users size={13} /> Tambahkan yang Hadir
          </Button>
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {cinnamon[field].map((name, index) => (
          <div key={index} className="flex items-end gap-2">
            <FieldLabel label={`${label} ${index + 1}`} className="flex-1">
              <AttendanceNameInput
                value={name}
                onChange={(nextName) =>
                  updateCinnamonName(field, index, nextName)
                }
                attendedEmployees={attendanceByRole[role]}
                placeholder={`Masukkan nama ${label.toLocaleLowerCase()}`}
              />
            </FieldLabel>
            <Button
              variant="danger-outline"
              size="xs"
              onClick={() => removeCinnamonName(field, index)}
              className="min-h-9"
              aria-label={`Hapus ${label.toLocaleLowerCase()} ${index + 1}`}
            >
              <Trash2 size={13} />
            </Button>
          </div>
        ))}
      </div>
      <p className="mt-2.5 text-xs text-slate-500">
        Absensi tanggal <span className="tabular font-medium">{reportDate}</span>:{" "}
        <strong className="tabular text-slate-700">
          {ready ? attendanceByRole[role].length : "—"}
        </strong>{" "}
        hadir.{" "}
        {attendanceByRole[role].length
          ? "Pilih dari dropdown atau gunakan Input manual."
          : "Nama dapat dimasukkan manual."}
      </p>
    </section>
  );

  const parsedCinnamonRollInputs = cinnamon.rollCounts
    .filter((count) => count.trim() !== "")
    .map((count) => parseAmount(count, true));
  const parsedCinnamonRollTotal = parsedCinnamonRollInputs.reduce<number>(
    (total, count) => total + (count ?? 0),
    0,
  );
  const cinnamonRollTotal =
    parsedCinnamonRollInputs.some(
      (count) => count === undefined || count === null,
    ) || !Number.isSafeInteger(parsedCinnamonRollTotal)
      ? "—"
      : parsedCinnamonRollTotal.toLocaleString("id-ID");

  const parsedCinnamonRollWeightInputs = cinnamon.rollWeightsKg
    .filter((weight) => weight.trim() !== "")
    .map((weight) => parseAmount(weight, false));
  const parsedCinnamonRollWeightTotal = parsedCinnamonRollWeightInputs.reduce<number>(
    (total, weight) => total + (weight ?? 0),
    0,
  );
  const cinnamonRollWeightTotal =
    parsedCinnamonRollWeightInputs.length === 0
      ? "—"
      : parsedCinnamonRollWeightInputs.some(
            (weight) => weight === undefined || weight === null,
          )
        ? "—"
        : parsedCinnamonRollWeightTotal.toLocaleString("id-ID", {
            maximumFractionDigits: 2,
          });

  const activeSwitcherKey = normalizeSwitcherKeyFromProductionType(type.id);
  const nextReportTarget = useMemo(
    () =>
      !initialReport && ready
        ? getNextUnfilledSwitcherTarget(
            data.reports,
            reportDate,
            activeSwitcherKey,
          )
        : null,
    [activeSwitcherKey, data.reports, initialReport, ready, reportDate],
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        eyebrow="Laporan Harian Produksi"
        title={
          type.id.startsWith("tapioka-") ? "Produksi Tepung Tapioka" : type.name
        }
        description={
          type.id.startsWith("tapioka-")
            ? "Pilih varian yang diproduksi, lengkapi data tim, counter mesin, waste, dan hasil produksi."
            : `Pencatatan operasional harian khusus untuk ${type.product}.`
        }
        onBack={() => {
          flushDraft();
          if (initialReport) {
            if (onCancel) onCancel();
            else router.push(`/divisions/production/${type.id}/reports`);
          } else {
            router.push(backHref ?? "/divisions/production");
          }
        }}
        backLabel={
          backLabel ??
          (initialReport ? "Kembali ke riwayat" : "Kembali ke Produksi")
        }
      />

      <DraftAutoSaveBanner
        savedAt={draftSavedAt}
        restored={draftRestored}
        onResetDraft={handleResetLocalDraft}
      />

      <FormErrorAlert message={error} details={missingFields} />

      {!initialReport && (
        <ProductionQuickSwitcherBar
          activeKey={activeSwitcherKey}
          reportDate={reportDate}
        />
      )}

      <form
        noValidate
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          void save("submitted");
        }}
        className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-3">
            <ProductionLineIcon productionTypeId={type.id} size="md" />
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">
                {initialReport ? "Edit Informasi Laporan" : "Informasi Laporan"}
              </h3>
              <p className="text-xs text-slate-500">
                {type.id.startsWith("tapioka-") || type.id === "maizena-rk"
                  ? "Pilih varian yang diproduksi. Pilihan ini menentukan judul dan baris hasil laporan."
                  : `Data dicatat hanya untuk ${type.product}.`}
              </p>
            </div>
          </div>
          {totalAttendedTeamCount > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {!initialReport && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800">
                  Terisi otomatis dari Absensi ({attendanceByRole.machine_operator.length} operator · {attendanceByRole.packing.length} packing · {attendanceByRole.tumpah.length} tumpah · {attendanceByRole.pallet_output.length} pallet hasil)
                </span>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={saving}
                onClick={fillAllTeamFromAttendance}
              >
                <Users size={14} />{" "}
                {initialReport
                  ? `Isi Semua Tim dari Absensi (${totalAttendedTeamCount})`
                  : `Sinkron Ulang Absensi (${totalAttendedTeamCount})`}
              </Button>
            </div>
          )}
        </div>

        {type.id.startsWith("tapioka-") && (
          <section className="border-b border-slate-100 bg-slate-50/40 p-5">
            <h4 className="text-sm font-semibold text-slate-900">
              Varian produksi dalam laporan <span className="text-red-600">*</span>
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              Pilih satu atau beberapa varian sebelum mengisi detail produksi.
            </p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {tapiocaProductTypes.map((productType) => {
                const checked = tapioca.selectedProductTypes.includes(productType);
                return (
                  <label
                    key={productType}
                    className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
                      checked
                        ? "border-brand-300 bg-brand-50/70 font-medium text-brand-900"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) =>
                        updateTapiocaProductSelection(
                          productType,
                          event.target.checked,
                        )
                      }
                      className="h-4 w-4 accent-brand-600"
                    />
                    <span>{productType}</span>
                  </label>
                );
              })}
            </div>
            <p
              aria-live="polite"
              className="mt-3 text-xs font-medium text-brand-700"
            >
              {tapioca.selectedProductTypes.length
                ? `Judul laporan: Laporan Produksi Harian Tepung Tapioka ${tapioca.selectedProductTypes
                    .map((productType) =>
                      productType.replace("Tepung Tapioka ", ""),
                    )
                    .join(", ")}`
                : "Pilih minimal satu varian untuk membentuk judul laporan."}
            </p>
          </section>
        )}

        {type.id === "maizena-rk" && (
          <section className="border-b border-slate-100 bg-slate-50/40 p-5">
            <h4 className="text-sm font-semibold text-slate-900">
              Varian produksi dalam laporan <span className="text-red-600">*</span>
            </h4>
            <p className="mt-0.5 text-xs text-slate-500">
              Pilih varian produksi Maizena RK (1 kg dan/atau 200 gr) sebelum mengisi hasil produksi.
            </p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
              {maizenaProductTypes.map((productType) => {
                const checked =
                  maizena.selectedProductTypes.includes(productType);
                return (
                  <label
                    key={productType}
                    className={`flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition-colors ${
                      checked
                        ? "border-brand-300 bg-brand-50/70 font-medium text-brand-900"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) =>
                        updateMaizenaProductSelection(
                          productType,
                          event.target.checked,
                        )
                      }
                      className="h-4 w-4 accent-brand-600"
                    />
                    <span>{productType}</span>
                  </label>
                );
              })}
            </div>
            <p
              aria-live="polite"
              className="mt-3 text-xs font-medium text-brand-700"
            >
              {maizena.selectedProductTypes.length
                ? `Judul laporan: Laporan Produksi Harian Maizena RK ${maizena.selectedProductTypes
                    .map((productType) =>
                      productType.replace("Maizena Rumah Kelinci ", ""),
                    )
                    .join(", ")}`
                : "Pilih minimal satu varian (1 kg atau 200 gr) untuk membentuk judul laporan."}
            </p>
          </section>
        )}

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <FieldLabel label="Tanggal laporan" required>
            <input
              type="date"
              required
              value={reportDate}
              onChange={(event) => setReportDate(event.target.value)}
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
                {initialReport ? "Tercatat" : "Dari akun login"}
              </span>
            </div>
          </div>
          <FieldLabel label="Catatan harian" className="sm:col-span-2">
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              placeholder="Tambahkan catatan operasional untuk laporan ini..."
              className={controlBaseClass}
            />
          </FieldLabel>
        </div>

        {type.id.startsWith("tapioka-") && (
          <TapiocaProductionFields
            value={tapioca}
            onChange={(nextValue) => {
              setDirty(true);
              const teamChanged =
                nextValue.operatorNames.join("|") !==
                  tapioca.operatorNames.join("|") ||
                nextValue.technicianNames.join("|") !==
                  tapioca.technicianNames.join("|") ||
                nextValue.staffAssignments.map((r) => r.name).join("|") !==
                  tapioca.staffAssignments.map((r) => r.name).join("|");
              if (teamChanged) {
                teamManuallyEditedRef.current = true;
              }
              setTapioca(nextValue);
            }}
            attendanceByRole={attendanceByRole}
            operationalTaskAttended={operationalTaskAttended}
            orderedTapiocaTasks={orderedTapiocaTasks}
            reportDate={reportDate}
            ready={ready}
          />
        )}

        {type.id === "sagu" && (
          <>
            <section className="border-t border-slate-100 p-5">
              <h3 className="text-[15px] font-semibold text-slate-900">
                Operator dan Mesin Sagu
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Nama dapat ditambah sesuai jumlah petugas; pilihan dropdown muncul otomatis jika sudah ada absensi.
              </p>
              <div className="mt-4 space-y-4">
                {renderSaguNames(
                  "operatorNames",
                  "Operator mesin",
                  "machine_operator",
                )}
                <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        Staf Produksi (Packing, Tumpah &amp; Pallet Hasil)
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Terisi otomatis dari Absensi Produksi Sagu (Packing, Tumpah &amp; Pallet Hasil); dapat ditambah atau diedit manual.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => addSaguName("productionStaffNames")}
                      >
                        <Plus size={13} /> Tambah Nama
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        disabled={lineWorkersAttended.length === 0}
                        onClick={() =>
                          addAttendedSaguNames(
                            "productionStaffNames",
                            "production_staff",
                          )
                        }
                        className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
                      >
                        <Users size={13} /> Tambahkan yang Hadir
                      </Button>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(sagu.productionStaffNames.length > 0
                      ? sagu.productionStaffNames
                      : [""]
                    ).map((name, index) => (
                      <div key={index} className="flex items-end gap-2">
                        <FieldLabel
                          label={`Staf produksi ${index + 1}`}
                          className="flex-1"
                        >
                          <AttendanceNameInput
                            value={name}
                            onChange={(nextName) =>
                              updateSaguName(
                                "productionStaffNames",
                                index,
                                nextName,
                              )
                            }
                            attendedEmployees={lineWorkersAttended}
                            placeholder="Masukkan nama petugas packing / tumpah / pallet hasil"
                          />
                        </FieldLabel>
                        <Button
                          variant="danger-outline"
                          size="xs"
                          onClick={() =>
                            removeSaguName("productionStaffNames", index)
                          }
                          className="min-h-9"
                          aria-label={`Hapus staf produksi ${index + 1}`}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2.5 text-xs text-slate-500">
                    Absensi tanggal{" "}
                    <span className="tabular font-medium">{reportDate}</span>:{" "}
                    <strong className="tabular text-slate-700">
                      {ready ? attendanceByRole.packing.length : "—"}
                    </strong>{" "}
                    packing ·{" "}
                    <strong className="tabular text-slate-700">
                      {ready ? attendanceByRole.tumpah.length : "—"}
                    </strong>{" "}
                    tumpah ·{" "}
                    <strong className="tabular text-slate-700">
                      {ready ? attendanceByRole.pallet_output.length : "—"}
                    </strong>{" "}
                    pallet hasil hadir.
                  </p>
                </section>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FieldLabel label="Penanggung jawab" required>
                    <AttendanceNameInput
                      value={sagu.responsibleName}
                      onChange={(nextName) =>
                        setSagu((current) => ({
                          ...current,
                          responsibleName: nextName,
                        }))
                      }
                      attendedEmployees={allAttendedInLine}
                      placeholder="Masukkan nama penanggung jawab"
                      compact={false}
                    />
                  </FieldLabel>
                  <VariantRollInputSection
                    title="Plastik Roll Sagu"
                    description="Pilih varian sagu lalu isi berat (kg) per roll. Setiap 1 input berat terisi otomatis terhitung 1 roll."
                    variants={SAGU_ROLL_VARIANT_OPTIONS}
                    entries={sagu.rollEntries}
                    onChange={updateSaguRollEntries}
                    maxRowsPerVariant={SAGU_MAX_ROLL_ROWS_PER_VARIANT}
                    totalLabel="Total Plastik Roll Sagu (Semua Varian):"
                  />
                </div>

                <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        Counter Mesin Terpakai
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Pilih mesin M1–M13 dan masukkan nilai counternya.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={sagu.machineCounters.length >= 13}
                      onClick={addSaguCounter}
                    >
                      <Plus size={13} /> Tambah Mesin
                    </Button>
                  </div>
                  <div className="mt-3 space-y-3">
                    {sagu.machineCounters.map((row, index) => (
                      <div
                        key={index}
                        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]"
                      >
                        <FieldLabel label="Mesin">
                          <select
                            value={row.machineNumber}
                            onChange={(event) =>
                              updateSaguCounter(
                                index,
                                "machineNumber",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} min-h-9`}
                          >
                            <option value="">Pilih mesin</option>
                            {Array.from({ length: 13 }, (_, machineIndex) => {
                              const machineNumber = machineIndex + 1;
                              const value = String(machineNumber);
                              const alreadySelected = sagu.machineCounters.some(
                                (other, otherIndex) =>
                                  otherIndex !== index &&
                                  other.machineNumber === value,
                              );
                              return (
                                <option
                                  key={value}
                                  value={value}
                                  disabled={alreadySelected}
                                >
                                  M{machineNumber}
                                </option>
                              );
                            })}
                          </select>
                        </FieldLabel>
                        <FieldLabel label={row.isError ? "Counter (Mesin Error)" : "Counter"}>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.counter}
                            placeholder={row.isError ? "Error (opsional)" : ""}
                            onChange={(event) =>
                              updateSaguCounter(
                                index,
                                "counter",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} tabular min-h-9 ${
                              row.isError
                                ? "border-red-300 bg-red-50/40 text-red-900 placeholder:text-red-500"
                                : ""
                            }`}
                          />
                        </FieldLabel>
                        <button
                          type="button"
                          onClick={() => toggleSaguCounterError(index)}
                          aria-pressed={Boolean(row.isError)}
                          className={`inline-flex min-h-9 items-center justify-center gap-1.5 self-end rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                            row.isError
                              ? "border-red-600 bg-red-600 text-white shadow-2xs hover:bg-red-700"
                              : "border-slate-200 bg-white text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                          }`}
                          title="Tandai mesin mengalami masalah / error"
                        >
                          <AlertTriangle size={13} aria-hidden="true" />
                          <span>Error</span>
                        </button>
                        <Button
                          variant="danger-outline"
                          size="xs"
                          onClick={() => removeSaguCounter(index)}
                          className="self-end min-h-9"
                          aria-label={`Hapus mesin ${index + 1}`}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </section>

            <section className="border-t border-slate-100">
              <div className="px-5 py-4">
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Hasil Produksi
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Catat jumlah hasil setiap produk dalam dus.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Jenis produk</th>
                      <th className="px-5 py-3">Quantity (dus)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sagu.products.map((product, index) => (
                      <tr key={product.productType}>
                        <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                          {product.productType}
                        </th>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`${product.productType} quantity dus`}
                            value={product.dus}
                            onChange={(event) =>
                              updateSaguProduct(index, event.target.value)
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="border-t border-slate-100">
              <div className="px-5 py-4">
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Isi pemakaian tepung sagu dalam zak. Quantity (kg) otomatis dihitung: 1 zak = {SAGU_RAW_MATERIAL_KG_PER_SACK} kg.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Jenis bahan baku</th>
                      <th className="px-5 py-3">Quantity (zak / karung)</th>
                      <th className="px-5 py-3">
                        Quantity (kg) · Otomatis ({SAGU_RAW_MATERIAL_KG_PER_SACK} kg/zak)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sagu.rawMaterials.map((material, index) => (
                      <tr key={material.materialType}>
                        <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                          {material.materialType}
                        </th>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            placeholder="0"
                            aria-label={`${material.materialType} quantity zak`}
                            value={material.sacks}
                            onChange={(event) =>
                              updateSaguMaterialSacks(index, event.target.value)
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </td>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            readOnly
                            tabIndex={-1}
                            placeholder="Otomatis"
                            aria-label={`${material.materialType} quantity kilogram otomatis`}
                            value={material.kilograms}
                            className={`${controlCompactClass} tabular min-h-9 cursor-default bg-slate-50 font-medium text-slate-700`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {type.id === "kayu-manis" && (
          <>
            <section className="border-t border-slate-100 p-5">
              <h3 className="text-[15px] font-semibold text-slate-900">
                Operator, Mesin, dan Roll Kayu Manis
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Terisi otomatis dari Absensi Produksi Kayu Manis; nama &amp; mesin tetap dapat diedit manual.
              </p>
              <div className="mt-4 space-y-4">
                {renderCinnamonNames(
                  "operatorNames",
                  "Operator mesin",
                  "machine_operator",
                )}
                <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        Staf Produksi (Packing, Tumpah &amp; Pallet Hasil)
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Terisi otomatis dari Absensi Produksi Kayu Manis (Packing, Tumpah &amp; Pallet Hasil).
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => addCinnamonName("productionStaffNames")}
                      >
                        <Plus size={13} /> Tambah Nama
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        disabled={lineWorkersAttended.length === 0}
                        onClick={() =>
                          addAttendedCinnamonNames(
                            "productionStaffNames",
                            "production_staff",
                          )
                        }
                        className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
                      >
                        <Users size={13} /> Tambahkan yang Hadir
                      </Button>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(cinnamon.productionStaffNames.length > 0
                      ? cinnamon.productionStaffNames
                      : [""]
                    ).map((name, index) => (
                      <div key={index} className="flex items-end gap-2">
                        <FieldLabel
                          label={`Staf produksi ${index + 1}`}
                          className="flex-1"
                        >
                          <AttendanceNameInput
                            value={name}
                            onChange={(nextName) =>
                              updateCinnamonName(
                                "productionStaffNames",
                                index,
                                nextName,
                              )
                            }
                            attendedEmployees={lineWorkersAttended}
                            placeholder="Masukkan nama staf produksi"
                          />
                        </FieldLabel>
                        <Button
                          variant="danger-outline"
                          size="xs"
                          onClick={() =>
                            removeCinnamonName("productionStaffNames", index)
                          }
                          className="min-h-9"
                          aria-label={`Hapus staf produksi ${index + 1}`}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2.5 text-xs text-slate-500">
                    Absensi tanggal{" "}
                    <span className="tabular font-medium">{reportDate}</span>:{" "}
                    <strong className="tabular text-slate-700">
                      {ready ? attendanceByRole.packing.length : "—"}
                    </strong>{" "}
                    packing ·{" "}
                    <strong className="tabular text-slate-700">
                      {ready ? attendanceByRole.tumpah.length : "—"}
                    </strong>{" "}
                    tumpah ·{" "}
                    <strong className="tabular text-slate-700">
                      {ready ? attendanceByRole.pallet_output.length : "—"}
                    </strong>{" "}
                    pallet hasil hadir.
                  </p>
                </section>

                <div className="grid gap-4 sm:grid-cols-2">
                  <FieldLabel label="Penanggung jawab (opsional)">
                    <AttendanceNameInput
                      value={cinnamon.responsibleName}
                      onChange={(nextName) =>
                        setCinnamon((current) => ({
                          ...current,
                          responsibleName: nextName,
                        }))
                      }
                      attendedEmployees={allAttendedInLine}
                      placeholder="Masukkan nama penanggung jawab"
                      compact={false}
                    />
                  </FieldLabel>
                  <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">
                          Pencatatan Roll (Jumlah &amp; Berat kg)
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Catat jumlah roll dan beratnya (kg). Tambahkan baris jika perlu.
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="xs"
                        disabled={cinnamon.rollCounts.length >= 10}
                        onClick={addCinnamonRoll}
                      >
                        <Plus size={13} /> Tambah Baris Roll
                      </Button>
                    </div>
                    <div className="mt-3 space-y-2.5">
                      {cinnamon.rollCounts.map((count, index) => (
                        <div
                          key={index}
                          className="grid gap-2.5 sm:grid-cols-[1fr_1fr_auto]"
                        >
                          <FieldLabel label={`Jumlah roll ${index + 1} (roll)`}>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={count}
                              onChange={(event) =>
                                updateCinnamonRoll(index, event.target.value)
                              }
                              placeholder="0"
                              className={`${controlCompactClass} tabular min-h-9`}
                            />
                          </FieldLabel>
                          <FieldLabel label={`Berat roll ${index + 1} (kg)`}>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={cinnamon.rollWeightsKg[index] ?? ""}
                              onChange={(event) =>
                                updateCinnamonRollWeight(
                                  index,
                                  event.target.value,
                                )
                              }
                              placeholder="0.00"
                              className={`${controlCompactClass} tabular min-h-9`}
                            />
                          </FieldLabel>
                          <Button
                            variant="danger-outline"
                            size="xs"
                            onClick={() => removeCinnamonRoll(index)}
                            className="self-end min-h-9"
                            aria-label={`Hapus roll ${index + 1}`}
                          >
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      ))}
                    </div>
                    <p className="tabular mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-900">
                      Total: {cinnamonRollTotal} roll · Total berat:{" "}
                      {cinnamonRollWeightTotal} kg
                    </p>
                  </section>
                </div>

                <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        Counter Mesin Terpakai
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Pilih mesin M1–M13 dan masukkan nilai counternya.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={cinnamon.machineCounters.length >= 13}
                      onClick={addCinnamonCounter}
                    >
                      <Plus size={13} /> Tambah Mesin
                    </Button>
                  </div>
                  <div className="mt-3 space-y-3">
                    {cinnamon.machineCounters.map((row, index) => (
                      <div
                        key={index}
                        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]"
                      >
                        <FieldLabel label="Mesin">
                          <select
                            value={row.machineNumber}
                            onChange={(event) =>
                              updateCinnamonCounter(
                                index,
                                "machineNumber",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} min-h-9`}
                          >
                            <option value="">Pilih mesin</option>
                            {Array.from({ length: 13 }, (_, machineIndex) => {
                              const machineNumber = machineIndex + 1;
                              const value = String(machineNumber);
                              const alreadySelected =
                                cinnamon.machineCounters.some(
                                  (other, otherIndex) =>
                                    otherIndex !== index &&
                                    other.machineNumber === value,
                                );
                              return (
                                <option
                                  key={value}
                                  value={value}
                                  disabled={alreadySelected}
                                >
                                  M{machineNumber}
                                </option>
                              );
                            })}
                          </select>
                        </FieldLabel>
                        <FieldLabel label={row.isError ? "Counter (Mesin Error)" : "Counter"}>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.counter}
                            placeholder={row.isError ? "Error (opsional)" : ""}
                            onChange={(event) =>
                              updateCinnamonCounter(
                                index,
                                "counter",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} tabular min-h-9 ${
                              row.isError
                                ? "border-red-300 bg-red-50/40 text-red-900 placeholder:text-red-500"
                                : ""
                            }`}
                          />
                        </FieldLabel>
                        <button
                          type="button"
                          onClick={() => toggleCinnamonCounterError(index)}
                          aria-pressed={Boolean(row.isError)}
                          className={`inline-flex min-h-9 items-center justify-center gap-1.5 self-end rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                            row.isError
                              ? "border-red-600 bg-red-600 text-white shadow-2xs hover:bg-red-700"
                              : "border-slate-200 bg-white text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                          }`}
                          title="Tandai mesin mengalami masalah / error"
                        >
                          <AlertTriangle size={13} aria-hidden="true" />
                          <span>Error</span>
                        </button>
                        <Button
                          variant="danger-outline"
                          size="xs"
                          onClick={() => removeCinnamonCounter(index)}
                          className="self-end min-h-9"
                          aria-label={`Hapus mesin ${index + 1}`}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </section>

            <section className="border-t border-slate-100">
              <div className="px-5 py-4">
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Hasil Produksi
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Catat jumlah hasil produksi Kayu Manis Jangkar dan Bumbu Spekuk Cap Jangkar dalam satuan dus.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Merk / Jenis produk</th>
                      <th className="px-5 py-3">Quantity (dus)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cinnamon.products.map((product, index) => (
                      <tr key={product.productType}>
                        <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                          {product.productType}
                        </th>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`${product.productType} quantity dus`}
                            value={product.dus}
                            onChange={(event) =>
                              updateCinnamonProduct(index, event.target.value)
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="border-t border-slate-100">
              <div className="px-5 py-4">
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Catat pemakaian bahan baku (Kayu Manis, Cengkeh, Pala, Kapulaga) dalam satuan kilogram (kg).
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Jenis bahan baku</th>
                      <th className="px-5 py-3">Quantity (kg)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cinnamon.rawMaterials.map((material, index) => (
                      <tr key={material.materialType}>
                        <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                          {material.materialType}
                        </th>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`${material.materialType} quantity kilogram`}
                            value={material.kilograms}
                            onChange={(event) =>
                              updateCinnamonMaterial(index, event.target.value)
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        {type.id === "maizena-rk" && (
          <>
            <section className="border-t border-slate-100 p-5">
              <h3 className="text-[15px] font-semibold text-slate-900">
                Operator dan Mesin Maizena RK
              </h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-slate-700">
                      Nama operator mesin
                    </span>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={!attendanceByRole.machine_operator.length}
                      onClick={() => {
                        const first = attendanceByRole.machine_operator[0];
                        if (first) updateMaizenaField("operatorName", first.name);
                      }}
                      className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
                    >
                      <Users size={12} /> Isi dari Hadir
                    </Button>
                  </div>
                  <AttendanceNameInput
                    value={maizena.operatorName}
                    onChange={(nextName) =>
                      updateMaizenaField("operatorName", nextName)
                    }
                    attendedEmployees={attendanceByRole.machine_operator}
                    placeholder="Masukkan nama operator"
                    ariaLabel="Nama operator mesin"
                    compact={false}
                  />
                </div>
                <VariantRollInputSection
                  title="Plastik Roll Maizena RK"
                  description="Pilih varian Maizena (1 kg / 200 gr) lalu isi berat (kg) per roll. Setiap 1 input berat terisi otomatis terhitung 1 roll."
                  variants={MAIZENA_ROLL_VARIANT_OPTIONS}
                  entries={maizena.rollEntries}
                  onChange={updateMaizenaRollEntries}
                  maxRowsPerVariant={MAIZENA_MAX_ROLL_ROWS_PER_VARIANT}
                  totalLabel="Total Plastik Roll Maizena (Semua Varian):"
                />

                <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        Staf Produksi (Packing, Tumpah &amp; Pallet Hasil)
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Terisi otomatis dari Absensi Produksi Maizena RK (Packing, Tumpah &amp; Pallet Hasil); dapat ditambah atau diedit manual.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        onClick={addMaizenaStaff}
                      >
                        <Plus size={13} /> Tambah Nama
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        disabled={
                          attendanceByRole.packing.length +
                            attendanceByRole.tumpah.length +
                            attendanceByRole.pallet_output.length +
                            attendanceByRole.production_staff.length ===
                          0
                        }
                        onClick={addAttendedMaizenaStaff}
                        className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
                      >
                        <Users size={13} /> Tambahkan yang Hadir
                      </Button>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {(maizena.productionStaffNames.length > 0
                      ? maizena.productionStaffNames
                      : [""]
                    ).map((staffName, index) => (
                      <div key={index} className="flex items-end gap-2">
                        <FieldLabel
                          label={`Staf produksi ${index + 1}`}
                          className="flex-1"
                        >
                          <AttendanceNameInput
                            value={staffName}
                            onChange={(nextName) =>
                              updateMaizenaStaff(index, nextName)
                            }
                            attendedEmployees={lineWorkersAttended}
                            placeholder="Masukkan nama petugas packing / tumpah"
                          />
                        </FieldLabel>
                        <Button
                          type="button"
                          variant="danger-outline"
                          size="xs"
                          onClick={() => removeMaizenaStaff(index)}
                          className="min-h-9"
                          aria-label={`Hapus staf produksi ${index + 1}`}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2.5 text-xs text-slate-500">
                    Absensi tanggal{" "}
                    <span className="tabular font-medium">{reportDate}</span>:{" "}
                    <strong className="tabular text-slate-700">
                      {ready ? attendanceByRole.packing.length : "—"}
                    </strong>{" "}
                    packing,{" "}
                    <strong className="tabular text-slate-700">
                      {ready ? attendanceByRole.tumpah.length : "—"}
                    </strong>{" "}
                    tumpah,{" "}
                    <strong className="tabular text-slate-700">
                      {ready ? attendanceByRole.pallet_output.length : "—"}
                    </strong>{" "}
                    pallet hasil hadir.
                  </p>
                </section>

                <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        Counter Mesin Terpakai
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Pilih mesin M1–M13 dan masukkan nilai counternya.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={maizena.machineCounters.length >= 13}
                      onClick={addMaizenaCounter}
                    >
                      <Plus size={13} /> Tambah Mesin
                    </Button>
                  </div>
                  <div className="mt-3 space-y-3">
                    {maizena.machineCounters.map((row, index) => (
                      <div
                        key={index}
                        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto]"
                      >
                        <FieldLabel label="Mesin">
                          <select
                            value={row.machineNumber}
                            onChange={(event) =>
                              updateMaizenaCounter(
                                index,
                                "machineNumber",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} min-h-9`}
                          >
                            <option value="">Pilih mesin</option>
                            {Array.from({ length: 13 }, (_, machineIndex) => {
                              const machineNumber = machineIndex + 1;
                              const value = String(machineNumber);
                              const alreadySelected =
                                maizena.machineCounters.some(
                                  (other, otherIndex) =>
                                    otherIndex !== index &&
                                    other.machineNumber === value,
                                );
                              return (
                                <option
                                  key={value}
                                  value={value}
                                  disabled={alreadySelected}
                                >
                                  M{machineNumber}
                                </option>
                              );
                            })}
                          </select>
                        </FieldLabel>
                        <FieldLabel label={row.isError ? "Counter (Mesin Error)" : "Counter"}>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.counter}
                            placeholder={row.isError ? "Error (opsional)" : ""}
                            onChange={(event) =>
                              updateMaizenaCounter(
                                index,
                                "counter",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} tabular min-h-9 ${
                              row.isError
                                ? "border-red-300 bg-red-50/40 text-red-900 placeholder:text-red-500"
                                : ""
                            }`}
                          />
                        </FieldLabel>
                        <button
                          type="button"
                          onClick={() => toggleMaizenaCounterError(index)}
                          aria-pressed={Boolean(row.isError)}
                          className={`inline-flex min-h-9 items-center justify-center gap-1.5 self-end rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
                            row.isError
                              ? "border-red-600 bg-red-600 text-white shadow-2xs hover:bg-red-700"
                              : "border-slate-200 bg-white text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                          }`}
                          title="Tandai mesin mengalami masalah / error"
                        >
                          <AlertTriangle size={13} aria-hidden="true" />
                          <span>Error</span>
                        </button>
                        <Button
                          variant="danger-outline"
                          size="xs"
                          onClick={() => removeMaizenaCounter(index)}
                          className="self-end min-h-9"
                          aria-label={`Hapus mesin ${index + 1}`}
                        >
                          <Trash2 size={13} />
                        </Button>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </section>

            <section className="border-t border-slate-100">
              <div className="px-5 py-4">
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Hasil Produksi
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Catat jumlah produksi dalam dus untuk setiap jenis produk.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Jenis produk</th>
                      <th className="px-5 py-3">Quantity (dus)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {maizena.selectedProductTypes.length === 0 ? (
                      <tr>
                        <td
                          colSpan={2}
                          className="px-5 py-4 text-xs text-slate-500"
                        >
                          Pilih varian produksi (1 kg atau 200 gr) di bagian atas untuk mengisi hasil produksi.
                        </td>
                      </tr>
                    ) : (
                      maizena.products.map((product, index) => {
                        if (
                          !maizena.selectedProductTypes.includes(
                            product.productType,
                          )
                        ) {
                          return null;
                        }
                        return (
                          <tr key={product.productType}>
                            <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                              {product.productType}
                            </th>
                            <td className="px-5 py-2.5">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                aria-label={`${product.productType} quantity dus`}
                                value={product.dus}
                                onChange={(event) =>
                                  updateMaizenaProduct(
                                    index,
                                    "dus",
                                    event.target.value,
                                  )
                                }
                                className={`${controlCompactClass} tabular min-h-9`}
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="border-t border-slate-100">
              <div className="px-5 py-4">
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Isi pemakaian setiap bahan dalam zak. Quantity (kg) otomatis dihitung: 1 zak = {MAIZENA_RAW_MATERIAL_KG_PER_SACK} kg.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Jenis bahan baku</th>
                      <th className="px-5 py-3">Quantity (zak / karung)</th>
                      <th className="px-5 py-3">
                        Quantity (kg) · Otomatis ({MAIZENA_RAW_MATERIAL_KG_PER_SACK} kg/zak)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {maizena.rawMaterials.map((material, index) => (
                      <tr key={material.materialType}>
                        <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                          {material.materialType}
                        </th>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            placeholder="0"
                            aria-label={`${material.materialType} quantity zak`}
                            value={material.sacks}
                            onChange={(event) =>
                              updateMaizenaMaterialSacks(
                                index,
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </td>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            readOnly
                            tabIndex={-1}
                            placeholder="Otomatis"
                            aria-label={`${material.materialType} quantity kilogram otomatis`}
                            value={material.kilograms}
                            className={`${controlCompactClass} tabular min-h-9 cursor-default bg-slate-50 font-medium text-slate-700`}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50/80 px-5 py-4 sm:flex-row sm:flex-wrap sm:justify-end">
          <Button
            type="button"
            variant="secondary"
            size="md"
            disabled={saving || !ready}
            onClick={() => save("draft")}
          >
            {initialReport ? "Simpan Perubahan sebagai Draft" : "Simpan Draft"}
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={saving || !ready}
          >
            {saving
              ? "Menyimpan..."
              : initialReport
                ? "Perbarui & Submit"
                : "Submit Laporan"}
          </Button>
          {!initialReport &&
            nextReportTarget &&
            nextReportTarget.key !== activeSwitcherKey && (
              <Button
                type="button"
                variant="success"
                size="md"
                disabled={saving || !ready}
                onClick={() => save("submitted", nextReportTarget.href)}
              >
                {saving
                  ? "Menyimpan..."
                  : `Submit & Lanjut ${nextReportTarget.shortLabel}`}
                <ArrowRight size={15} />
              </Button>
            )}
        </div>
      </form>
    </div>
  );
}
