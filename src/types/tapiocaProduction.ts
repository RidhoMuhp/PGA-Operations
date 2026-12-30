/** Urutan varian hasil produksi yang ditampilkan pada laporan Tapioka. */
export const tapiocaProductTypes = [
  "Tepung Tapioka 1 kg",
  "Tepung Tapioka 2 kg",
  "Tepung Tapioka 200 gr",
  "Tepung Tapioka 500 gr",
] as const;

/** Varian yang dipakai untuk mencatat counter mesin berdasarkan ukuran kemasan. */
export const tapiocaCounterProductTypes = [
  "Tepung Tapioka 200 gr",
  "Tepung Tapioka 500 gr",
  "Tepung Tapioka 1 kg",
  "Tepung Tapioka 2 kg",
] as const;

export const tapiocaRawMaterialTypes = ["Tapioka"] as const;
export const TAPIOCA_RAW_MATERIAL_KG_PER_SACK = 50;

/** Pilihan jenis roll plastik (Single / Multi) pada laporan produksi Tapioka. */
export const tapiocaPlasticRollTypes = ["Single", "Multi"] as const;

export type TapiocaPlasticRollType =
  (typeof tapiocaPlasticRollTypes)[number];

/** Pilihan varian plastik roll pada laporan produksi Tapioka. */
export const tapiocaPlasticRollVariants = [
  "2 kg",
  "1 kg",
  "500 gr",
  "200 gr",
] as const;

export type TapiocaPlasticRollVariant =
  (typeof tapiocaPlasticRollVariants)[number];

/** Batas maksimal baris input plastik roll per kombinasi jenis & varian. */
export const TAPIOCA_MAX_PLASTIC_ROLL_ROWS_PER_VARIANT = 35;

/** Batas total seluruh baris plastik roll lintas jenis & varian (35 x 2 x 4 = 280). */
export const TAPIOCA_MAX_PLASTIC_ROLL_ENTRIES_TOTAL =
  TAPIOCA_MAX_PLASTIC_ROLL_ROWS_PER_VARIANT *
  tapiocaPlasticRollTypes.length *
  tapiocaPlasticRollVariants.length;

export const tapiocaStaffTaskOptions = [
  { value: "packing", label: "Packing" },
  { value: "tumpah", label: "Tumpah" },
  { value: "pallet_output", label: "Pallet hasil" },
  { value: "pallet_material", label: "Pallet bahan baku" },
  { value: "sack_folding", label: "Lipat karung" },
  { value: "forklift", label: "Fork lift" },
  { value: "cleaning", label: "Cleaning" },
] as const;

export type TapiocaProductType = (typeof tapiocaProductTypes)[number];
export type TapiocaRawMaterialType = (typeof tapiocaRawMaterialTypes)[number];
export type TapiocaStaffTask =
  (typeof tapiocaStaffTaskOptions)[number]["value"];

export interface TapiocaMachineCounter {
  productType: TapiocaProductType;
  machineNumber: number | null;
  counter: number | null;
  /** True bila mesin mengalami masalah / error. */
  isError?: boolean;
}

export interface TapiocaStaffAssignment {
  name: string;
  task: TapiocaStaffTask;
  machineNumber: number | null;
  sewingMachineNumber: number | null;
  color: string | null;
}

export interface TapiocaWasteRecord {
  machineNumber: number | null;
  usedLeavesKg: number | null;
  peSheets: number | null;
}

export interface TapiocaWasteTotals {
  rejectSheets: number | null;
  wastePeKg: number | null;
  wasteCoverRollKg: number | null;
  wasteCardboardRollKg: number | null;
}

export interface TapiocaConveyorEntry {
  counter: number | null;
  difference: number | null;
}

export interface TapiocaPlasticRollEntry {
  rollType?: TapiocaPlasticRollType | null;
  variant?: TapiocaPlasticRollVariant | null;
  rollCount: number | null;
  kilograms: number | null;
}

export interface TapiocaRawMaterialEntry {
  materialType: TapiocaRawMaterialType;
  kilograms: number | null;
  sacks: number | null;
}

export interface TapiocaRawMaterialByVariant {
  productType: TapiocaProductType;
  materials: TapiocaRawMaterialEntry[];
}

export interface TapiocaKanjiReworkEntry {
  productType: TapiocaProductType;
  totalResult: number | null;
}

