export const maizenaProductTypes = [
  "Maizena Rumah Kelinci 1 kg",
  "Maizena Rumah Kelinci 200 gr",
] as const;

/** Varian lama yang sudah dihapus, tetap dikenali parser agar laporan lama tetap terbaca. */
export const legacyMaizenaProductTypes = [
  "Maizena Rumah Kelinci 500 gr",
] as const;

export const maizenaRawMaterialTypes = ["Mekar Mas", "Tereos"] as const;
export const MAIZENA_RAW_MATERIAL_KG_PER_SACK = 25;

export type MaizenaProductType = (typeof maizenaProductTypes)[number];
export type MaizenaRawMaterialType = (typeof maizenaRawMaterialTypes)[number];

export interface MaizenaProductionOutput {
  productType: MaizenaProductType;
  kilograms: number | null;
  dus: number | null;
}

export interface MaizenaRawMaterialUsage {
  materialType: MaizenaRawMaterialType;
  kilograms: number | null;
  sacks: number | null;
}

export interface MaizenaMachineCounter {
  machineNumber: number | null;
  counter: number | null;
  /** True bila mesin mengalami masalah / error. */
  isError?: boolean;
}

export const maizenaRollVariants = ["1 kg", "200 gr"] as const;
export type MaizenaRollVariant = (typeof maizenaRollVariants)[number];

export const MAIZENA_MAX_ROLL_ROWS_PER_VARIANT = 35;
export const MAIZENA_MAX_ROLL_ENTRIES_TOTAL =
  MAIZENA_MAX_ROLL_ROWS_PER_VARIANT * maizenaRollVariants.length;

export interface MaizenaRollEntry {
  variant?: MaizenaRollVariant | null;
  rollCount: number | null;
  kilograms: number | null;
}

export interface MaizenaProduction {
  selectedProductTypes?: MaizenaProductType[];
  operatorName: string;
  technicianName: string;
  machineCounters: MaizenaMachineCounter[];
  productionStaffNames: string[];
  maizenaRoll: number | null;
  maizenaRollKilograms?: number | null;
  rollEntries?: MaizenaRollEntry[];
  products: MaizenaProductionOutput[];
  rawMaterials: MaizenaRawMaterialUsage[];
  machineCounter?: number | null;
  productionStaffName?: string;
}
