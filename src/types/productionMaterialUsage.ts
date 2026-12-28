/** Bahan baku yang dicatat pada laporan pemakaian harian produksi. */
export const productionMaterialTypes = [
  "SPM",
  "CAM",
  "Mekar Mas",
  "Sagu",
  "Tereos",
  "Terong",
  "Mayora",
  "BMN",
] as const;

export type ProductionMaterialType = (typeof productionMaterialTypes)[number];

/** Pilihan varian produk yang dapat dipilih per mesin pada Pemakaian Bahan Baku. */
export const productionMaterialVariantOptions = [
  { value: "1 kg", label: "1 kg" },
  { value: "500 gr", label: "500 gr" },
  { value: "2 kg", label: "2 kg" },
  { value: "200 gr", label: "200 gr" },
  { value: "Sagu", label: "Sagu" },
  { value: "MRK 200 gr", label: "MRK 200 gr (Maizena RK)" },
  { value: "MRK 1 kg", label: "MRK 1 kg (Maizena RK)" },
] as const;

export const productionMaterialVariants = productionMaterialVariantOptions.map(
  (option) => option.value,
) as readonly (typeof productionMaterialVariantOptions)[number]["value"][];

export type ProductionMaterialVariant =
  (typeof productionMaterialVariantOptions)[number]["value"];

export interface ProductionMaterialMachineUsage {
  machineNumber: number;
  productVariant?: ProductionMaterialVariant | null;
  openingStock: number;
  palletQuantities: number[];
  used: number;
  remaining: number;
}

export interface ProductionMaterialTypeUsage {
  materialType: ProductionMaterialType;
  machines: ProductionMaterialMachineUsage[];
}

export interface ProductionMaterialVariantUsage {
  variant: ProductionMaterialVariant;
  materials: ProductionMaterialTypeUsage[];
}

export interface ProductionMaterialUsage {
  materials: ProductionMaterialTypeUsage[];
  variantEntries?: ProductionMaterialVariantUsage[];
}
