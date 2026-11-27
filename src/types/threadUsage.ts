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

export interface MachineStockUsage {
  machine: number;
  openingStock: number;
  added: number;
  used: number;
  remaining: number;
}

export interface MachineThreadUsage extends MachineStockUsage {
  color?: ThreadColor;
}

export type ThreadUsageInput = MachineThreadUsage;

export interface ThreadUsageReport extends Report {
  machineUsage: MachineThreadUsage[];
}
