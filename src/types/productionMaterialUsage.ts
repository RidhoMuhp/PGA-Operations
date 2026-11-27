/** Bahan baku yang dicatat pada laporan pemakaian harian produksi. */
export const productionMaterialTypes = [
  "SPM",
  "CAM",
  "Mekar Mas",
  "Sagu",
  "Tereos",
] as const;

export type ProductionMaterialType = (typeof productionMaterialTypes)[number];

export interface ProductionMaterialMachineUsage {
  machineNumber: number;
  openingStock: number;
  palletQuantities: number[];
  used: number;
  remaining: number;
}

export interface ProductionMaterialTypeUsage {
  materialType: ProductionMaterialType;
  machines: ProductionMaterialMachineUsage[];
}

export interface ProductionMaterialUsage {
  materials: ProductionMaterialTypeUsage[];
}
