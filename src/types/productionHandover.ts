import { Report } from "@/types/report";

export const handoverProductTypes = [
  "1 kg",
  "500 gr",
  "2 kg",
  "Jelek / Tertolak",
  "Maizena 200 gr",
  "Maizena 1 kg",
  "Sagu Merpati",
  "Total Kanji Perbaikan",
] as const;

export type HandoverProductType = (typeof handoverProductTypes)[number];

export interface ProductionHandoverRecording {
  time: string;
  giver: string;
  receiver: string;
}

export interface ProductionHandoverItem {
  productType: HandoverProductType;
  quantities: (number | null)[];
  notes: string;
}

export interface ProductionHandover {
  giver: string;
  receiver: string;
  quantityColumnCount: number;
  recordings?: ProductionHandoverRecording[];
  items: ProductionHandoverItem[];
}

export interface ProductionHandoverReport extends Report {
  productionHandover: ProductionHandover;
}
