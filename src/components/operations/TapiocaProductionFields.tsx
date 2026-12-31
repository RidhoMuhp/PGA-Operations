"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Plus, Trash2, Users } from "lucide-react";
import {
  parseMachineNumberFromLabel,
  type OperationalTaskAttendanceMap,
  type ResolvedTapiocaTaskEntry,
} from "@/lib/attendance";
import {
  TAPIOCA_MAX_PLASTIC_ROLL_ENTRIES_TOTAL,
  TAPIOCA_MAX_PLASTIC_ROLL_ROWS_PER_VARIANT,
  TAPIOCA_RAW_MATERIAL_KG_PER_SACK,
  tapiocaCounterProductTypes,
  tapiocaPlasticRollTypes,
  tapiocaPlasticRollVariants,
  tapiocaProductTypes,
  tapiocaRawMaterialTypes,
  tapiocaStaffTaskOptions,
  type TapiocaPlasticRollType,
  type TapiocaPlasticRollVariant,
  type TapiocaProductType,
  type TapiocaProductionFormValues,
  type TapiocaStaffTask,
} from "@/types/tapiocaProduction";
import type { AttendanceRole } from "@/types/operations";
import AttendanceNameInput, {
  type AttendedEmployeeOption,
} from "@/components/operations/AttendanceNameInput";
import {
  Button,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
} from "@/components/ui";

