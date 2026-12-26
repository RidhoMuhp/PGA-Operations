"use client";

import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, Plus, Trash2, Users } from "lucide-react";
import { parseMachineNumberFromLabel } from "@/lib/attendance";
import {
  tapiocaCounterProductTypes,
  tapiocaProductTypes,
  tapiocaRawMaterialTypes,
  tapiocaStaffTaskOptions,
  type TapiocaProductType,
  type TapiocaProductionFormValues,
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
  reportDate,
  ready = true,
}: {
  value: TapiocaProductionFormValues;
  onChange: (value: TapiocaProductionFormValues) => void;
  attendanceByRole: Record<AttendanceRole, AttendedEmployeeOption[]>;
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

  const [activeMaterialVariant, setActiveMaterialVariant] =
    useState<TapiocaProductType>(
      () => value.selectedProductTypes[0] ?? tapiocaProductTypes[0],
    );

  const effectiveMaterialVariant: TapiocaProductType =
    value.rawMaterialsByVariant[activeMaterialVariant]
      ? activeMaterialVariant
      : tapiocaProductTypes[0];

  const updateMaterialForVariant = (
    productType: TapiocaProductType,
    index: number,
    field: "kilograms" | "sacks",
    nextValue: string,
  ) => {
    const nextByVariant: TapiocaProductionFormValues["rawMaterialsByVariant"] = {
      ...value.rawMaterialsByVariant,
      [productType]: value.rawMaterialsByVariant[productType].map(
        (row, rowIndex) =>
          rowIndex === index ? { ...row, [field]: nextValue } : row,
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

  const combinedTaskAttended = (() => {
    const merged = new Map<string, AttendedEmployeeOption>();
    for (const emp of [
      ...attendanceByRole.packing,
      ...attendanceByRole.tumpah,
      ...attendanceByRole.pallet_output,
      ...attendanceByRole.pallet_material,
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
    const existingNames = new Set(
      nonEmptyRows.map((row) => row.name.trim().toLocaleLowerCase()),
    );
    const incoming: {
      name: string;
      task: "packing" | "tumpah" | "pallet_output" | "pallet_material";
      workMachine?: string | null;
    }[] = [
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
      ...attendanceByRole.pallet_material.map((emp) => ({
        name: emp.name,
        task: "pallet_material" as const,
        workMachine: emp.workMachine,
      })),
      ...attendanceByRole.production_staff.map((emp) => ({
        name: emp.name,
        task: "packing" as const,
        workMachine: emp.workMachine,
      })),
    ];
    const newRows = incoming
      .filter(({ name }) => {
        const key = name.toLocaleLowerCase();
        if (existingNames.has(key)) return false;
        existingNames.add(key);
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
      staffAssignments: [...nonEmptyRows, ...newRows].slice(0, 100),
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
  const filledTechniciansCount = value.technicianNames.filter((n) => n.trim()).length;
  const filledStaffRows = value.staffAssignments.filter((row) => row.name.trim());
  const totalTeamCount =
    filledOperatorsCount + filledTechniciansCount + filledStaffRows.length;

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

  const updateConveyorEntries = (
    nextEntries: TapiocaProductionFormValues["conveyorEntries"],
  ) => {
    const safeEntries =
      nextEntries.length > 0 ? nextEntries : [{ counter: "", difference: "" }];
    const totalCounter = sumIntInputs(safeEntries.map((row) => row.counter));
    const totalDiff = sumIntInputs(safeEntries.map((row) => row.difference));
    onChange({
      ...value,
      conveyorEntries: safeEntries,
      conveyorCounter: totalCounter === null ? "" : String(totalCounter),
      counterDifference: totalDiff === null ? "" : String(totalDiff),
    });
  };

  const updatePlasticRollEntries = (
    nextEntries: TapiocaProductionFormValues["plasticRollEntries"],
  ) => {
    const safeEntries =
      nextEntries.length > 0 ? nextEntries : [{ rollCount: "", kilograms: "" }];
    const totalRolls = sumIntInputs(safeEntries.map((row) => row.rollCount));
    const totalKg = sumDecimalInputs(safeEntries.map((row) => row.kilograms));
    onChange({
      ...value,
      plasticRollEntries: safeEntries,
      plasticRollCount: totalRolls === null ? "" : String(totalRolls),
      plasticRollKilograms: totalKg === null ? "" : String(totalKg),
    });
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
              Operator, Teknisi, dan Counter Mesin
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Tambahkan semua operator dan teknisi. Counter dicatat per varian dan mesin M1–M13.
            </p>
          </div>
        </div>
        {compactTeam ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-3 text-xs text-emerald-950">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>
                Operator mesin: <strong>{filledOperatorsCount}</strong>
              </span>
              <span>
                Teknisi: <strong>{filledTechniciansCount}</strong>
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
              Edit Operator &amp; Teknisi
            </Button>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {renderNames("operatorNames", "Operator mesin", "machine_operator")}
            {renderNames("technicianNames", "Teknisi", "technician")}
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
                className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr_auto]"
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
                <FieldLabel label="Counter">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={row.counter}
                    onChange={(event) =>
                      updateCounter(index, "counter", event.target.value)
                    }
                    className={`${controlCompactClass} tabular min-h-9`}
                  />
                </FieldLabel>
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
          pallet hasil,{" "}
          <strong className="tabular text-slate-700">
            {ready ? attendanceByRole.pallet_material.length : "—"}
          </strong>{" "}
          pallet bahan baku hadir.{" "}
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
                  value={row.name}
                  onChange={(nextName) => updateStaff(index, "name", nextName)}
                  attendedEmployees={
                    row.task === "packing" && attendanceByRole.packing.length > 0
                      ? attendanceByRole.packing
                      : row.task === "tumpah" && attendanceByRole.tumpah.length > 0
                        ? attendanceByRole.tumpah
                        : row.task === "pallet_output" &&
                            attendanceByRole.pallet_output.length > 0
                          ? attendanceByRole.pallet_output
                          : row.task === "pallet_material" &&
                              attendanceByRole.pallet_material.length > 0
                            ? attendanceByRole.pallet_material
                            : combinedTaskAttended
                  }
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

      <section className="grid gap-4 border-t border-slate-100 p-5 lg:grid-cols-2">
        {/* Counter Conveyor (multi-row manual) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Counter Conveyor
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Klik Tambah Baris jika ada lebih dari satu pencatatan counter conveyor.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              disabled={value.conveyorEntries.length >= 20}
              onClick={() =>
                updateConveyorEntries([
                  ...value.conveyorEntries,
                  { counter: "", difference: "" },
                ])
              }
            >
              <Plus size={13} /> Tambah Baris
            </Button>
          </div>

          <div className="mt-3 space-y-2.5">
            {value.conveyorEntries.map((row, index) => (
              <div
                key={index}
                className="grid gap-2.5 sm:grid-cols-[1fr_auto]"
              >
                <FieldLabel
                  label={
                    value.conveyorEntries.length > 1
                      ? `Counter conveyor ${index + 1}`
                      : "Counter conveyor"
                  }
                >
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={row.counter}
                    onChange={(event) =>
                      updateConveyorEntries(
                        value.conveyorEntries.map((item, idx) =>
                          idx === index
                            ? { ...item, counter: event.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="0"
                    className={`${controlCompactClass} tabular min-h-9`}
                  />
                </FieldLabel>
                <Button
                  type="button"
                  variant="danger-outline"
                  size="xs"
                  disabled={value.conveyorEntries.length <= 1}
                  onClick={() =>
                    updateConveyorEntries(
                      value.conveyorEntries.filter((_, idx) => idx !== index),
                    )
                  }
                  className="self-end min-h-9"
                  aria-label={`Hapus counter conveyor baris ${index + 1}`}
                >
                  <Trash2 size={13} />
                </Button>
              </div>
            ))}
          </div>
        </div>

        {/* Plastik Roll: Jumlah Roll & Berat Kg (multi-row manual) */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900">
                Plastik Roll (Jumlah &amp; Berat)
              </h4>
              <p className="mt-0.5 text-xs text-slate-500">
                Klik Tambah Baris Roll jika ada lebih dari satu pencatatan plastik roll.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="xs"
              disabled={value.plasticRollEntries.length >= 20}
              onClick={() =>
                updatePlasticRollEntries([
                  ...value.plasticRollEntries,
                  { rollCount: "", kilograms: "" },
                ])
              }
            >
              <Plus size={13} /> Tambah Baris Roll
            </Button>
          </div>

          <div className="mt-3 space-y-2.5">
            {value.plasticRollEntries.map((row, index) => (
              <div
                key={index}
                className="grid gap-2.5 sm:grid-cols-[1fr_1fr_auto]"
              >
                <FieldLabel
                  label={
                    value.plasticRollEntries.length > 1
                      ? `Jumlah roll ${index + 1} (roll)`
                      : "Jumlah roll plastik (roll)"
                  }
                >
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={row.rollCount}
                    onChange={(event) =>
                      updatePlasticRollEntries(
                        value.plasticRollEntries.map((item, idx) =>
                          idx === index
                            ? { ...item, rollCount: event.target.value }
                            : item,
                        ),
                      )
                    }
                    placeholder="0"
                    className={`${controlCompactClass} tabular min-h-9`}
                  />
                </FieldLabel>
                <FieldLabel
                  label={
                    value.plasticRollEntries.length > 1
                      ? `Berat roll ${index + 1} (kg)`
                      : "Berat plastik roll (kg)"
                  }
                >
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={row.kilograms}
                    onChange={(event) =>
                      updatePlasticRollEntries(
                        value.plasticRollEntries.map((item, idx) =>
                          idx === index
                            ? { ...item, kilograms: event.target.value }
                            : item,
                        ),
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
                  disabled={value.plasticRollEntries.length <= 1}
                  onClick={() =>
                    updatePlasticRollEntries(
                      value.plasticRollEntries.filter(
                        (_, idx) => idx !== index,
                      ),
                    )
                  }
                  className="self-end min-h-9"
                  aria-label={`Hapus plastik roll baris ${index + 1}`}
                >
                  <Trash2 size={13} />
                </Button>
              </div>
            ))}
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

      <section className="border-t border-slate-100">
        <div className="px-5 py-4">
          <h3 className="text-[15px] font-semibold text-slate-900">
            Bahan Baku Terpakai per Varian Tapioka
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Pilih varian Tapioka (1 kg, 2 kg, 200 gr, atau 500 gr), isi pemakaian Tapioka &amp; Tereos dalam kg dan karung, lalu pilih varian lain bila perlu diisi juga.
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
                <th className="px-5 py-3">Quantity (kg)</th>
                <th className="px-5 py-3">Quantity (karung)</th>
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
                        step="0.01"
                        value={row.kilograms}
                        onChange={(event) =>
                          updateMaterialForVariant(
                            effectiveMaterialVariant,
                            index,
                            "kilograms",
                            event.target.value,
                          )
                        }
                        aria-label={`${effectiveMaterialVariant} ${row.materialType} quantity kilogram`}
                        className={`${controlCompactClass} tabular min-h-9`}
                      />
                    </td>
                    <td className="px-5 py-2.5">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={row.sacks}
                        onChange={(event) =>
                          updateMaterialForVariant(
                            effectiveMaterialVariant,
                            index,
                            "sacks",
                            event.target.value,
                          )
                        }
                        aria-label={`${effectiveMaterialVariant} ${row.materialType} quantity karung`}
                        className={`${controlCompactClass} tabular min-h-9`}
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
