export const cinnamonProductTypes = [
  "Kayu Manis Jangkar",
  "Bumbu Spekuk Cap Jangkar",
] as const;

export const cinnamonRawMaterialTypes = [
  "Kayu Manis",
  "Cengkeh",
  "Pala",
  "Kapulaga",
] as const;

export type CinnamonProductType = (typeof cinnamonProductTypes)[number];
export type CinnamonRawMaterialType = (typeof cinnamonRawMaterialTypes)[number];

export interface CinnamonMachineCounter {
  machineNumber: number | null;
  counter: number | null;
  /** True bila mesin mengalami masalah / error. */
  isError?: boolean;
}

export interface CinnamonProduction {
  operatorNames: string[];
  technicianNames: string[];
  machineCounters: CinnamonMachineCounter[];
  productionStaffNames: string[];
  rollCounts: number[];
  rollWeightsKg?: (number | null)[];
  responsibleName: string;
  products: {
    productType: CinnamonProductType;
    dus: number | null;
  }[];
  rawMaterials: {
    materialType: CinnamonRawMaterialType;
    kilograms: number | null;
  }[];
}