/** Form detail laporan Tapioka, dipisah agar input produksi tetap mudah dirawat. */
export default function TapiocaProductionFields({
  value,
  onChange,
  attendanceByRole,
  operationalTaskAttended,
  orderedTapiocaTasks,
  reportDate,
  ready = true,
}: {
  value: TapiocaProductionFormValues;
  onChange: (value: TapiocaProductionFormValues) => void;
  attendanceByRole: Record<AttendanceRole, AttendedEmployeeOption[]>;
  operationalTaskAttended?: OperationalTaskAttendanceMap;
  orderedTapiocaTasks?: ResolvedTapiocaTaskEntry[];
  reportDate: string;
  ready?: boolean;
}) {
  const updateName = (
    field: "operatorNames" | "technicianNames",
    index: number,
    name: string,
  ) => {
    onChange({
      ...value,
      [field]: value[field].map((current, rowIndex) =>
        rowIndex === index ? name : current,
      ),
    });
  };

  const addName = (field: "operatorNames" | "technicianNames") => {
    onChange({ ...value, [field]: [...value[field], ""] });
  };

  const removeName = (
    field: "operatorNames" | "technicianNames",
    index: number,
  ) => {
    onChange({
      ...value,
      [field]: value[field].filter((_, rowIndex) => rowIndex !== index),
    });
  };

  const updateCounter = (
    index: number,
    field: "productType" | "machineNumber" | "counter",
    nextValue: string,
  ) => {
    if (field === "productType") {
      const productType = tapiocaCounterProductTypes.find(
        (allowedType) => allowedType === nextValue,
      );
      if (!productType) return;
      onChange({
        ...value,
        machineCounters: value.machineCounters.map((row, rowIndex) =>
          rowIndex === index ? { ...row, productType } : row,
        ),
      });
      return;
    }

    onChange({
      ...value,
      machineCounters: value.machineCounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: nextValue } : row,
      ),
    });
  };

  const updateStaff = (
    index: number,
    field: "name" | "task" | "machineNumber" | "sewingMachineNumber" | "color",
    nextValue: string,
  ) => {
    onChange({
      ...value,
      staffAssignments: value.staffAssignments.map((row, rowIndex) => {
        if (rowIndex !== index) return row;
        if (field === "task") {
          const task = tapiocaStaffTaskOptions.find(
            (option) => option.value === nextValue,
          )?.value;
          if (!task) return row;
          return {
            ...row,
            task,
            machineNumber: task === "tumpah" ? row.machineNumber : "",
            sewingMachineNumber:
              task === "packing" ? row.sewingMachineNumber : "",
            color: task === "packing" ? row.color : "",
          };
        }
        return { ...row, [field]: nextValue };
      }),
    });
  };

  const updateWaste = (
    index: number,
    field:
      | keyof Omit<
          TapiocaProductionFormValues["wasteRecords"][number],
          "machineNumber"
        >
      | "machineNumber",
    nextValue: string,
  ) => {
    onChange({
      ...value,
      wasteRecords: value.wasteRecords.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: nextValue } : row,
      ),
    });
  };

  const updateWasteTotal = (
    field: keyof TapiocaProductionFormValues["wasteTotals"],
    nextValue: string,
  ) => {
    onChange({
      ...value,
      wasteTotals: { ...value.wasteTotals, [field]: nextValue },
    });
  };

  const updateProduct = (index: number, sacks: string) => {
    onChange({
      ...value,
      products: value.products.map((row, rowIndex) =>
        rowIndex === index ? { ...row, sacks } : row,
      ),
    });
  };

  const updateKanjiRework = (
    productType: TapiocaProductType,
    totalResult: string,
  ) => {
    const exists = value.kanjiReworkProducts.some(
      (row) => row.productType === productType,
    );
    const nextRows = exists
      ? value.kanjiReworkProducts.map((row) =>
          row.productType === productType ? { ...row, totalResult } : row,
        )
      : [...value.kanjiReworkProducts, { productType, totalResult }];
    onChange({
      ...value,
      kanjiReworkProducts: nextRows,
    });
  };

  const [activeMaterialVariant, setActiveMaterialVariant] =
    useState<TapiocaProductType>(
      () => value.selectedProductTypes[0] ?? tapiocaProductTypes[0],
    );

  const effectiveMaterialVariant: TapiocaProductType =
    value.rawMaterialsByVariant[activeMaterialVariant]
      ? activeMaterialVariant
      : tapiocaProductTypes[0];

  const calculateTapiocaMaterialKg = (sacksInput: string): string => {
    const trimmed = sacksInput.trim();
    if (!trimmed) return "";
    const sacks = Number(trimmed);
    if (!Number.isFinite(sacks) || sacks < 0) return "";
    return String(Math.round(sacks * TAPIOCA_RAW_MATERIAL_KG_PER_SACK * 100) / 100);
  };

  const updateMaterialSacksForVariant = (
    productType: TapiocaProductType,
    index: number,
    nextSacks: string,
  ) => {
    const nextKilograms = calculateTapiocaMaterialKg(nextSacks);
    const nextByVariant: TapiocaProductionFormValues["rawMaterialsByVariant"] = {
      ...value.rawMaterialsByVariant,
      [productType]: value.rawMaterialsByVariant[productType].map(
        (row, rowIndex) =>
          rowIndex === index
            ? { ...row, sacks: nextSacks, kilograms: nextKilograms }
            : row,
      ),
    };

    // Recompute aggregated rawMaterials totals across all variants automatically
    const nextTotals = tapiocaRawMaterialTypes.map((materialType, matIdx) => {
      const kgInputs = tapiocaProductTypes.map(
        (pt) => nextByVariant[pt][matIdx]?.kilograms ?? "",
      );
      const sackInputs = tapiocaProductTypes.map(
        (pt) => nextByVariant[pt][matIdx]?.sacks ?? "",
      );
      const totalKg = sumDecimalInputs(kgInputs);
      const totalSacks = sumIntInputs(sackInputs);
      return {
        materialType,
        kilograms: totalKg === null ? "" : String(totalKg),
        sacks: totalSacks === null ? "" : String(totalSacks),
      };
    });

    onChange({
      ...value,
      rawMaterialsByVariant: nextByVariant,
      rawMaterials: nextTotals,
    });
  };

  const addAttendedNames = (
    field: "operatorNames" | "technicianNames",
    role: AttendanceRole,
  ) => {
    const presentNames = attendanceByRole[role].map((employee) => employee.name);
    const currentNames = value[field].map((name) => name.trim()).filter(Boolean);
    const existingNames = new Set(
      currentNames.map((name) => name.toLocaleLowerCase()),
    );
    const newNames = presentNames.filter(
      (name) => !existingNames.has(name.toLocaleLowerCase()),
    );
    onChange({
      ...value,
      [field]: [...currentNames, ...newNames].slice(0, 100),
    });
  };

  const packingDropdownEmployees = (() => {
    const merged = new Map<string, AttendedEmployeeOption>();
    for (const emp of [
      ...attendanceByRole.packing,
      ...attendanceByRole.production_staff,
    ]) {
      merged.set(emp.id, emp);
    }
    return Array.from(merged.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  })();

  const getAttendedEmployeesForTask = (
    task: TapiocaStaffTask,
  ): AttendedEmployeeOption[] => {
    switch (task) {
      case "packing":
        return packingDropdownEmployees;
      case "tumpah":
        return attendanceByRole.tumpah;
      case "pallet_output":
        return attendanceByRole.pallet_output;
      case "pallet_material":
        return (
          operationalTaskAttended?.pallet_material ??
          attendanceByRole.pallet_material
        );
      case "sack_folding":
        return operationalTaskAttended?.sack_folding ?? [];
      case "forklift":
        return operationalTaskAttended?.forklift ?? [];
      case "cleaning":
        return operationalTaskAttended?.cleaning ?? [];
      default:
        return [];
    }
  };

  const combinedTaskAttended = (() => {
    const merged = new Map<string, AttendedEmployeeOption>();
    for (const emp of [
      ...attendanceByRole.packing,
      ...attendanceByRole.tumpah,
      ...attendanceByRole.pallet_output,
      ...attendanceByRole.production_staff,
    ]) {
      merged.set(emp.id, emp);
    }
    return Array.from(merged.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  })();

  const addAttendedStaff = () => {
    const nonEmptyRows = value.staffAssignments.filter(
      (row) =>
        row.name.trim() ||
        row.machineNumber ||
        row.sewingMachineNumber ||
        row.color.trim(),
    );
    const incoming: {
      name: string;
      task: "packing" | "tumpah" | "pallet_output";
      workMachine?: string | null;
    }[] = orderedTapiocaTasks
      ? orderedTapiocaTasks.map((entry) => ({
          name: entry.name,
          task: entry.task,
          workMachine: entry.workMachine,
        }))
      : [
          ...attendanceByRole.packing.map((emp) => ({
            name: emp.name,
            task: "packing" as const,
            workMachine: emp.workMachine,
          })),
          ...attendanceByRole.tumpah.map((emp) => ({
            name: emp.name,
            task: "tumpah" as const,
            workMachine: emp.workMachine,
          })),
          ...attendanceByRole.pallet_output.map((emp) => ({
            name: emp.name,
            task: "pallet_output" as const,
            workMachine: emp.workMachine,
          })),
          ...attendanceByRole.production_staff.map((emp) => ({
            name: emp.name,
            task: "packing" as const,
            workMachine: emp.workMachine,
          })),
        ];

    const incomingByName = new Map(
      incoming.map((item) => [item.name.toLocaleLowerCase(), item]),
    );
    const seenNames = new Set<string>();
    const updatedExisting = nonEmptyRows.map((row) => {
      const key = row.name.trim().toLocaleLowerCase();
      if (!key) return row;
      seenNames.add(key);
      const matched = incomingByName.get(key);
      if (!matched) return row;
      const parsed = parseMachineNumberFromLabel(matched.workMachine);
      if (row.task !== matched.task) {
        return {
          ...row,
          task: matched.task,
          machineNumber:
            matched.task === "tumpah" && parsed.number ? parsed.number : "",
          sewingMachineNumber:
            matched.task === "packing" && parsed.number ? parsed.number : "",
          color: matched.task === "packing" ? row.color : "",
        };
      }
      return {
        ...row,
        machineNumber:
          matched.task === "tumpah"
            ? row.machineNumber || (parsed.number ?? "")
            : "",
        sewingMachineNumber:
          matched.task === "packing"
            ? row.sewingMachineNumber || (parsed.number ?? "")
            : "",
      };
    });

    const newRows = incoming
      .filter(({ name }) => {
        const key = name.toLocaleLowerCase();
        if (seenNames.has(key)) return false;
        seenNames.add(key);
        return true;
      })
      .map(({ name, task, workMachine }) => {
        const parsed = parseMachineNumberFromLabel(workMachine);
        return {
          name,
          task,
          machineNumber:
            task === "tumpah" && parsed.number ? parsed.number : "",
          sewingMachineNumber:
            task === "packing" && parsed.number ? parsed.number : "",
          color: "",
        };
      });
    onChange({
      ...value,
      staffAssignments: [...updatedExisting, ...newRows].slice(0, 100),
    });
  };

  const renderNames = (
    field: "operatorNames" | "technicianNames",
    label: string,
    role: AttendanceRole,
  ) => {
    const attended = attendanceByRole[role];
    return (
      <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900">{label}</h4>
          <div className="flex flex-wrap gap-1.5">
            <Button
              variant="secondary"
              size="xs"
              disabled={value[field].length >= 100}
              onClick={() => addName(field)}
            >
              <Plus size={13} /> Tambah
            </Button>
            <Button
              variant="secondary"
              size="xs"
              disabled={!attended.length || value[field].length >= 100}
              onClick={() => addAttendedNames(field, role)}
              className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
            >
              <Users size={13} /> Tambahkan yang Hadir
            </Button>
          </div>
        </div>
        <div className="mt-3 space-y-2.5">
          {value[field].map((name, index) => (
            <div key={index} className="flex items-end gap-2">
              <FieldLabel label={`${label} ${index + 1}`} className="flex-1">
                <AttendanceNameInput
                  value={name}
                  onChange={(nextName) => updateName(field, index, nextName)}
                  attendedEmployees={attended}
                  placeholder={`Masukkan nama ${label.toLocaleLowerCase()}`}
                />
              </FieldLabel>
              <Button
                variant="danger-outline"
                size="xs"
                onClick={() => removeName(field, index)}
                aria-label={`Hapus ${label.toLocaleLowerCase()} ${index + 1}`}
                className="min-h-9"
              >
                <Trash2 size={13} />
              </Button>
            </div>
          ))}
        </div>
        <p className="mt-2.5 text-xs text-slate-500">
          Absensi tanggal <span className="tabular font-medium">{reportDate}</span>:{" "}
          <strong className="tabular text-slate-700">
            {ready ? attended.length : "—"}
          </strong>{" "}
          hadir.{" "}
          {attended.length
            ? "Pilih dari dropdown atau gunakan Input manual."
            : "Nama dapat dimasukkan manual."}
        </p>
      </section>
    );
  };

  const [compactTeam, setCompactTeam] = useState(false);

  const filledOperatorsCount = value.operatorNames.filter((n) => n.trim()).length;
  const filledStaffRows = value.staffAssignments.filter((row) => row.name.trim());
  const totalTeamCount = filledOperatorsCount + filledStaffRows.length;

  const sumIntInputs = (inputs: string[]): number | null => {
    const filled = inputs.map((s) => s.trim()).filter(Boolean);
    if (filled.length === 0) return null;
    let total = 0;
    for (const item of filled) {
      const n = Number(item);
      if (!Number.isFinite(n) || !Number.isSafeInteger(n)) return null;
      total += n;
    }
    return total;
  };

  const sumDecimalInputs = (inputs: string[]): number | null => {
    const filled = inputs.map((s) => s.trim()).filter(Boolean);
    if (filled.length === 0) return null;
    let total = 0;
    for (const item of filled) {
      const n = Number(item);
      if (!Number.isFinite(n) || n < 0) return null;
      total += n;
    }
    return Math.round(total * 100) / 100;
  };

  const [activeRollType, setActiveRollType] =
    useState<TapiocaPlasticRollType>(() => {
      const firstTyped = value.plasticRollEntries.find((row) => row.rollType);
      return firstTyped && firstTyped.rollType ? firstTyped.rollType : "Single";
    });
  const [activeRollVariant, setActiveRollVariant] =
    useState<TapiocaPlasticRollVariant>(() => {
      const firstVariant = value.plasticRollEntries.find((row) => row.variant);
      return firstVariant && firstVariant.variant
        ? firstVariant.variant
        : tapiocaPlasticRollVariants[0];
    });

  const countRollsInEntries = (
    entries: TapiocaProductionFormValues["plasticRollEntries"],
  ): number =>
    entries.reduce((sum, row) => {
      if (row.rollCount.trim() !== "") {
        const parsed = Number(row.rollCount);
        if (Number.isSafeInteger(parsed) && parsed > 0) {
          return sum + parsed;
        }
      }
      if (row.kilograms.trim() !== "") {
        return sum + 1;
      }
      return sum;
    }, 0);

  const updatePlasticRollEntries = (
    nextEntries: TapiocaProductionFormValues["plasticRollEntries"],
  ) => {
    const totalRolls = countRollsInEntries(nextEntries);
    const totalKg = sumDecimalInputs(nextEntries.map((row) => row.kilograms));
    onChange({
      ...value,
      plasticRollEntries: nextEntries,
      plasticRollCount: totalRolls > 0 ? String(totalRolls) : "",
      plasticRollKilograms: totalKg === null ? "" : String(totalKg),
    });
  };

  const activePlasticRollIndices = value.plasticRollEntries.reduce<number[]>(
    (acc, row, idx) => {
      if (
        row.rollType === activeRollType &&
        row.variant === activeRollVariant
      ) {
        acc.push(idx);
      }
      return acc;
    },
    [],
  );

  const legacyPlasticRollIndices = value.plasticRollEntries.reduce<number[]>(
    (acc, row, idx) => {
      if (!row.rollType || !row.variant) {
        acc.push(idx);
      }
      return acc;
    },
    [],
  );

  const updateActivePlasticRollRow = (
    localRowIndex: number,
    field: "rollCount" | "kilograms",
    nextVal: string,
  ) => {
    const existingGlobalIndex = activePlasticRollIndices[localRowIndex];
    if (existingGlobalIndex === undefined) {
      if (!nextVal.trim()) return;
      updatePlasticRollEntries([
        ...value.plasticRollEntries,
        {
          rollType: activeRollType,
          variant: activeRollVariant,
          rollCount: field === "rollCount" ? nextVal : "",
          kilograms: field === "kilograms" ? nextVal : "",
        },
      ]);
      return;
    }

    const updated = value.plasticRollEntries
      .map((row, idx) =>
        idx === existingGlobalIndex
          ? {
              ...row,
              [field]: nextVal,
              ...(field === "kilograms" && nextVal.trim() === ""
                ? { rollCount: "" }
                : {}),
            }
          : row,
      )
      .filter((row, idx) => {
        if (idx !== existingGlobalIndex) return true;
        // Keep additional rows while user is editing them, only drop if single row became completely empty
        if (activePlasticRollIndices.length === 1) {
          return row.rollCount.trim() !== "" || row.kilograms.trim() !== "";
        }
        return true;
      });
    updatePlasticRollEntries(updated);
  };

  const addActivePlasticRollRow = () => {
    if (
      activePlasticRollIndices.length >=
        TAPIOCA_MAX_PLASTIC_ROLL_ROWS_PER_VARIANT ||
      value.plasticRollEntries.length >= TAPIOCA_MAX_PLASTIC_ROLL_ENTRIES_TOTAL
    ) {
      return;
    }
    if (activePlasticRollIndices.length === 0) {
      // Create 2 rows so clicking Tambah Baris from an empty slot immediately shows 2 rows
      updatePlasticRollEntries([
        ...value.plasticRollEntries,
        {
          rollType: activeRollType,
          variant: activeRollVariant,
          rollCount: "",
          kilograms: "",
        },
        {
          rollType: activeRollType,
          variant: activeRollVariant,
          rollCount: "",
          kilograms: "",
        },
      ]);
      return;
    }
    updatePlasticRollEntries([
      ...value.plasticRollEntries,
      {
        rollType: activeRollType,
        variant: activeRollVariant,
        rollCount: "",
        kilograms: "",
      },
    ]);
  };

  const removeActivePlasticRollRow = (localRowIndex: number) => {
    const existingGlobalIndex = activePlasticRollIndices[localRowIndex];
    if (existingGlobalIndex === undefined) return;
    updatePlasticRollEntries(
      value.plasticRollEntries.filter((_, idx) => idx !== existingGlobalIndex),
    );
  };

  const scrollToSection = (sectionId: string) => {
    document
      .getElementById(sectionId)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white/95 px-5 py-2.5 text-xs backdrop-blur-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-medium text-slate-500">Lompat cepat:</span>
          {[
            { id: "tapioka-sec-tim", label: "1. Tim & Counter" },
            { id: "tapioka-sec-staf", label: "2. Packing & Tumpah" },
            { id: "tapioka-sec-waste", label: "3. Waste" },
            { id: "tapioka-sec-hasil", label: "4. Hasil & Bahan" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => scrollToSection(item.id)}
              className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-medium text-slate-700 transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setCompactTeam((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold transition-colors ${
            compactTeam
              ? "border-brand-300 bg-brand-50 text-brand-800"
              : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          {compactTeam ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
          {compactTeam
            ? `Lihat Detail Tim (${totalTeamCount} org)`
            : `Ringkas Tim (${totalTeamCount} org)`}
        </button>
      </div>

      <section
        id="tapioka-sec-tim"
        className="scroll-mt-14 border-t border-slate-100 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">
              Operator dan Counter Mesin
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tambahkan semua operator mesin. Counter dicatat per varian dan mesin M1–M13.
            </p>
          </div>
        </div>
        {compactTeam ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 text-xs text-emerald-950">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Operator mesin: <strong>{filledOperatorsCount}</strong>
              </span>
              {filledOperatorsCount > 0 && (
                <span className="text-emerald-800">
                  ({value.operatorNames.filter((n) => n.trim()).slice(0, 4).join(", ")}
                  {filledOperatorsCount > 4 ? ", ..." : ""})
                </span>
              )}
            </div>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => setCompactTeam(false)}
            >
              Edit Operator
            </Button>
          </div>
        ) : (
          <div className="mt-4">
            {renderNames("operatorNames", "Operator mesin", "machine_operator")}
          </div>
        )}
        <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-slate-900">
              Counter mesin per varian
            </h4>
            <Button
              variant="secondary"
              size="xs"
              disabled={
                !value.selectedProductTypes.length ||
                value.machineCounters.length >=
                  value.selectedProductTypes.length * 13
              }
              onClick={() => {
                const lastRow =
                  value.machineCounters[value.machineCounters.length - 1];
                const productType =
                  lastRow &&
                  value.selectedProductTypes.includes(lastRow.productType)
                    ? lastRow.productType
                    : value.selectedProductTypes[0];
                if (!productType) return;
                const usedMachines = new Set(
                  value.machineCounters
                    .filter((row) => row.productType === productType)
                    .map((row) => row.machineNumber.trim())
                    .filter(Boolean),
                );
                let nextMachine = "";
                for (let m = 1; m <= 13; m += 1) {
                  if (!usedMachines.has(String(m))) {
                    nextMachine = String(m);
                    break;
                  }
                }
                onChange({
                  ...value,
                  machineCounters: [
                    ...value.machineCounters,
                    {
                      productType,
                      machineNumber: nextMachine,
                      counter: "",
                    },
                  ],
                });
              }}
            >
              <Plus size={13} /> Tambah Counter
            </Button>
          </div>
          <div className="mt-3 space-y-3">
            {value.machineCounters.map((row, index) => (
              <div
                key={index}
                className="grid gap-3 sm:grid-cols-[1.4fr_0.9fr_1fr_auto_auto]"
              >
                <FieldLabel label="Varian">
                  <select
                    value={row.productType}
                    onChange={(event) =>
                      updateCounter(index, "productType", event.target.value)
                    }
                    className={`${controlCompactClass} min-h-9`}
                  >
                    {tapiocaCounterProductTypes
                      .filter((productType) =>
                        value.selectedProductTypes.includes(productType),
                      )
                      .map((productType) => (
                        <option key={productType} value={productType}>
                          {productType}
                        </option>
                      ))}
                  </select>
                </FieldLabel>
                <FieldLabel label="Mesin">
                  <select
                    value={row.machineNumber}
                    onChange={(event) =>
                      updateCounter(index, "machineNumber", event.target.value)
                    }
                    className={`${controlCompactClass} min-h-9`}
                  >
                    <option value="">Pilih mesin</option>
                    {Array.from({ length: 13 }, (_, machineIndex) => {
                      const machineNumber = machineIndex + 1;
                      const alreadySelected = value.machineCounters.some(
                        (other, otherIndex) =>
                          otherIndex !== index &&
                          other.productType === row.productType &&
                          other.machineNumber === String(machineNumber),
                      );
                      return (
                        <option
                          key={machineNumber}
                          value={machineNumber}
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
                      updateCounter(index, "counter", event.target.value)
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
                  onClick={() =>
                    onChange({
                      ...value,
                      machineCounters: value.machineCounters.map(
                        (item, rowIndex) =>
                          rowIndex === index
                            ? { ...item, isError: !item.isError }
                            : item,
                      ),
                    })
                  }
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
                  onClick={() =>
                    onChange({
                      ...value,
                      machineCounters: value.machineCounters.filter(
                        (_, rowIndex) => rowIndex !== index,
                      ),
                    })
                  }
                  className="self-end min-h-9"
                  aria-label={`Hapus counter baris ${index + 1}`}
                >
                  <Trash2 size={13} />
                </Button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section
        id="tapioka-sec-staf"
        className="scroll-mt-14 border-t border-slate-100 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">
              Pembagian Tugas (Packing, Tumpah &amp; Pallet Hasil)
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Terisi otomatis dari Absensi Produksi (Packing, Tumpah &amp; Pallet Hasil). Packing membutuhkan mesin jahit MJ1–MJ13 dan warna; tumpah menggunakan mesin M1–M13.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={value.staffAssignments.length >= 100}
              onClick={() =>
                onChange({
                  ...value,
                  staffAssignments: [
                    ...value.staffAssignments,
                    {
                      name: "",
                      task: "packing",
                      machineNumber: "",
                      sewingMachineNumber: "",
                      color: "",
                    },
                  ],
                })
              }
            >
              <Plus size={14} /> Tambah Petugas
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={
                !combinedTaskAttended.length ||
                value.staffAssignments.length >= 100
              }
              onClick={addAttendedStaff}
              className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
            >
              <Users size={14} /> Tambahkan yang Hadir
            </Button>
          </div>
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
          pallet hasil hadir.{" "}
          {combinedTaskAttended.length
            ? "Otomatis terisi; pilih dari dropdown atau gunakan Input manual."
            : "Nama petugas dapat dimasukkan manual."}
        </p>
        {compactTeam ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 text-xs text-emerald-950">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Total staf terisi: <strong>{filledStaffRows.length} orang</strong>
              </span>
              <span>
                Packing:{" "}
                <strong>
                  {filledStaffRows.filter((r) => r.task === "packing").length}
                </strong>
              </span>
              <span>
                Tumpah:{" "}
                <strong>
                  {filledStaffRows.filter((r) => r.task === "tumpah").length}
                </strong>
              </span>
              <span>
                Pallet Hasil:{" "}
                <strong>
                  {filledStaffRows.filter((r) => r.task === "pallet_output").length}
                </strong>
              </span>
              <span>
                Lainnya:{" "}
                <strong>
                  {
                    filledStaffRows.filter(
                      (r) =>
                        r.task !== "packing" &&
                        r.task !== "tumpah" &&
                        r.task !== "pallet_output",
                    ).length
                  }
                </strong>
              </span>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={() => setCompactTeam(false)}
            >
              Lihat / Edit Daftar Staf
            </Button>
          </div>
        ) : (
        <div className="mt-4 space-y-3">
          {value.staffAssignments.map((row, index) => (
            <div
              key={index}
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:grid-cols-2"
            >
              <FieldLabel label="Nama petugas">
                <AttendanceNameInput
                  key={`${index}:${row.task}`}
                  value={row.name}
                  onChange={(nextName) => updateStaff(index, "name", nextName)}
                  attendedEmployees={getAttendedEmployeesForTask(row.task)}
                  placeholder="Masukkan nama petugas"
                />
              </FieldLabel>
              <FieldLabel label="Tugas">
                <select
                  value={row.task}
                  onChange={(event) =>
                    updateStaff(index, "task", event.target.value)
                  }
                  className={`${controlCompactClass} min-h-9`}
                >
                  {tapiocaStaffTaskOptions.map((task) => (
                    <option key={task.value} value={task.value}>
                      {task.label}
                    </option>
                  ))}
                </select>
              </FieldLabel>
              {row.task === "packing" && (
                <>
                  <FieldLabel label="Mesin jahit">
                    <select
                      value={row.sewingMachineNumber}
                      onChange={(event) =>
                        updateStaff(
                          index,
                          "sewingMachineNumber",
                          event.target.value,
                        )
                      }
                      className={`${controlCompactClass} min-h-9`}
                    >
                      <option value="">Pilih mesin jahit</option>
                      {Array.from({ length: 13 }, (_, machineIndex) => (
                        <option key={machineIndex + 1} value={machineIndex + 1}>
                          MJ{machineIndex + 1}
                        </option>
                      ))}
                    </select>
                  </FieldLabel>
                  <FieldLabel label="Warna benang">
                    <input
                      type="text"
                      maxLength={80}
                      value={row.color}
                      onChange={(event) =>
                        updateStaff(index, "color", event.target.value)
                      }
                      placeholder="Contoh: hijau"
                      className={`${controlCompactClass} min-h-9`}
                    />
                  </FieldLabel>
                </>
              )}
              {row.task === "tumpah" && (
                <FieldLabel label="Mesin tumpah">
                  <select
                    value={row.machineNumber}
                    onChange={(event) =>
                      updateStaff(index, "machineNumber", event.target.value)
                    }
                    className={`${controlCompactClass} min-h-9`}
                  >
                    <option value="">Pilih mesin</option>
                    {Array.from({ length: 13 }, (_, machineIndex) => (
                      <option key={machineIndex + 1} value={machineIndex + 1}>
                        M{machineIndex + 1}
                      </option>
                    ))}
                  </select>
                </FieldLabel>
              )}
              <div className="sm:col-span-2">
                <Button
                  variant="danger-outline"
                  size="xs"
                  onClick={() =>
                    onChange({
                      ...value,
                      staffAssignments: value.staffAssignments.filter(
                        (_, rowIndex) => rowIndex !== index,
                      ),
                    })
                  }
                >
                  <Trash2 size={13} /> Hapus staf
                </Button>
              </div>
            </div>
          ))}
        </div>
        )}
      </section>

      <section className="border-t border-slate-100 p-5">
        {/* Plastik Roll: Jenis Roll (Single / Multi) -> Varian (2 kg, 1 kg, 500 gr, 200 gr) -> Jumlah & Berat */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Plastik Roll (Single / Multi &amp; Varian)
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Pilih jenis roll (Single atau Multi), lalu pilih varian (2 kg, 1 kg, 500 gr, atau 200 gr) untuk mengisi berat plastik roll (kg). Data tiap jenis &amp; varian otomatis tersimpan saat berpindah pilihan.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              disabled={
                activePlasticRollIndices.length >=
                  TAPIOCA_MAX_PLASTIC_ROLL_ROWS_PER_VARIANT ||
                value.plasticRollEntries.length >=
                  TAPIOCA_MAX_PLASTIC_ROLL_ENTRIES_TOTAL
              }
              onClick={addActivePlasticRollRow}
            >
              <Plus size={13} /> Tambah Baris
            </Button>
          </div>

          {/* Step 1: Pilih Jenis Roll (Single / Multi) */}
          <div className="mt-3.5 space-y-2.5">
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                1. Jenis Roll
              </span>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {tapiocaPlasticRollTypes.map((rollType) => {
                  const isFilled = value.plasticRollEntries.some(
                    (row) =>
                      row.rollType === rollType &&
                      (row.rollCount.trim() !== "" ||
                        row.kilograms.trim() !== ""),
                  );
                  const isSelected = activeRollType === rollType;
                  return (
                    <button
                      key={rollType}
                      type="button"
                      onClick={() => setActiveRollType(rollType)}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        isSelected
                          ? "border-brand-600 bg-brand-600 text-white shadow-2xs"
                          : isFilled
                            ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                            : "border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/50"
                      }`}
                    >
                      {isFilled && (
                        <CheckCircle2
                          size={13}
                          className={
                            isSelected ? "text-emerald-200" : "text-emerald-600"
                          }
                          aria-hidden="true"
                        />
                      )}
                      <span>{rollType}</span>
                      {isFilled && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-emerald-200/70 text-emerald-900"
                          }`}
                        >
                          Terisi
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2: Pilih Varian Plastik Roll (2 kg, 1 kg, 500 gr, 200 gr) */}
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                2. Varian Roll ({activeRollType})
              </span>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {tapiocaPlasticRollVariants.map((variant) => {
                  const isFilled = value.plasticRollEntries.some(
                    (row) =>
                      row.rollType === activeRollType &&
                      row.variant === variant &&
                      (row.rollCount.trim() !== "" ||
                        row.kilograms.trim() !== ""),
                  );
                  const isSelected = activeRollVariant === variant;
                  return (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => setActiveRollVariant(variant)}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        isSelected
                          ? "border-brand-600 bg-brand-600 text-white shadow-2xs"
                          : isFilled
                            ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                            : "border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/50"
                      }`}
                    >
                      {isFilled && (
                        <CheckCircle2
                          size={13}
                          className={
                            isSelected ? "text-emerald-200" : "text-emerald-600"
                          }
                          aria-hidden="true"
                        />
                      )}
                      <span>{variant}</span>
                      {isFilled && (
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-emerald-200/70 text-emerald-900"
                          }`}
                        >
                          Terisi
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Step 3: Input Berat Plastik Roll untuk pilihan aktif */}
          <div className="mt-3.5 rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Input Plastik Roll — {activeRollType} · {activeRollVariant}
              </span>
              <span className="tabular text-[11px] text-slate-500">
                {Math.max(1, activePlasticRollIndices.length)}/
                {TAPIOCA_MAX_PLASTIC_ROLL_ROWS_PER_VARIANT} baris
              </span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {(activePlasticRollIndices.length > 0
                ? activePlasticRollIndices.map(
                    (globalIdx) => value.plasticRollEntries[globalIdx],
                  )
                : [
                    {
                      rollType: activeRollType,
                      variant: activeRollVariant,
                      rollCount: "",
                      kilograms: "",
                    },
                  ]
              ).map((row, localIndex, arr) => (
                <div
                  key={`${activeRollType}-${activeRollVariant}-${localIndex}`}
                  className="flex items-end gap-1.5"
                >
                  <FieldLabel
                    label={
                      arr.length > 1
                        ? `Berat roll ${localIndex + 1} (kg)`
                        : "Berat plastik roll (kg)"
                    }
                    className="flex-1"
                  >
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.kilograms}
                      onChange={(event) =>
                        updateActivePlasticRollRow(
                          localIndex,
                          "kilograms",
                          event.target.value,
                        )
                      }
                      placeholder="0.00"
                      className={`${controlCompactClass} tabular min-h-9`}
                    />
                  </FieldLabel>
                  <Button
                    type="button"
                    variant="danger-outline"
                    size="xs"
                    disabled={
                      activePlasticRollIndices.length === 0 &&
                      !row.kilograms.trim()
                    }
                    onClick={() => removeActivePlasticRollRow(localIndex)}
                    className="min-h-9 shrink-0"
                    aria-label={`Hapus plastik roll ${activeRollType} ${activeRollVariant} baris ${localIndex + 1}`}
                  >
                    <Trash2 size={13} />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          {/* Legacy rows fallback (only shown when editing older reports without rollType/variant) */}
          {legacyPlasticRollIndices.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
              <p className="font-semibold">
                Catatan Plastik Roll Lama (belum ada jenis Single/Multi atau varian):
              </p>
              <div className="mt-2 space-y-2">
                {legacyPlasticRollIndices.map((globalIdx) => {
                  const row = value.plasticRollEntries[globalIdx];
                  return (
                    <div
                      key={globalIdx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-white px-2.5 py-1.5"
                    >
                      <span className="tabular">
                        {row.rollType || "Tanpa jenis"} ·{" "}
                        {row.variant || "Tanpa varian"}:{" "}
                        <strong>{row.rollCount || "0"} roll</strong> ·{" "}
                        <strong>{row.kilograms || "0"} kg</strong>
                      </span>
                      <Button
                        type="button"
                        variant="danger-outline"
                        size="xs"
                        onClick={() =>
                          updatePlasticRollEntries(
                            value.plasticRollEntries.filter(
                              (_, idx) => idx !== globalIdx,
                            ),
                          )
                        }
                      >
                        <Trash2 size={12} /> Hapus
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Ringkasan Total & Rincian per Jenis + Varian */}
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                Total Plastik Roll (Semua Jenis &amp; Varian):
              </span>
              <span className="tabular font-semibold">
                {countRollsInEntries(value.plasticRollEntries).toLocaleString(
                  "id-ID",
                )}{" "}
                roll ·{" "}
                {value.plasticRollKilograms
                  ? `${value.plasticRollKilograms} kg`
                  : "0 kg"}
              </span>
            </div>
            {tapiocaPlasticRollTypes.some((rt) =>
              tapiocaPlasticRollVariants.some((v) =>
                value.plasticRollEntries.some(
                  (row) =>
                    row.rollType === rt &&
                    row.variant === v &&
                    row.kilograms.trim() !== "",
                ),
              ),
            ) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {tapiocaPlasticRollTypes.map((rt) =>
                  tapiocaPlasticRollVariants.map((v) => {
                    const matching = value.plasticRollEntries.filter(
                      (row) =>
                        row.rollType === rt &&
                        row.variant === v &&
                        row.kilograms.trim() !== "",
                    );
                    if (matching.length === 0) return null;
                    const varRolls = countRollsInEntries(matching);
                    const varKg = sumDecimalInputs(
                      matching.map((r) => r.kilograms),
                    );
                    return (
                      <button
                        key={`${rt}-${v}`}
                        type="button"
                        onClick={() => {
                          setActiveRollType(rt);
                          setActiveRollVariant(v);
                        }}
                        className="tabular rounded-md border border-emerald-200 bg-white px-2 py-1 text-[11px] font-medium text-emerald-900 hover:border-brand-300"
                      >
                        <strong className="text-emerald-800">
                          {rt} · {v}:
                        </strong>{" "}
                        {varRolls.toLocaleString("id-ID")} roll · {varKg ?? 0} kg
                      </button>
                    );
                  }),
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      <section
        id="tapioka-sec-waste"
        className="scroll-mt-14 border-t border-slate-100"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
          <div>
            <h3 className="text-[15px] font-semibold text-slate-900">
              Catatan Waste per Mesin
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Hanya daun bekas dan PE lembar yang dirinci per mesin M1–M13.
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            disabled={value.wasteRecords.length >= 13}
            onClick={() => {
              const used = new Set(
                value.wasteRecords
                  .map((row) => row.machineNumber.trim())
                  .filter(Boolean),
              );
              let nextMachine = "";
              for (let m = 1; m <= 13; m += 1) {
                if (!used.has(String(m))) {
                  nextMachine = String(m);
                  break;
                }
              }
              onChange({
                ...value,
                wasteRecords: [
                  ...value.wasteRecords,
                  {
                    machineNumber: nextMachine,
                    usedLeavesKg: "",
                    peSheets: "",
                  },
                ],
              });
            }}
          >
            <Plus size={14} /> Tambah Mesin Waste
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-4 py-3">Mesin</th>
                <th className="px-4 py-3">Daun bekas (kg)</th>
                <th className="px-4 py-3">Waste PE (lembar)</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {value.wasteRecords.map((row, index) => (
                <tr key={index}>
                  <td className="px-4 py-2.5">
                    <select
                      value={row.machineNumber}
                      onChange={(event) =>
                        updateWaste(index, "machineNumber", event.target.value)
                      }
                      aria-label={`Mesin waste baris ${index + 1}`}
                      className={`${controlCompactClass} min-h-9 w-28`}
                    >
                      <option value="">Pilih</option>
                      {Array.from({ length: 13 }, (_, machineIndex) => {
                        const machineNumber = String(machineIndex + 1);
                        const alreadySelected = value.wasteRecords.some(
                          (other, otherIndex) =>
                            otherIndex !== index &&
                            other.machineNumber === machineNumber,
                        );
                        return (
                          <option
                            key={machineNumber}
                            value={machineNumber}
                            disabled={alreadySelected}
                          >
                            M{machineNumber}
                          </option>
                        );
                      })}
                    </select>
                  </td>
                  {(
                    [
                      ["usedLeavesKg", "Daun bekas kg"],
                      ["peSheets", "Waste PE lembar"],
                    ] as const
                  ).map(([field, label]) => (
                    <td key={field} className="px-4 py-2.5">
                      <input
                        type="number"
                        min="0"
                        step={field.endsWith("Kg") ? "0.01" : "1"}
                        value={row[field]}
                        onChange={(event) =>
                          updateWaste(index, field, event.target.value)
                        }
                        aria-label={`${label} mesin ${row.machineNumber || index + 1}`}
                        className={`${controlCompactClass} tabular min-h-9 w-36`}
                      />
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-right">
                    <Button
                      variant="danger-outline"
                      size="xs"
                      onClick={() =>
                        onChange({
                          ...value,
                          wasteRecords: value.wasteRecords.filter(
                            (_, rowIndex) => rowIndex !== index,
                          ),
                        })
                      }
                      aria-label={`Hapus waste baris ${index + 1}`}
                    >
                      <Trash2 size={13} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-4 border-t border-slate-100 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {(
            [
              ["rejectSheets", "Total reject (lembar)", "1"],
              ["wastePeKg", "Total waste PE (kg)", "0.01"],
              ["wasteCoverRollKg", "Total cover roll (kg)", "0.01"],
              ["wasteCardboardRollKg", "Total kardus roll (kg)", "0.01"],
            ] as const
          ).map(([field, label, step]) => (
            <FieldLabel key={field} label={label}>
              <input
                type="number"
                min="0"
                step={step}
                value={value.wasteTotals[field]}
                onChange={(event) =>
                  updateWasteTotal(field, event.target.value)
                }
                className={`${controlBaseClass} tabular min-h-10`}
              />
            </FieldLabel>
          ))}
        </div>
      </section>

      <section
        id="tapioka-sec-hasil"
        className="scroll-mt-14 border-t border-slate-100"
      >
        <div className="px-5 py-4">
          <h3 className="text-[15px] font-semibold text-slate-900">
            Hasil Produksi
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Catat jumlah produk dalam satuan zak.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-sm">
            <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Varian produk</th>
                <th className="px-5 py-3">Quantity (zak)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {value.products.map((row, index) => (
                <tr key={row.productType}>
                  <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                    {row.productType}
                  </th>
                  <td className="px-5 py-2.5">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={row.sacks}
                      onChange={(event) =>
                        updateProduct(index, event.target.value)
                      }
                      aria-label={`${row.productType} quantity zak`}
                      className={`${controlCompactClass} tabular min-h-9`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section
        id="tapioka-sec-kanji-perbaikan"
        className="scroll-mt-14 border-t border-slate-100"
      >
        <div className="px-5 py-4">
          <h3 className="text-[15px] font-semibold text-slate-900">
            Total Hasil Kanji Perbaikan
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Mengikuti varian produksi yang dipilih di atas. Kosongkan jika tidak ada kanji perbaikan pada hari ini.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-sm">
            <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Varian produk</th>
                <th className="px-5 py-3">Total hasil kanji perbaikan (zak)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {value.selectedProductTypes.length === 0 ? (
                <tr>
                  <td colSpan={2} className="px-5 py-4 text-xs text-slate-500">
                    Pilih minimal satu varian produksi di bagian atas untuk mengisi total hasil kanji perbaikan.
                  </td>
                </tr>
              ) : (
                value.selectedProductTypes.map((productType) => {
                  const currentVal =
                    value.kanjiReworkProducts.find(
                      (row) => row.productType === productType,
                    )?.totalResult ?? "";
                  return (
                    <tr key={productType}>
                      <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                        {productType}
                      </th>
                      <td className="px-5 py-2.5">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0"
                          value={currentVal}
                          onChange={(event) =>
                            updateKanjiRework(productType, event.target.value)
                          }
                          aria-label={`Total hasil kanji perbaikan ${productType} (zak)`}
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
            Bahan Baku Terpakai per Varian Tapioka
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Pilih varian Tapioka (1 kg, 2 kg, 200 gr, atau 500 gr) lalu isi jumlah bahan baku dalam zak. Quantity (kg) otomatis dihitung: 1 zak = {TAPIOCA_RAW_MATERIAL_KG_PER_SACK} kg.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {tapiocaProductTypes.map((productType) => {
              const rows = value.rawMaterialsByVariant[productType] ?? [];
              const isFilled = rows.some(
                (row) => row.kilograms.trim() !== "" || row.sacks.trim() !== "",
              );
              const isSelected = effectiveMaterialVariant === productType;
              const shortName = productType.replace("Tepung Tapioka ", "");
              return (
                <button
                  key={productType}
                  type="button"
                  onClick={() => setActiveMaterialVariant(productType)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isSelected
                      ? "border-brand-600 bg-brand-600 text-white shadow-2xs"
                      : isFilled
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                        : "border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/50"
                  }`}
                >
                  {isFilled && (
                    <CheckCircle2
                      size={13}
                      className={isSelected ? "text-emerald-200" : "text-emerald-600"}
                      aria-hidden="true"
                    />
                  )}
                  <span>Tapioka {shortName}</span>
                  {isFilled && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                        isSelected
                          ? "bg-white/20 text-white"
                          : "bg-emerald-200/70 text-emerald-900"
                      }`}
                    >
                      Terisi
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-sm">
            <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">
                  Bahan baku — {effectiveMaterialVariant}
                </th>
                <th className="px-5 py-3">Quantity (zak / karung)</th>
                <th className="px-5 py-3">
                  Quantity (kg) · Otomatis ({TAPIOCA_RAW_MATERIAL_KG_PER_SACK} kg/zak)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(value.rawMaterialsByVariant[effectiveMaterialVariant] ?? []).map(
                (row, index) => (
                  <tr key={`${effectiveMaterialVariant}-${row.materialType}`}>
                    <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                      {row.materialType}
                    </th>
                    <td className="px-5 py-2.5">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0"
                        value={row.sacks}
                        onChange={(event) =>
                          updateMaterialSacksForVariant(
                            effectiveMaterialVariant,
                            index,
                            event.target.value,
                          )
                        }
                        aria-label={`${effectiveMaterialVariant} ${row.materialType} quantity zak`}
                        className={`${controlCompactClass} tabular min-h-9`}
                      />
                    </td>
                    <td className="px-5 py-2.5">
                      <input
                        type="number"
                        readOnly
                        tabIndex={-1}
                        placeholder="Otomatis"
                        value={row.kilograms}
                        aria-label={`${effectiveMaterialVariant} ${row.materialType} quantity kilogram otomatis`}
                        className={`${controlCompactClass} tabular min-h-9 cursor-default bg-slate-50 font-medium text-slate-700`}
                      />
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800">
              Total Bahan Baku (Semua Varian):
            </span>
            <div className="flex flex-wrap gap-3">
              {value.rawMaterials.map((row) => (
                <span key={row.materialType} className="tabular">
                  <strong>{row.materialType}:</strong>{" "}
                  {row.kilograms ? `${row.kilograms} kg` : "0 kg"} ·{" "}
                  {row.sacks ? `${row.sacks} karung` : "0 karung"}
                </span>
              ))}
            </div>
          </div>
          {tapiocaProductTypes.some((pt) =>
            (value.rawMaterialsByVariant[pt] ?? []).some(
              (r) => r.kilograms.trim() !== "" || r.sacks.trim() !== "",
            ),
          ) && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tapiocaProductTypes.map((pt) => {
                const rows = value.rawMaterialsByVariant[pt] ?? [];
                const filledParts = rows
                  .filter(
                    (r) => r.kilograms.trim() !== "" || r.sacks.trim() !== "",
                  )
                  .map(
                    (r) =>
                      `${r.materialType} ${r.kilograms || "0"} kg / ${r.sacks || "0"} krg`,
                  );
                if (filledParts.length === 0) return null;
                return (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => setActiveMaterialVariant(pt)}
                    className="rounded-md border border-emerald-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:border-brand-300"
                  >
                    <strong className="text-emerald-800">
                      {pt.replace("Tepung Tapioka ", "")}:
                    </strong>{" "}
                    {filledParts.join(" · ")}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
