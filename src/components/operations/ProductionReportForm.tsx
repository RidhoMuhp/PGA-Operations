"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FilePlus2 } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString, ProductionType } from "@/data/mockOperations";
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
  const { data, ready, saveReport, updateReport } = useOperations();
  const [reportDate, setReportDate] = useState(
    () => initialReport?.reportDate ?? getLocalDateString(),
  );
  const [submittedBy, setSubmittedBy] = useState(
    () => initialReport?.submittedBy ?? "",
  );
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

    if (type.id === "maizena-rk" || type.id === "sagu") {
      for (const record of data.attendance) {
        if (
          record.workDate !== reportDate ||
          record.productionTypeId !== type.id ||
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
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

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
    setMaizena((current) =>
      current.machineCounters.length >= 12
        ? current
        : {
            ...current,
            machineCounters: [
              ...current.machineCounters,
              { machineNumber: "", counter: "" },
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
    setSagu((current) =>
      current.machineCounters.length >= 12
        ? current
        : {
            ...current,
            machineCounters: [
              ...current.machineCounters,
              { machineNumber: "", counter: "" },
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
    if (!reportDate || !submittedBy) {
      setError("Tanggal laporan dan pegawai pelapor wajib diisi.");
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

  const renderSaguNames = (
    field: "operatorNames" | "technicianNames" | "productionStaffNames",
    label: string,
    role: AttendanceRole,
    datalistId: string,
  ) => (
    <section className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-800">{label}</h4>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => addSaguName(field)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
          >
            Tambah nama
          </button>
          <button
            type="button"
            disabled={!attendanceByRole[role].length}
            onClick={() => addAttendedSaguNames(field, role)}
            className="rounded-lg border border-emerald-700 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
          >
            Tambahkan yang hadir
          </button>
        </div>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {sagu[field].map((name, index) => (
          <div key={index} className="flex items-end gap-2">
            <label className="flex-1 text-xs font-semibold text-slate-600">
              {label} {index + 1}
              <input
                type="text"
                maxLength={120}
                list={datalistId}
                value={name}
                onChange={(event) =>
                  updateSaguName(field, index, event.target.value)
                }
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
              />
            </label>
            <button
              type="button"
              onClick={() => removeSaguName(field, index)}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              Hapus
            </button>
          </div>
        ))}
      </div>
      <datalist id={datalistId}>
        {attendanceByRole[role].map((employee) => (
          <option key={employee.id} value={employee.name} />
        ))}
      </datalist>
      <p className="mt-2 text-xs text-slate-500">
        Absensi tanggal {reportDate}: {ready ? attendanceByRole[role].length : "—"} hadir. Nama lain dapat dimasukkan manual.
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
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        {initialReport ? (
          <button
            type="button"
            onClick={onCancel ?? (() => router.push(`/divisions/production/${type.id}/reports`))}
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-800"
          >
            <ArrowLeft size={14} /> Kembali ke riwayat
          </button>
        ) : (
          <Link
            href={`/divisions/production/${type.id}/reports`}
            className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-800"
          >
            <ArrowLeft size={14} /> Kembali ke riwayat
          </Link>
        )}
        <p className="text-sm font-semibold text-emerald-800">Laporan Harian</p>
        <h2 className="mt-1 text-2xl font-bold text-slate-950">
          {type.id.startsWith("tapioka-")
            ? "Produksi Tepung Tapioka"
            : type.name}
        </h2>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          save("submitted");
        }}
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
      >
        <div className="flex items-center gap-3 border-b border-slate-100 px-5 py-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-100 text-emerald-800">
            <FilePlus2 size={19} />
          </span>
          <div>
            <h3 className="font-bold text-slate-900">
              {initialReport ? "Edit Informasi Laporan" : "Informasi Laporan"}
            </h3>
            <p className="text-xs text-slate-500">
              {type.id.startsWith("tapioka-")
                ? "Pilih varian yang diproduksi. Pilihan ini menentukan judul dan baris hasil laporan."
                : `Data dicatat hanya untuk ${type.product}.`}
            </p>
          </div>
        </div>
        {type.id.startsWith("tapioka-") && (
          <section className="border-b border-slate-100 p-5">
            <h4 className="text-sm font-bold text-slate-800">
              Varian produksi dalam laporan *
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              Pilih satu atau beberapa varian sebelum mengisi detail produksi.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {tapiocaProductTypes.map((productType) => (
                <label
                  key={productType}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-sm text-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={tapioca.selectedProductTypes.includes(productType)}
                    onChange={(event) =>
                      updateTapiocaProductSelection(
                        productType,
                        event.target.checked,
                      )
                    }
                    className="h-4 w-4 accent-emerald-700"
                  />
                  {productType}
                </label>
              ))}
            </div>
            <p aria-live="polite" className="mt-3 text-xs font-semibold text-emerald-900">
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
          <label className="text-sm font-semibold text-slate-700">
            Tanggal laporan *
            <input
              type="date"
              required
              value={reportDate}
              onChange={(event) => setReportDate(event.target.value)}
              className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
            />
          </label>
          <label className="text-sm font-semibold text-slate-700">
            Pegawai pelapor *
            <select
              required
              value={submittedBy}
              onChange={(event) => setSubmittedBy(event.target.value)}
              className="mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 font-normal"
            >
              <option value="">Pilih pegawai</option>
                  {data.employees.map((employee) => (
                    <option key={employee.id} value={employee.name}>{employee.name}</option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold text-slate-700 sm:col-span-2">
            Catatan harian
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={5}
              placeholder="Tambahkan catatan operasional untuk laporan ini..."
              className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
            />
          </label>
        </div>
        {type.id.startsWith("tapioka-") && (
          <TapiocaProductionFields
            value={tapioca}
            onChange={(nextValue) => setTapioca(nextValue)}
          />
        )}
        {type.id === "sagu" && (
          <>
            <section className="border-t border-slate-100 p-5">
              <h3 className="font-bold text-slate-900">Operator, Teknisi, dan Mesin Sagu</h3>
              <p className="mt-1 text-xs text-slate-500">
                Nama dapat ditambah tanpa batas tiga orang; pilihan absensi tersedia sebagai saran.
              </p>
              <div className="mt-4 space-y-4">
                {renderSaguNames(
                  "operatorNames",
                  "Operator mesin",
                  "machine_operator",
                  "sagu-operator-attendance",
                )}
                {renderSaguNames(
                  "technicianNames",
                  "Teknisi",
                  "technician",
                  "sagu-technician-attendance",
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="text-sm font-semibold text-slate-700">
                    Penanggung jawab *
                    <input
                      type="text"
                      maxLength={120}
                      list="sagu-production-staff-attendance"
                      value={sagu.responsibleName}
                      onChange={(event) =>
                        setSagu((current) => ({
                          ...current,
                          responsibleName: event.target.value,
                        }))
                      }
                      className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
                    />
                  </label>
                  <section className="rounded-xl border border-slate-200 p-4 sm:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-slate-800">
                          Pencatatan roll tepung sagu
                        </h4>
                        <p className="mt-1 text-xs text-slate-500">
                          Tambahkan hingga 5 baris; total quantity dijumlahkan otomatis.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={sagu.rollCounts.length >= 5}
                        onClick={addSaguRoll}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                      >
                        Tambah baris roll
                      </button>
                    </div>
                    <div className="mt-3 space-y-3">
                      {sagu.rollCounts.map((count, index) => (
                        <div
                          key={index}
                          className="grid gap-3 sm:grid-cols-[1fr_auto]"
                        >
                          <label className="text-xs font-semibold text-slate-600">
                            Quantity roll {index + 1}
                            <input
                              type="number"
                              min="0"
                              step="1"
                              value={count}
                              onChange={(event) =>
                                updateSaguRoll(index, event.target.value)
                              }
                              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => removeSaguRoll(index)}
                            className="self-end rounded-lg px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            Hapus
                          </button>
                        </div>
                      ))}
                    </div>
                    <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">
                      Total roll: {saguRollTotal}
                    </p>
                  </section>
                </div>
                <section className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-800">Counter Mesin Terpakai</h4>
                      <p className="mt-1 text-xs text-slate-500">Pilih mesin M1–M12 dan masukkan nilai counternya.</p>
                    </div>
                    <button
                      type="button"
                      disabled={sagu.machineCounters.length >= 12}
                      onClick={addSaguCounter}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                    >
                      Tambah mesin
                    </button>
                  </div>
                  <div className="mt-3 space-y-3">
                    {sagu.machineCounters.map((row, index) => (
                      <div key={index} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                        <label className="text-xs font-semibold text-slate-600">
                          Mesin
                          <select
                            value={row.machineNumber}
                            onChange={(event) =>
                              updateSaguCounter(index, "machineNumber", event.target.value)
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
                          >
                            <option value="">Pilih mesin</option>
                            {Array.from({ length: 12 }, (_, machineIndex) => {
                              const machineNumber = machineIndex + 1;
                              const value = String(machineNumber);
                              const alreadySelected = sagu.machineCounters.some(
                                (other, otherIndex) =>
                                  otherIndex !== index && other.machineNumber === value,
                              );
                              return (
                                <option key={value} value={value} disabled={alreadySelected}>
                                  M{machineNumber}
                                </option>
                              );
                            })}
                          </select>
                        </label>
                        <label className="text-xs font-semibold text-slate-600">
                          Counter
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.counter}
                            onChange={(event) =>
                              updateSaguCounter(index, "counter", event.target.value)
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => removeSaguCounter(index)}
                          className="self-end rounded-lg px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
                {renderSaguNames(
                  "productionStaffNames",
                  "Staf produksi",
                  "production_staff",
                  "sagu-production-staff-attendance",
                )}
              </div>
            </section>

            <section className="border-t border-slate-100">
              <div className="px-5 py-4">
                <h3 className="font-bold text-slate-900">Hasil Produksi</h3>
                <p className="mt-1 text-xs text-slate-500">Catat jumlah hasil setiap produk dalam dus.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Jenis produk</th>
                      <th className="px-5 py-3">Quantity (dus)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sagu.products.map((product, index) => (
                      <tr key={product.productType}>
                        <th className="px-5 py-3 text-left font-medium text-slate-700">
                          {product.productType}
                        </th>
                        <td className="px-5 py-3">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`${product.productType} quantity dus`}
                            value={product.dus}
                            onChange={(event) => updateSaguProduct(index, event.target.value)}
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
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
                <h3 className="font-bold text-slate-900">Bahan Baku Terpakai</h3>
                <p className="mt-1 text-xs text-slate-500">Catat pemakaian tepung sagu dalam kilogram dan karung.</p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Jenis bahan baku</th>
                      <th className="px-5 py-3">Quantity (kg)</th>
                      <th className="px-5 py-3">Quantity (karung)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sagu.rawMaterials.map((material, index) => (
                      <tr key={material.materialType}>
                        <th className="px-5 py-3 text-left font-medium text-slate-700">
                          {material.materialType}
                        </th>
                        <td className="px-5 py-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`${material.materialType} quantity kilogram`}
                            value={material.kilograms}
                            onChange={(event) =>
                              updateSaguMaterial(index, "kilograms", event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
                          />
                        </td>
                        <td className="px-5 py-3">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`${material.materialType} quantity karung`}
                            value={material.sacks}
                            onChange={(event) =>
                              updateSaguMaterial(index, "sacks", event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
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
              <h3 className="font-bold text-slate-900">Operator dan Mesin Maizena RK</h3>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-semibold text-slate-700">
                  Nama operator mesin
                  <input
                    type="text"
                    maxLength={120}
                    list="maizena-rk-operator-attendance"
                    value={maizena.operatorName}
                    onChange={(event) =>
                      updateMaizenaField("operatorName", event.target.value)
                    }
                    className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
                  />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  Teknisi
                  <input
                    type="text"
                    maxLength={120}
                    list="maizena-rk-technician-attendance"
                    value={maizena.technicianName}
                    onChange={(event) =>
                      updateMaizenaField("technicianName", event.target.value)
                    }
                    className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
                  />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  Jumlah roll Maizena
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={maizena.maizenaRoll}
                    onChange={(event) =>
                      updateMaizenaField("maizenaRoll", event.target.value)
                    }
                    className="mt-1.5 block w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal"
                  />
                </label>
                <section className="rounded-xl border border-slate-200 p-4 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-800">Counter Mesin Terpakai</h4>
                      <p className="mt-1 text-xs text-slate-500">
                        Pilih mesin M1–M12 dan masukkan nilai counternya.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={maizena.machineCounters.length >= 12}
                      onClick={addMaizenaCounter}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                    >
                      Tambah mesin
                    </button>
                  </div>
                  <div className="mt-3 space-y-3">
                    {maizena.machineCounters.map((row, index) => (
                      <div
                        key={index}
                        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
                      >
                        <label className="text-xs font-semibold text-slate-600">
                          Mesin
                          <select
                            value={row.machineNumber}
                            onChange={(event) =>
                              updateMaizenaCounter(index, "machineNumber", event.target.value)
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal"
                          >
                            <option value="">Pilih mesin</option>
                            {Array.from({ length: 12 }, (_, machineIndex) => {
                              const machineNumber = machineIndex + 1;
                              const value = String(machineNumber);
                              const alreadySelected = maizena.machineCounters.some(
                                (other, otherIndex) =>
                                  otherIndex !== index && other.machineNumber === value,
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
                        </label>
                        <label className="text-xs font-semibold text-slate-600">
                          Counter
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={row.counter}
                            onChange={(event) =>
                              updateMaizenaCounter(index, "counter", event.target.value)
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => removeMaizenaCounter(index)}
                          className="self-end rounded-lg px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="rounded-xl border border-slate-200 p-4 sm:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-slate-800">Staf Produksi</h4>
                      <p className="mt-1 text-xs text-slate-500">
                        Tambahkan semua staf yang terlibat.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addMaizenaStaff}
                      className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
                    >
                      Tambah staf
                    </button>
                  </div>
                  <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-950">
                    <p>
                      Referensi absensi {reportDate}: operator{" "}
                      {ready ? attendanceByRole.machine_operator.length : "—"}, teknisi{" "}
                      {ready ? attendanceByRole.technician.length : "—"}, staf produksi{" "}
                      {ready ? attendanceByRole.production_staff.length : "—"}.
                    </p>
                    <p className="mt-1 text-emerald-800">
                      Nama yang sudah scan tersedia sebagai saran. Nama lain tetap bisa ditambahkan manual.
                    </p>
                    <button
                      type="button"
                      disabled={!attendanceByRole.production_staff.length}
                      onClick={addAttendedMaizenaStaff}
                      className="mt-2 rounded-md border border-emerald-700 px-2.5 py-1.5 font-semibold text-emerald-900 hover:bg-white disabled:opacity-50"
                    >
                      Tambahkan staf yang hadir
                    </button>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {maizena.productionStaffNames.map((name, index) => (
                      <div key={index} className="flex items-end gap-2">
                        <label className="flex-1 text-xs font-semibold text-slate-600">
                          Nama staf {index + 1}
                          <input
                            type="text"
                            maxLength={120}
                            list="maizena-rk-production-staff-attendance"
                            value={name}
                            onChange={(event) =>
                              updateMaizenaStaff(index, event.target.value)
                            }
                            className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => removeMaizenaStaff(index)}
                          className="rounded-lg px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>
                  <datalist id="maizena-rk-operator-attendance">
                    {attendanceByRole.machine_operator.map((employee) => (
                      <option key={employee.id} value={employee.name} />
                    ))}
                  </datalist>
                  <datalist id="maizena-rk-technician-attendance">
                    {attendanceByRole.technician.map((employee) => (
                      <option key={employee.id} value={employee.name} />
                    ))}
                  </datalist>
                  <datalist id="maizena-rk-production-staff-attendance">
                    {attendanceByRole.production_staff.map((employee) => (
                      <option key={employee.id} value={employee.name} />
                    ))}
                  </datalist>
                </section>
              </div>
            </section>

            <section className="border-t border-slate-100">
              <div className="px-5 py-4">
                <h3 className="font-bold text-slate-900">Hasil Produksi</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Catat jumlah produksi dalam kilogram dan dus untuk setiap jenis produk.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Jenis produk</th>
                      <th className="px-5 py-3">Quantity (kg)</th>
                      <th className="px-5 py-3">Quantity (dus)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {maizena.products.map((product, index) => (
                      <tr key={product.productType}>
                        <th className="px-5 py-3 text-left font-medium text-slate-700">
                          {product.productType}
                        </th>
                        <td className="px-5 py-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`${product.productType} quantity kilogram`}
                            value={product.kilograms}
                            onChange={(event) =>
                              updateMaizenaProduct(index, "kilograms", event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
                          />
                        </td>
                        <td className="px-5 py-3">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`${product.productType} quantity dus`}
                            value={product.dus}
                            onChange={(event) =>
                              updateMaizenaProduct(index, "dus", event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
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
                <h3 className="font-bold text-slate-900">Bahan Baku Terpakai</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Catat pemakaian setiap bahan dalam kilogram dan karung.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs text-slate-600">
                    <tr>
                      <th className="px-5 py-3">Jenis bahan baku</th>
                      <th className="px-5 py-3">Quantity (kg)</th>
                      <th className="px-5 py-3">Quantity (karung)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {maizena.rawMaterials.map((material, index) => (
                      <tr key={material.materialType}>
                        <th className="px-5 py-3 text-left font-medium text-slate-700">
                          {material.materialType}
                        </th>
                        <td className="px-5 py-3">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`${material.materialType} quantity kilogram`}
                            value={material.kilograms}
                            onChange={(event) =>
                              updateMaizenaMaterial(index, "kilograms", event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
                          />
                        </td>
                        <td className="px-5 py-3">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            aria-label={`${material.materialType} quantity karung`}
                            value={material.sacks}
                            onChange={(event) =>
                              updateMaizenaMaterial(index, "sacks", event.target.value)
                            }
                            className="w-full rounded-lg border border-slate-300 px-3 py-2"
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
        <div className="flex flex-col-reverse gap-2 border-t border-slate-100 px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={saving || !ready}
            onClick={() => save("draft")}
            className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {initialReport ? "Simpan Perubahan sebagai Draft" : "Simpan Draft"}
          </button>
          <button
            type="submit"
            disabled={saving || !ready}
            className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : initialReport ? "Perbarui & Submit" : "Submit Laporan"}
          </button>
        </div>
      </form>
    </div>
  );
}
