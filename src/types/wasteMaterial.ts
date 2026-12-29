import { Report } from "@/types/report";

export const wasteMaterialTypes = [
  "Karung bekas 25 kg",
  "Karung bekas 50 kg",
  "Kardus bekas",
  "Plastik daun bekas",
  "Plastik PE bekas",
  "Reject PE",
  "Kanji Ayakan",
] as const;

export type WasteMaterialType = (typeof wasteMaterialTypes)[number];
export type WasteMaterialUnit = "kg" | "bal";

export interface WasteMaterialItem {
  itemName: WasteMaterialType;
  quantity: number;
  quantityUnit: WasteMaterialUnit;
  weightKg?: number;
}

export type WasteMaterialReport = Omit<Report, "department"> & {
  department: "Produksi" | "Gudang" | "Operasional";
  materials: WasteMaterialItem[];
};

export interface WasteMaterialSubmission {
  reportDate: string;
  submittedBy?: string;
  department: "Produksi" | "Gudang" | "Operasional";
  status: "draft" | "submitted";
  notes: string;
  materials: WasteMaterialItem[];
}
