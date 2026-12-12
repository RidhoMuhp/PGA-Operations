export const siftingOutputBrandOptions = [
  "Kanji 200 gr",
  "Kanji 1/2 kg",
  "Kanji 1 kg",
  "Kanji 2 kg",
  "Maizena RK",
  "Sagu Merpati",
] as const;

export const siftingOutputUnitOptions = [
  { value: "zak", label: "Zak" },
  { value: "dus", label: "Dus" },
] as const;

export type SiftingOutputUnit =
  (typeof siftingOutputUnitOptions)[number]["value"];

export interface SiftingReportItem {
  brand: string;
  kanjiSacks: number;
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