export interface TapiocaProduction {
  selectedProductTypes: TapiocaProductType[];
  operatorNames: string[];
  technicianNames: string[];
  machineCounters: TapiocaMachineCounter[];
  staffAssignments: TapiocaStaffAssignment[];
  conveyorCounter: number | null;
  counterDifference: number | null;
  conveyorCounterEntries?: TapiocaConveyorEntry[];
  plasticRollCount?: number | null;
  plasticRollKilograms: number | null;
  plasticRollEntries?: TapiocaPlasticRollEntry[];
  wasteTotals: TapiocaWasteTotals;
  wasteRecords: TapiocaWasteRecord[];
  products: {
    productType: TapiocaProductType;
    sacks: number | null;
  }[];
  kanjiReworkProducts?: TapiocaKanjiReworkEntry[];
  rawMaterials: TapiocaRawMaterialEntry[];
  rawMaterialsByVariant?: TapiocaRawMaterialByVariant[];
}

/** Bentuk string yang dipakai input supaya kolom angka tetap bisa dikosongkan saat mengetik. */
export interface TapiocaProductionFormValues {
  selectedProductTypes: TapiocaProductType[];
  operatorNames: string[];
  technicianNames: string[];
  machineCounters: {
    productType: TapiocaProductType;
    machineNumber: string;
    counter: string;
    isError?: boolean;
  }[];
  staffAssignments: {
    name: string;
    task: TapiocaStaffTask;
    machineNumber: string;
    sewingMachineNumber: string;
    color: string;
  }[];
  conveyorCounter: string;
  counterDifference: string;
  conveyorEntries: {
    counter: string;
    difference: string;
  }[];
  plasticRollCount: string;
  plasticRollKilograms: string;
  plasticRollEntries: {
    rollType: TapiocaPlasticRollType | "";
    variant: TapiocaPlasticRollVariant | "";
    rollCount: string;
    kilograms: string;
  }[];
  wasteTotals: {
    rejectSheets: string;
    wastePeKg: string;
    wasteCoverRollKg: string;
    wasteCardboardRollKg: string;
  };
  wasteRecords: {
    machineNumber: string;
    usedLeavesKg: string;
    peSheets: string;
  }[];
  products: {
    productType: TapiocaProductType;
    sacks: string;
  }[];
  kanjiReworkProducts: {
    productType: TapiocaProductType;
    totalResult: string;
  }[];
  rawMaterials: {
    materialType: TapiocaRawMaterialType;
    kilograms: string;
    sacks: string;
  }[];
  rawMaterialsByVariant: Record<
    TapiocaProductType,
    {
      materialType: TapiocaRawMaterialType;
      kilograms: string;
      sacks: string;
    }[]
  >;
}

