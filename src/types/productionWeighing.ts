import { maizenaProductTypes } from "@/types/maizenaProduction";
import { saguProductTypes } from "@/types/saguProduction";
import { tapiocaProductTypes } from "@/types/tapiocaProduction";

/** All finished-product variants recorded in the daily weighing report. */
export const productionWeighingProductTypes = [
  ...maizenaProductTypes,
  ...saguProductTypes,
  ...tapiocaProductTypes,
] as const;

export type ProductionWeighingProductType =
  (typeof productionWeighingProductTypes)[number];

export interface ProductionPalletWeighing {
  palletLabel: string;
  quantityZak: number;
}

export interface ProductionProductWeighing {
  productType: ProductionWeighingProductType;
  palletRecords: ProductionPalletWeighing[];
}

export interface ProductionWeighing {
  products: ProductionProductWeighing[];
}
