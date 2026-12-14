"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getReporterNameForRole } from "@/lib/authRoles";
import { useUnsavedChangesWarning } from "@/lib/useUnsavedChangesWarning";
import {
  Alert,
  Button,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
  PageHeader,
} from "@/components/ui";
import {
  getLocalDateString,
  isTapiocaProductionTypeId,
  ProductionType,
} from "@/data/mockOperations";
import AttendanceNameInput from "@/components/operations/AttendanceNameInput";
import ProductionLineIcon from "@/components/operations/ProductionLineIcon";
import type { OperationsReport } from "@/types/operations";
import {
  maizenaProductTypes,
  maizenaRawMaterialTypes,
} from "@/types/maizenaProduction";
import {
  saguProductTypes,
  saguRawMaterialTypes,
} from "@/types/saguProduction";
import {
  createTapiocaProductionFormValues,
  tapiocaProductTypes,
  type TapiocaProduction,
  type TapiocaProductionFormValues,
  type TapiocaProductType,
} from "@/types/tapiocaProduction";
import TapiocaProductionFields from "@/components/operations/TapiocaProductionFields";
import type { AttendanceRole } from "@/types/operations";

type MaizenaFormValues = {
  operatorName: string;
  technicianName: string;
  machineCounters: {
    machineNumber: string;
    counter: string;
  }[];
  productionStaffNames: string[];
  maizenaRoll: string;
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
  }[];
  productionStaffNames: string[];
  rollCounts: string[];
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