/** Mengubah laporan tersimpan menjadi nilai input untuk form edit atau form baru. */
export function createTapiocaProductionFormValues(
  saved?: TapiocaProduction,
): TapiocaProductionFormValues {
  const toInput = (value: number | null | undefined) =>
    value === null || value === undefined ? "" : String(value);
  const selectedProductTypes = saved
    ? [...saved.selectedProductTypes]
    : [];

  return {
    selectedProductTypes,
    operatorNames: saved?.operatorNames.length ? [...saved.operatorNames] : [""],
    technicianNames: saved?.technicianNames.length
      ? [...saved.technicianNames]
      : [""],
    machineCounters: saved?.machineCounters.length
      ? saved.machineCounters.map((row) => ({
          productType: row.productType,
          machineNumber: toInput(row.machineNumber),
          counter: toInput(row.counter),
          ...(row.isError ? { isError: true } : {}),
        }))
      : [],
    staffAssignments: saved?.staffAssignments.length
      ? saved.staffAssignments.map((row) => ({
          name: row.name,
          task: row.task,
          machineNumber: toInput(row.machineNumber),
          sewingMachineNumber: toInput(row.sewingMachineNumber),
          color: row.color ?? "",
        }))
      : [
          {
            name: "",
            task: "packing",
            machineNumber: "",
            sewingMachineNumber: "",
            color: "",
          },
        ],
    conveyorCounter: toInput(saved?.conveyorCounter),
    counterDifference: toInput(saved?.counterDifference),
    conveyorEntries: saved?.conveyorCounterEntries?.length
      ? saved.conveyorCounterEntries.map((row) => ({
          counter: toInput(row.counter),
          difference: toInput(row.difference),
        }))
      : [
          {
            counter: toInput(saved?.conveyorCounter),
            difference: toInput(saved?.counterDifference),
          },
        ],
    plasticRollCount: toInput(saved?.plasticRollCount),
    plasticRollKilograms: toInput(saved?.plasticRollKilograms),
    plasticRollEntries: saved?.plasticRollEntries?.length
      ? saved.plasticRollEntries.map((row) => ({
          rollType: row.rollType ?? "",
          variant: row.variant ?? "",
          rollCount: toInput(row.rollCount),
          kilograms: toInput(row.kilograms),
        }))
      : saved?.plasticRollCount !== null &&
            saved?.plasticRollCount !== undefined ||
          (saved?.plasticRollKilograms !== null &&
            saved?.plasticRollKilograms !== undefined)
        ? [
            {
              rollType: "",
              variant: "",
              rollCount: toInput(saved?.plasticRollCount),
              kilograms: toInput(saved?.plasticRollKilograms),
            },
          ]
        : [],
    wasteTotals: {
      rejectSheets: toInput(saved?.wasteTotals.rejectSheets),
      wastePeKg: toInput(saved?.wasteTotals.wastePeKg),
      wasteCoverRollKg: toInput(saved?.wasteTotals.wasteCoverRollKg),
      wasteCardboardRollKg: toInput(saved?.wasteTotals.wasteCardboardRollKg),
    },
    wasteRecords: saved?.wasteRecords.length
      ? saved.wasteRecords.map((row) => ({
          machineNumber: toInput(row.machineNumber),
          usedLeavesKg: toInput(row.usedLeavesKg),
          peSheets: toInput(row.peSheets),
        }))
      : [
          {
            machineNumber: "",
            usedLeavesKg: "",
            peSheets: "",
          },
        ],
    products: selectedProductTypes.map((productType) => ({
      productType,
      sacks: toInput(
        saved?.products.find((row) => row.productType === productType)?.sacks,
      ),
    })),
    kanjiReworkProducts: selectedProductTypes.map((productType) => ({
      productType,
      totalResult: toInput(
        saved?.kanjiReworkProducts?.find(
          (row) => row.productType === productType,
        )?.totalResult,
      ),
    })),
    rawMaterials: tapiocaRawMaterialTypes.map((materialType) => {
      const savedMaterial = saved?.rawMaterials.find(
        (row) => row.materialType === materialType,
      );
      const resolvedKg =
        savedMaterial?.kilograms ??
        (savedMaterial?.sacks !== null && savedMaterial?.sacks !== undefined
          ? savedMaterial.sacks * TAPIOCA_RAW_MATERIAL_KG_PER_SACK
          : null);
      return {
        materialType,
        kilograms: toInput(resolvedKg),
        sacks: toInput(savedMaterial?.sacks),
      };
    }),
    rawMaterialsByVariant: Object.fromEntries(
      tapiocaProductTypes.map((productType) => {
        const savedVariant = saved?.rawMaterialsByVariant?.find(
          (entry) => entry.productType === productType,
        );
        // Legacy compatibility: if saved report has rawMaterials without rawMaterialsByVariant
        // and only 1 selectedProductType matching this variant, prefill that variant cleanly.
        const useLegacyFallback =
          !saved?.rawMaterialsByVariant?.length &&
          saved?.selectedProductTypes.length === 1 &&
          saved.selectedProductTypes[0] === productType;
        return [
          productType,
          tapiocaRawMaterialTypes.map((materialType) => {
            const savedMat = savedVariant
              ? savedVariant.materials.find(
                  (row) => row.materialType === materialType,
                )
              : useLegacyFallback
                ? saved?.rawMaterials.find(
                    (row) => row.materialType === materialType,
                  )
                : undefined;
            const resolvedKg =
              savedMat?.kilograms ??
              (savedMat?.sacks !== null && savedMat?.sacks !== undefined
                ? savedMat.sacks * TAPIOCA_RAW_MATERIAL_KG_PER_SACK
                : null);
            return {
              materialType,
              kilograms: toInput(resolvedKg),
              sacks: toInput(savedMat?.sacks),
            };
          }),
        ];
      }),
    ) as TapiocaProductionFormValues["rawMaterialsByVariant"],
  };
}
