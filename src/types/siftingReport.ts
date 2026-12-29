/** Pilihan jenis hasil ayakan (Food / Non Food). */
export const siftingCategoryOptions = ["Food", "Non Food"] as const;

export type SiftingCategory = (typeof siftingCategoryOptions)[number];

/** @deprecated Pilihan merek hasil lama, dipertahankan untuk kompatibilitas laporan historis. */
export const siftingOutputBrandOptions = siftingCategoryOptions;

export const siftingOutputUnitOptions = [
  { value: "zak", label: "Zak" },
  { value: "dus", label: "Dus" },
] as const;

export type SiftingOutputUnit =
  (typeof siftingOutputUnitOptions)[number]["value"];

export interface SiftingReportItem {
  /** Kosong pada format baru; tetap terisi pada laporan historis. */
  brand: string;
  /** 0 pada format baru; tetap terisi pada laporan historis. */
  kanjiSacks: number;
  /** Jenis ayakan: "Food" atau "Non Food" (atau nama merek lama untuk laporan historis). */
  outputBrand: string;
  siftedOutput: number;
  outputUnit: SiftingOutputUnit;
  notes: string;
}

export interface SiftingReport {
  staffNames: string[];
  items: SiftingReportItem[];
  notes: string;
}