function pickNextMachineNumber(
  existingNumbers: readonly string[],
  max = 12,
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
}: {
  type: ProductionType;
  initialReport?: OperationsReport;
  onCancel?: () => void;
  onSaved?: () => void;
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
    }));
    return {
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
        return {
          materialType,
          kilograms:
            material?.kilograms === null || material?.kilograms === undefined
              ? ""
              : String(material.kilograms),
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
          }))
        : [{ machineNumber: "", counter: "" }],
      productionStaffNames: saved?.productionStaffNames.length
        ? [...saved.productionStaffNames]
        : [""],
      rollCounts: saved?.rollCounts.length
        ? saved.rollCounts.map(String)
        : [""],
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
        return {
          materialType,
          kilograms:
            material?.kilograms === null || material?.kilograms === undefined
              ? ""
              : String(material.kilograms),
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
  const updateTapiocaProductSelection = (
    productType: TapiocaProductType,
    isSelected: boolean,
  ) => {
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
      };
    });
  };
  const attendanceByRole = useMemo(() => {
    const presentByRole: Record<
      AttendanceRole,
      Map<string, { id: string; name: string }>
    > = {
      machine_operator: new Map(),
      technician: new Map(),
      production_staff: new Map(),
    };

    const isTapioca = isTapiocaProductionTypeId(type.id);
    if (type.id === "maizena-rk" || type.id === "sagu" || isTapioca) {
      for (const record of data.attendance) {
        const matchesLine = isTapioca
          ? isTapiocaProductionTypeId(record.productionTypeId)
          : record.productionTypeId === type.id;
        if (
          record.workDate !== reportDate ||
          !matchesLine ||
          !record.attendanceRole
        ) {
          continue;
        }
        const employee = data.employees.find((item) => item.id === record.employeeId);
        if (employee) {
          presentByRole[record.attendanceRole].set(employee.id, {
            id: employee.id,
            name: employee.name,
          });
        }
      }
    }

    return {
      machine_operator: Array.from(presentByRole.machine_operator.values()).sort(
        (a, b) => a.name.localeCompare(b.name),
      ),
      technician: Array.from(presentByRole.technician.values()).sort((a, b) =>
        a.name.localeCompare(b.name),
      ),
      production_staff: Array.from(presentByRole.production_staff.values()).sort(
        (a, b) => a.name.localeCompare(b.name),
      ),
    };
  }, [data.attendance, data.employees, reportDate, type.id]);
  const totalAttendedTeamCount =
    attendanceByRole.machine_operator.length +
    attendanceByRole.technician.length +
    attendanceByRole.production_staff.length;

  const mergeUniqueNames = (existing: string[], incoming: string[]) => {
    const cleaned = existing.map((name) => name.trim()).filter(Boolean);
    const seen = new Set(cleaned.map((name) => name.toLocaleLowerCase()));
    const additions = incoming.filter(
      (name) => !seen.has(name.toLocaleLowerCase()),
    );
    const merged = [...cleaned, ...additions];
    return merged.length > 0 ? merged : [""];
  };

  const fillAllTeamFromAttendance = () => {
    const operators = attendanceByRole.machine_operator.map((e) => e.name);
    const technicians = attendanceByRole.technician.map((e) => e.name);
    const staff = attendanceByRole.production_staff.map((e) => e.name);

    if (type.id === "sagu") {
      setSagu((current) => ({
        ...current,
        operatorNames: mergeUniqueNames(current.operatorNames, operators),
        technicianNames: mergeUniqueNames(current.technicianNames, technicians),
        productionStaffNames: mergeUniqueNames(
          current.productionStaffNames,
          staff,
        ),
      }));
      return;
    }

    if (type.id === "maizena-rk") {
      setMaizena((current) => ({
        ...current,
        operatorName: current.operatorName.trim() || operators[0] || "",
        technicianName: current.technicianName.trim() || technicians[0] || "",
        productionStaffNames: mergeUniqueNames(
          current.productionStaffNames,
          staff,
        ),
      }));
      return;
    }

    if (type.id.startsWith("tapioka-")) {
      setTapioca((current) => {
        const cleanedAssignments = current.staffAssignments.filter(
          (row) => row.name.trim() !== "",
        );
        const existingStaffNames = new Set(
          cleanedAssignments.map((row) =>
            row.name.trim().toLocaleLowerCase(),
          ),
        );
        const newAssignments = staff
          .filter((name) => !existingStaffNames.has(name.toLocaleLowerCase()))
          .map((name) => ({
            name,
            task: "packing" as const,
            machineNumber: "",
            sewingMachineNumber: "",
            color: "",
          }));
        const nextAssignments = [...cleanedAssignments, ...newAssignments];
        return {
          ...current,
          operatorNames: mergeUniqueNames(current.operatorNames, operators),
          technicianNames: mergeUniqueNames(
            current.technicianNames,
            technicians,
          ),
          staffAssignments:
            nextAssignments.length > 0
              ? nextAssignments
              : current.staffAssignments,
        };
      });
    }
  };

  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useUnsavedChangesWarning(dirty && !saving);

  const updateMaizenaField = (
    field: "operatorName" | "technicianName" | "maizenaRoll",
    value: string,
  ) => {
    setMaizena((current) => ({ ...current, [field]: value }));
  };

  const updateMaizenaCounter = (
    index: number,
    field: "machineNumber" | "counter",
    value: string,
  ) => {
    setMaizena((current) => ({
      ...current,
      machineCounters: current.machineCounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: value } : row,
      ),
    }));
  };

  const addMaizenaCounter = () => {
    setDirty(true);
    setMaizena((current) =>
      current.machineCounters.length >= 12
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

  const updateMaizenaStaff = (index: number, value: string) => {
    setMaizena((current) => ({
      ...current,
      productionStaffNames: current.productionStaffNames.map((name, staffIndex) =>
        staffIndex === index ? value : name,
      ),
    }));
  };

  const addMaizenaStaff = () => {
    setMaizena((current) => ({
      ...current,
      productionStaffNames: [...current.productionStaffNames, ""],
    }));
  };

  const addAttendedMaizenaStaff = () => {
    const presentNames = attendanceByRole.production_staff.map((employee) => employee.name);
    setMaizena((current) => {
      const currentNames = current.productionStaffNames
        .map((name) => name.trim())
        .filter(Boolean);
      const existingNames = new Set(currentNames.map((name) => name.toLocaleLowerCase()));
      const newNames = presentNames.filter(
        (name) => !existingNames.has(name.toLocaleLowerCase()),
      );
      return {
        ...current,
        productionStaffNames: [...currentNames, ...newNames],
      };
    });
  };

  const removeMaizenaStaff = (index: number) => {
    setMaizena((current) => ({
      ...current,
      productionStaffNames: current.productionStaffNames.filter(
        (_, staffIndex) => staffIndex !== index,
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

  const updateMaizenaMaterial = (
    index: number,
    field: "kilograms" | "sacks",
    value: string,
  ) => {
    setMaizena((current) => ({
      ...current,
      rawMaterials: current.rawMaterials.map((material, materialIndex) =>
        materialIndex === index ? { ...material, [field]: value } : material,
      ),
    }));
  };

  const updateSaguName = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    index: number,
    value: string,
  ) => {
    setSagu((current) => ({
      ...current,
      [field]: current[field].map((name, rowIndex) =>
        rowIndex === index ? value : name,
      ),
    }));
  };

  const addSaguName = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
  ) => {
    setSagu((current) => ({
      ...current,
      [field]: [...current[field], ""],
    }));
  };

  const removeSaguName = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    index: number,
  ) => {
    setSagu((current) => ({
      ...current,
      [field]: current[field].filter((_, rowIndex) => rowIndex !== index),
    }));
  };

  const addAttendedSaguNames = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    role: AttendanceRole,
  ) => {
    const presentNames = attendanceByRole[role].map((employee) => employee.name);
    setSagu((current) => {
      const currentNames = current[field].map((name) => name.trim()).filter(Boolean);
      const existingNames = new Set(
        currentNames.map((name) => name.toLocaleLowerCase()),
      );
      const newNames = presentNames.filter(
        (name) => !existingNames.has(name.toLocaleLowerCase()),
      );
      return { ...current, [field]: [...currentNames, ...newNames] };
    });
  };

  const updateSaguCounter = (
    index: number,
    field: "machineNumber" | "counter",
    value: string,
  ) => {
    setSagu((current) => ({
      ...current,
      machineCounters: current.machineCounters.map((row, rowIndex) =>
        rowIndex === index ? { ...row, [field]: value } : row,
      ),
    }));
  };

  const updateSaguRoll = (index: number, value: string) => {
    setSagu((current) => ({
      ...current,
      rollCounts: current.rollCounts.map((count, rowIndex) =>
        rowIndex === index ? value : count,
      ),
    }));
  };

  const addSaguRoll = () => {
    setSagu((current) =>
      current.rollCounts.length >= 5
        ? current
        : { ...current, rollCounts: [...current.rollCounts, ""] },
    );
  };

  const removeSaguRoll = (index: number) => {
    setSagu((current) => ({
      ...current,
      rollCounts: current.rollCounts.filter((_, rowIndex) => rowIndex !== index),
    }));
  };

  const addSaguCounter = () => {
    setDirty(true);
    setSagu((current) =>
      current.machineCounters.length >= 12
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

  const updateSaguMaterial = (
    index: number,
    field: "kilograms" | "sacks",
    value: string,
  ) => {
    setSagu((current) => ({
      ...current,
      rawMaterials: current.rawMaterials.map((material, materialIndex) =>
        materialIndex === index ? { ...material, [field]: value } : material,
      ),
    }));
  };

  const save = async (status: "draft" | "submitted") => {
    if (!reportDate) {
      setError("Tanggal laporan wajib diisi.");
      return;
    }
    if (
      type.id.startsWith("tapioka-") &&
      tapioca.selectedProductTypes.length === 0
    ) {
      setError(
        "Pilih minimal satu varian produksi Tapioka sebelum menyimpan laporan.",
      );
      return;
    }

    let maizenaProduction: OperationsReport["maizenaProduction"];
    if (type.id === "maizena-rk") {
      const maizenaRoll = parseAmount(maizena.maizenaRoll, true);
      const machineCounters = maizena.machineCounters
        .filter((row) => row.machineNumber !== "" || row.counter.trim() !== "")
        .map((row) => ({
          machineNumber: row.machineNumber ? Number(row.machineNumber) : null,
          counter: parseAmount(row.counter, true),
        }));
      const products = maizena.products.map((product) => ({
        productType: product.productType,
        kilograms: parseAmount(product.kilograms, false),
        dus: parseAmount(product.dus, true),
      }));
      const rawMaterials = maizena.rawMaterials.map((material) => ({
        materialType: material.materialType,
        kilograms: parseAmount(material.kilograms, false),
        sacks: parseAmount(material.sacks, true),
      }));

      if (
        maizenaRoll === undefined ||
        machineCounters.some(
          (row) =>
            row.counter === undefined ||
            (row.machineNumber !== null &&
              (!Number.isInteger(row.machineNumber) ||
                row.machineNumber < 1 ||
                row.machineNumber > 12)),
        ) ||
        products.some(
          (product) => product.kilograms === undefined || product.dus === undefined,
        ) ||
        rawMaterials.some(
          (material) =>
            material.kilograms === undefined || material.sacks === undefined,
        )
      ) {
        setError("Pastikan counter, roll, quantity kg, dus, dan karung berisi angka yang valid.");
        return;
      }

      const selectedMachines = machineCounters
        .map((row) => row.machineNumber)
        .filter((machineNumber): machineNumber is number => machineNumber !== null);
      if (new Set(selectedMachines).size !== selectedMachines.length) {
        setError("Mesin yang sama tidak boleh dipilih lebih dari satu kali.");
        return;
      }

      const productionStaffNames = maizena.productionStaffNames
        .map((name) => name.trim())
        .filter(Boolean);

      maizenaProduction = {
        operatorName: maizena.operatorName.trim(),
        technicianName: maizena.technicianName.trim(),
        machineCounters: machineCounters.map((row) => ({
          machineNumber: row.machineNumber,
          counter: row.counter ?? null,
        })),
        productionStaffNames,
        maizenaRoll,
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

      if (
        status === "submitted" &&
        (!maizenaProduction.operatorName ||
          !maizenaProduction.technicianName ||
          !maizenaProduction.machineCounters.length ||
          maizenaProduction.machineCounters.some(
            (row) => row.machineNumber === null || row.counter === null,
          ) ||
          !maizenaProduction.productionStaffNames.length ||
          maizenaProduction.maizenaRoll === null ||
          !maizenaProduction.products.some(
            (product) =>
              (product.kilograms ?? 0) > 0 || (product.dus ?? 0) > 0,
          ) ||
          !maizenaProduction.rawMaterials.some(
            (material) =>
              (material.kilograms ?? 0) > 0 || (material.sacks ?? 0) > 0,
          ))
      ) {
        setError(
          "Untuk submit, isi operator, teknisi, minimal satu staf produksi dan counter mesin, roll, minimal satu quantity hasil produksi, serta minimal satu quantity bahan baku.",
        );
        return;
      }
    }

    let saguProduction: OperationsReport["saguProduction"];
    if (type.id === "sagu") {
      const rollCounts = sagu.rollCounts
        .filter((count) => count.trim() !== "")
        .map((count) => parseAmount(count, true));
      const validRollCounts = rollCounts.filter(
        (count): count is number => typeof count === "number",
      );
      const totalRollCount = validRollCounts.reduce(
        (total, count) => total + count,
        0,
      );
      const machineCounters = sagu.machineCounters
        .filter((row) => row.machineNumber !== "" || row.counter.trim() !== "")
        .map((row) => ({
          machineNumber: row.machineNumber ? Number(row.machineNumber) : null,
          counter: parseAmount(row.counter, true),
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

      if (
        rollCounts.some((count) => count === undefined || count === null) ||
        !Number.isSafeInteger(totalRollCount) ||
        machineCounters.some(
          (row) =>
            row.counter === undefined ||
            (row.machineNumber !== null &&
              (!Number.isInteger(row.machineNumber) ||
                row.machineNumber < 1 ||
                row.machineNumber > 12)),
        ) ||
        products.some((product) => product.dus === undefined) ||
        rawMaterials.some(
          (material) =>
            material.kilograms === undefined || material.sacks === undefined,
        )
      ) {
        setError("Pastikan counter, roll, quantity dus, kg, dan karung berisi angka yang valid.");
        return;
      }

      const selectedMachines = machineCounters
        .map((row) => row.machineNumber)
        .filter((machineNumber): machineNumber is number => machineNumber !== null);
      if (new Set(selectedMachines).size !== selectedMachines.length) {
        setError("Mesin yang sama tidak boleh dipilih lebih dari satu kali.");
        return;
      }

      saguProduction = {
        operatorNames: sagu.operatorNames.map((name) => name.trim()).filter(Boolean),
        technicianNames: sagu.technicianNames.map((name) => name.trim()).filter(Boolean),
        machineCounters: machineCounters.map((row) => ({
          machineNumber: row.machineNumber,
          counter: row.counter ?? null,
        })),
        productionStaffNames: sagu.productionStaffNames
          .map((name) => name.trim())
          .filter(Boolean),
        rollCounts: validRollCounts,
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

      if (
        status === "submitted" &&
        (!saguProduction.operatorNames.length ||
          !saguProduction.technicianNames.length ||
          !saguProduction.machineCounters.length ||
          saguProduction.machineCounters.some(
            (row) => row.machineNumber === null || row.counter === null,
          ) ||
          !saguProduction.productionStaffNames.length ||
          !saguProduction.rollCounts.length ||
          !saguProduction.responsibleName ||
          !saguProduction.products.some((product) => (product.dus ?? 0) > 0) ||
          !saguProduction.rawMaterials.some(
            (material) =>
              (material.kilograms ?? 0) > 0 || (material.sacks ?? 0) > 0,
          ))
      ) {
        setError(
          "Untuk submit, isi operator, teknisi, staf produksi, counter mesin, roll, penanggung jawab, minimal satu quantity hasil produksi, dan minimal satu quantity bahan baku.",
        );
        return;
      }
    }

    let tapiocaProduction: TapiocaProduction | undefined;
    if (type.id.startsWith("tapioka-")) {
      const machineCounters = tapioca.machineCounters
        .filter((row) => row.machineNumber !== "" || row.counter.trim() !== "")
        .map((row) => ({
          productType: row.productType,
          machineNumber: row.machineNumber ? Number(row.machineNumber) : null,
          counter: parseAmount(row.counter, true),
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
          machineNumber: parseAmount(row.machineNumber, true),
          sewingMachineNumber: parseAmount(row.sewingMachineNumber, true),
          color: row.color.trim() || null,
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
      const products = tapioca.products.map((row) => ({
        productType: row.productType,
        sacks: parseAmount(row.sacks, true),
      }));
      const rawMaterials = tapioca.rawMaterials.map((row) => ({
        materialType: row.materialType,
        kilograms: parseAmount(row.kilograms, false),
        sacks: parseAmount(row.sacks, true),
      }));
      const conveyorCounter = parseAmount(tapioca.conveyorCounter, true);
      const counterDifference = parseSignedAmount(tapioca.counterDifference, true);
      const plasticRollKilograms = parseAmount(
        tapioca.plasticRollKilograms,
        false,
      );

      if (
        machineCounters.some(
          (row) =>
            row.counter === undefined ||
            (row.machineNumber !== null &&
              (!Number.isSafeInteger(row.machineNumber) ||
                row.machineNumber < 1 ||
                row.machineNumber > 12)),
        ) ||
        staffAssignments.some(
          (row) =>
            row.machineNumber === undefined ||
            row.sewingMachineNumber === undefined ||
            (row.machineNumber !== null &&
              (row.machineNumber < 1 || row.machineNumber > 12)) ||
            (row.sewingMachineNumber !== null &&
              (row.sewingMachineNumber < 1 ||
                row.sewingMachineNumber > 12)),
        ) ||
        wasteRecords.some(
          (row) =>
            row.usedLeavesKg === undefined ||
            row.peSheets === undefined ||
            (row.machineNumber !== null &&
              (!Number.isInteger(row.machineNumber) ||
                row.machineNumber < 1 ||
                row.machineNumber > 12)),
        ) ||
        Object.values(wasteTotals).some((amount) => amount === undefined) ||
        products.some((row) => row.sacks === undefined) ||
        rawMaterials.some(
          (row) =>
            row.kilograms === undefined || row.sacks === undefined,
        ) ||
        conveyorCounter === undefined ||
        counterDifference === undefined ||
        plasticRollKilograms === undefined
      ) {
        setError("Pastikan counter, waste, conveyor, plastik roll, hasil produksi, dan bahan baku berisi angka yang valid.");
        return;
      }

      const selectedCounters = machineCounters
        .filter(
          (row): row is typeof row & { machineNumber: number } =>
            row.machineNumber !== null,
        )
        .map((row) => `${row.productType}:${row.machineNumber}`);
      if (new Set(selectedCounters).size !== selectedCounters.length) {
        setError("Mesin yang sama tidak boleh dicatat dua kali untuk varian yang sama.");
        return;
      }
      const selectedWasteMachines = wasteRecords
        .map((row) => row.machineNumber)
        .filter((machineNumber): machineNumber is number => machineNumber !== null);
      if (
        new Set(selectedWasteMachines).size !== selectedWasteMachines.length
      ) {
        setError("Mesin waste yang sama hanya boleh dicatat satu kali.");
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
        })),
        staffAssignments: staffAssignments.map((row) => ({
          name: row.name,
          task: row.task,
          machineNumber: row.machineNumber ?? null,
          sewingMachineNumber: row.sewingMachineNumber ?? null,
          color: row.color,
        })),
        conveyorCounter,
        counterDifference,
        plasticRollKilograms,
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
        rawMaterials: rawMaterials.map((row) => ({
          materialType: row.materialType,
          kilograms: row.kilograms ?? null,
          sacks: row.sacks ?? null,
        })),
      };

      if (
        status === "submitted" &&
        (!tapiocaProduction.operatorNames.length ||
          !tapiocaProduction.technicianNames.length ||
          !tapiocaProduction.machineCounters.length ||
          tapiocaProduction.machineCounters.some(
            (row) => row.machineNumber === null || row.counter === null,
          ) ||
          !tapiocaProduction.staffAssignments.length ||
          tapiocaProduction.staffAssignments.some(
            (row) =>
              !row.name ||
              (row.task === "packing" &&
                (row.sewingMachineNumber === null || !row.color)) ||
              (row.task === "tumpah" && row.machineNumber === null),
          ) ||
          tapiocaProduction.conveyorCounter === null ||
          tapiocaProduction.counterDifference === null ||
          tapiocaProduction.plasticRollKilograms === null ||
          tapiocaProduction.wasteRecords.some(
            (row) =>
              row.machineNumber === null &&
              [row.usedLeavesKg, row.peSheets].some(
                (amount) => amount !== null,
              ),
          ) ||
          !tapiocaProduction.products.some((row) => (row.sacks ?? 0) > 0) ||
          !tapiocaProduction.rawMaterials.some(
            (row) =>
              (row.kilograms ?? 0) > 0 || (row.sacks ?? 0) > 0,
          ))
      ) {
        setError(
          "Untuk submit, isi operator, teknisi, counter mesin, tugas staf, counter conveyor, selisih, timbangan plastik roll, minimal satu hasil produksi, dan minimal satu bahan baku. Lengkapi mesin/warna pada tugas packing dan mesin pada tugas tumpah.",
        );
        return;
      }
    }

    setSaving(true);
    setError("");
    try {
      const reportData = {
        reportName: type.id.startsWith("tapioka-")
          ? `Laporan Produksi Harian Tepung Tapioka ${tapioca.selectedProductTypes
              .map((productType) =>
                productType.replace("Tepung Tapioka ", ""),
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
        ...(tapiocaProduction ? { tapiocaProduction } : {}),
      } satisfies Omit<OperationsReport, "id" | "reportNumber" | "createdAt">;
      if (initialReport) await updateReport(initialReport.id, reportData);
      else await saveReport(reportData);
      setDirty(false);
      if (onSaved) onSaved();
      else router.push(`/divisions/production/${type.id}/reports`);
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

  const allAttendedInLine = useMemo(() => {
    const merged = new Map<string, { id: string; name: string }>();
    for (const employee of [
      ...attendanceByRole.machine_operator,
      ...attendanceByRole.technician,
      ...attendanceByRole.production_staff,
    ]) {
      merged.set(employee.id, employee);
    }
    return Array.from(merged.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [attendanceByRole]);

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
  const parsedSaguRollInputs = sagu.rollCounts
    .filter((count) => count.trim() !== "")
    .map((count) => parseAmount(count, true));
  const parsedSaguRollTotal = parsedSaguRollInputs.reduce<number>(
    (total, count) => total + (count ?? 0),
    0,
  );
  const saguRollTotal =
    parsedSaguRollInputs.some(
      (count) => count === undefined || count === null,
    ) || !Number.isSafeInteger(parsedSaguRollTotal)
      ? "—"
      : parsedSaguRollTotal.toLocaleString("id-ID");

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
        backHref={
          initialReport ? undefined : `/divisions/production/${type.id}/reports`
        }
        onBack={
          initialReport
            ? (onCancel ??
              (() => router.push(`/divisions/production/${type.id}/reports`)))
            : undefined
        }
        backLabel="Kembali ke riwayat"
      />

      {error && <Alert tone="danger">{error}</Alert>}

      <form
        onChange={() => setDirty(true)}
        onSubmit={(event) => {
          event.preventDefault();
          save("submitted");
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
                {type.id.startsWith("tapioka-")
                  ? "Pilih varian yang diproduksi. Pilihan ini menentukan judul dan baris hasil laporan."
                  : `Data dicatat hanya untuk ${type.product}.`}
              </p>
            </div>
          </div>
          {totalAttendedTeamCount > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={saving}
              onClick={fillAllTeamFromAttendance}
            >
              <Users size={14} /> Isi Semua Tim dari Absensi ({totalAttendedTeamCount})
            </Button>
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
            onChange={(nextValue) => setTapioca(nextValue)}
            attendanceByRole={attendanceByRole}
            reportDate={reportDate}
            ready={ready}
          />
        )}

        {type.id === "sagu" && (
          <>
            <section className="border-t border-slate-100 p-5">
              <h3 className="text-[15px] font-semibold text-slate-900">
                Operator, Teknisi, dan Mesin Sagu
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
                {renderSaguNames(
                  "technicianNames",
                  "Teknisi",
                  "technician",
                )}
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
                  <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900">
                          Pencatatan roll tepung sagu
                        </h4>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Tambahkan hingga 5 baris; total quantity dijumlahkan otomatis.
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="xs"
                        disabled={sagu.rollCounts.length >= 5}
                        onClick={addSaguRoll}
                      >
                        <Plus size={13} /> Tambah Baris Roll
                      </Button>
                    </div>
                    <div className="mt-3 space-y-2.5">
                      {sagu.rollCounts.map((count, index) => (
                        <div
                          key={index}
                          className="grid gap-2.5 sm:grid-cols-[1fr_auto]"
                        >
                          <FieldLabel label={`Quantity roll ${index + 1}`}>
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={count}
                              onChange={(event) =>
                                updateSaguRoll(index, event.target.value)
                              }
                              className={`${controlCompactClass} tabular min-h-9`}
                            />
                          </FieldLabel>
                          <Button
                            variant="danger-outline"
                            size="xs"
                            onClick={() => removeSaguRoll(index)}
                            className="self-end min-h-9"
                            aria-label={`Hapus roll ${index + 1}`}
                          >
                            <Trash2 size={13} />
                          </Button>
                        </div>
                      ))}
                    </div>
                    <p className="tabular mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-900">
                      Total roll: {saguRollTotal}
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
                        Pilih mesin M1–M12 dan masukkan nilai counternya.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={sagu.machineCounters.length >= 12}
                      onClick={addSaguCounter}
                    >
                      <Plus size={13} /> Tambah Mesin
                    </Button>
                  </div>
                  <div className="mt-3 space-y-3">
                    {sagu.machineCounters.map((row, index) => (
                      <div
                        key={index}
                        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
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
                            {Array.from({ length: 12 }, (_, machineIndex) => {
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
                        <FieldLabel label="Counter">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.counter}
                            onChange={(event) =>
                              updateSaguCounter(
                                index,
                                "counter",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </FieldLabel>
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

                {renderSaguNames(
                  "productionStaffNames",
                  "Staf produksi",
                  "production_staff",
                )}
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
                  Catat pemakaian tepung sagu dalam kilogram dan karung.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Jenis bahan baku</th>
                      <th className="px-5 py-3">Quantity (kg)</th>
                      <th className="px-5 py-3">Quantity (karung)</th>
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
                            step="0.01"
                            aria-label={`${material.materialType} quantity kilogram`}
                            value={material.kilograms}
                            onChange={(event) =>
                              updateSaguMaterial(
                                index,
                                "kilograms",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </td>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`${material.materialType} quantity karung`}
                            value={material.sacks}
                            onChange={(event) =>
                              updateSaguMaterial(
                                index,
                                "sacks",
                                event.target.value,
                              )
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
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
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
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-slate-700">
                      Teknisi
                    </span>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={!attendanceByRole.technician.length}
                      onClick={() => {
                        const first = attendanceByRole.technician[0];
                        if (first) updateMaizenaField("technicianName", first.name);
                      }}
                      className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
                    >
                      <Users size={12} /> Isi dari Hadir
                    </Button>
                  </div>
                  <AttendanceNameInput
                    value={maizena.technicianName}
                    onChange={(nextName) =>
                      updateMaizenaField("technicianName", nextName)
                    }
                    attendedEmployees={attendanceByRole.technician}
                    placeholder="Masukkan nama teknisi"
                    ariaLabel="Teknisi"
                    compact={false}
                  />
                </div>
                <FieldLabel label="Jumlah roll Maizena">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={maizena.maizenaRoll}
                    onChange={(event) =>
                      updateMaizenaField("maizenaRoll", event.target.value)
                    }
                    className={`${controlBaseClass} tabular min-h-10`}
                  />
                </FieldLabel>

                <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:col-span-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        Counter Mesin Terpakai
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Pilih mesin M1–M12 dan masukkan nilai counternya.
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={maizena.machineCounters.length >= 12}
                      onClick={addMaizenaCounter}
                    >
                      <Plus size={13} /> Tambah Mesin
                    </Button>
                  </div>
                  <div className="mt-3 space-y-3">
                    {maizena.machineCounters.map((row, index) => (
                      <div
                        key={index}
                        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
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
                            {Array.from({ length: 12 }, (_, machineIndex) => {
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
                        <FieldLabel label="Counter">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.counter}
                            onChange={(event) =>
                              updateMaizenaCounter(
                                index,
                                "counter",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </FieldLabel>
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

                <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:col-span-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900">
                        Staf Produksi
                      </h4>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Tambahkan semua staf yang terlibat.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={addMaizenaStaff}
                      >
                        <Plus size={13} /> Tambah Staf
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        disabled={!attendanceByRole.production_staff.length}
                        onClick={addAttendedMaizenaStaff}
                        className="border-brand-200 bg-brand-50/60 text-brand-700 hover:bg-brand-50"
                      >
                        <Users size={13} /> Tambahkan Staf Hadir
                      </Button>
                    </div>
                  </div>
                  <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-900">
                    <p className="tabular">
                      Referensi absensi <strong>{reportDate}</strong>: operator{" "}
                      <strong>
                        {ready ? attendanceByRole.machine_operator.length : "—"}
                      </strong>
                      , teknisi{" "}
                      <strong>
                        {ready ? attendanceByRole.technician.length : "—"}
                      </strong>
                      , staf produksi{" "}
                      <strong>
                        {ready ? attendanceByRole.production_staff.length : "—"}
                      </strong>
                      .
                    </p>
                    <p className="mt-0.5 text-blue-700">
                      Nama yang sudah scan otomatis tampil sebagai pilihan dropdown. Pilih &ldquo;+ Input manual...&rdquo; jika perlu memasukkan nama lain.
                    </p>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {maizena.productionStaffNames.map((name, index) => (
                      <div key={index} className="flex items-end gap-2">
                        <FieldLabel
                          label={`Nama staf ${index + 1}`}
                          className="flex-1"
                        >
                          <AttendanceNameInput
                            value={name}
                            onChange={(nextName) =>
                              updateMaizenaStaff(index, nextName)
                            }
                            attendedEmployees={attendanceByRole.production_staff}
                            placeholder="Masukkan nama staf"
                          />
                        </FieldLabel>
                        <Button
                          variant="danger-outline"
                          size="xs"
                          onClick={() => removeMaizenaStaff(index)}
                          className="min-h-9"
                          aria-label={`Hapus staf ${index + 1}`}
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
                  Catat jumlah produksi dalam kilogram dan dus untuk setiap jenis produk.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Jenis produk</th>
                      <th className="px-5 py-3">Quantity (kg)</th>
                      <th className="px-5 py-3">Quantity (dus)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {maizena.products.map((product, index) => (
                      <tr key={product.productType}>
                        <th className="px-5 py-2.5 text-left font-medium text-slate-800">
                          {product.productType}
                        </th>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`${product.productType} quantity kilogram`}
                            value={product.kilograms}
                            onChange={(event) =>
                              updateMaizenaProduct(
                                index,
                                "kilograms",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </td>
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
                  Catat pemakaian setiap bahan dalam kilogram dan karung.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[540px] text-sm">
                  <thead className="border-y border-slate-100 bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Jenis bahan baku</th>
                      <th className="px-5 py-3">Quantity (kg)</th>
                      <th className="px-5 py-3">Quantity (karung)</th>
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
                            step="0.01"
                            aria-label={`${material.materialType} quantity kilogram`}
                            value={material.kilograms}
                            onChange={(event) =>
                              updateMaizenaMaterial(
                                index,
                                "kilograms",
                                event.target.value,
                              )
                            }
                            className={`${controlCompactClass} tabular min-h-9`}
                          />
                        </td>
                        <td className="px-5 py-2.5">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`${material.materialType} quantity karung`}
                            value={material.sacks}
                            onChange={(event) =>
                              updateMaizenaMaterial(
                                index,
                                "sacks",
                                event.target.value,
                              )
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

        <div className="flex flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50/80 px-5 py-4 sm:flex-row sm:justify-end">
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
        </div>
      </form>
    </div>
  );
}
