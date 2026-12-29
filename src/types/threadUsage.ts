import { Report } from "@/types/report";

export const threadColors = [
  "Hijau",
  "Putih",
  "Ungu",
  "Orange",
  "Kuning",
  "Merah",
  "Biru",
] as const;

export type ThreadColor = (typeof threadColors)[number];

/** Pengelompokan varian produksi pada Pemakaian Benang dan Pemakaian Karung. */
export const machineUsageVariantOptions = ["1 kg", "500 gr", "2 kg"] as const;

export type MachineUsageVariant = (typeof machineUsageVariantOptions)[number];

export interface MachineUsageSlot {
  key: string;
  machine: number;
  variant: MachineUsageVariant;
}

/**
 * Daftar slot mesin per varian produksi:
 * - Produksi 1 kg   : M1–M7
 * - Produksi 500 gr : M3, M8, M11
 * - Produksi 2 kg   : M7
 */
export const machineUsageSlots: readonly MachineUsageSlot[] = [
  { key: "1kg-M1", machine: 1, variant: "1 kg" },
  { key: "1kg-M2", machine: 2, variant: "1 kg" },
  { key: "1kg-M3", machine: 3, variant: "1 kg" },
  { key: "1kg-M4", machine: 4, variant: "1 kg" },
  { key: "1kg-M5", machine: 5, variant: "1 kg" },
  { key: "1kg-M6", machine: 6, variant: "1 kg" },
  { key: "1kg-M7", machine: 7, variant: "1 kg" },
  { key: "500gr-M3", machine: 3, variant: "500 gr" },
  { key: "500gr-M8", machine: 8, variant: "500 gr" },
  { key: "500gr-M11", machine: 11, variant: "500 gr" },
  { key: "2kg-M7", machine: 7, variant: "2 kg" },
] as const;

export function isMachineUsageVariant(
  value: unknown,
): value is MachineUsageVariant {
  return (
    typeof value === "string" &&
    (machineUsageVariantOptions as readonly string[]).includes(value)
  );
}

export interface MachineStockUsage {
  machine: number;
  variant?: MachineUsageVariant;
  openingStock: number;
  added: number;
  used: number;
  remaining: number;
  /** Jumlah kekurangan stok (baris Kurang). Opsional agar laporan lama tetap kompatibel. */
  shortage?: number;
  /** Jumlah kelebihan stok (baris Lebih). Opsional agar laporan lama tetap kompatibel. */
  surplus?: number;
}

export interface MachineThreadUsage extends MachineStockUsage {
  color?: ThreadColor;
}

export type ThreadUsageInput = MachineThreadUsage;

export interface ThreadUsageReport extends Report {
  machineUsage: MachineThreadUsage[];
}
