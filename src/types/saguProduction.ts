export const saguProductTypes = [
  "Sagu Merpati 88 500 gr",
  "Sagu Merpati 200 gr",
  "Sagu Merpati 500 gr",
  "Sagu Merpati 1 kg",
] as const;

export const saguRawMaterialTypes = ["Tepung Sagu"] as const;
export const SAGU_RAW_MATERIAL_KG_PER_SACK = 40;

export type SaguProductType = (typeof saguProductTypes)[number];

export const saguRollVariants = saguProductTypes;
export type SaguRollVariant = SaguProductType;

export const SAGU_MAX_ROLL_ROWS_PER_VARIANT = 35;
export const SAGU_MAX_ROLL_ENTRIES_TOTAL =
  SAGU_MAX_ROLL_ROWS_PER_VARIANT * saguRollVariants.length;

export interface SaguRollEntry {
  variant?: SaguRollVariant | null;
  rollCount: number | null;
  kilograms: number | null;
}

export interface SaguMachineCounter {
  machineNumber: number | null;
  counter: number | null;
  /** True bila mesin mengalami masalah / error. */
  isError?: boolean;
}

export interface SaguProduction {
  operatorNames: string[];
  technicianNames: string[];
  machineCounters: SaguMachineCounter[];
  productionStaffNames: string[];
  rollCounts: number[];
  rollWeightsKg?: (number | null)[];
  rollEntries?: SaguRollEntry[];
  responsibleName: string;
  products: {
    productType: SaguProductType;
    dus: number | null;
  }[];
  rawMaterials: {
    materialType: (typeof saguRawMaterialTypes)[number];
    kilograms: number | null;
    sacks: number | null;
  }[];
}
