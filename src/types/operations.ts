import { MachineStockUsage, MachineThreadUsage } from "@/types/threadUsage";
import { WasteMaterialItem } from "@/types/wasteMaterial";
import { Report } from "@/types/report";
import { ProductionHandover } from "@/types/productionHandover";
import { KanjiReworkHandover } from "@/types/kanjiReworkHandover";
import { MaizenaProduction } from "@/types/maizenaProduction";
import { SaguProduction } from "@/types/saguProduction";
import { TapiocaProduction } from "@/types/tapiocaProduction";
import { ProductionMaterialUsage } from "@/types/productionMaterialUsage";
import { ProductionWeighing } from "@/types/productionWeighing";
import { SiftingReport } from "@/types/siftingReport";

export type DivisionId = "production" | "warehouse" | "operations" | "cleaning";
export type StaffAttendanceDivision = Extract<DivisionId, "warehouse" | "cleaning">;

export type ProductionTypeId =
  | "sagu"
  | "tapioka-1kg"
  | "tapioka-200gr"
  | "tapioka-500gr"
  | "tapioka-2kg"
  | "maizena"
  | "maizena-rk";

export function usesAttendanceRole(
  productionTypeId: ProductionTypeId | null | undefined,
) {
  return (
    productionTypeId === "maizena-rk" ||
    productionTypeId === "sagu" ||
    productionTypeId === "tapioka-1kg" ||
    productionTypeId === "tapioka-200gr" ||
    productionTypeId === "tapioka-500gr" ||
    productionTypeId === "tapioka-2kg"
  );
}

export const attendanceStatusOptions = [
  { value: "present", label: "Hadir" },
  { value: "permission", label: "Izin" },
  { value: "sick", label: "Sakit" },
  { value: "absent", label: "Alpa" },
] as const;

export type AttendanceStatus =
  (typeof attendanceStatusOptions)[number]["value"];

export const attendanceRoleOptions = [
  { value: "machine_operator", label: "Operator mesin" },
  { value: "technician", label: "Teknisi" },
  { value: "production_staff", label: "Staf produksi" },
] as const;

export type AttendanceRole = (typeof attendanceRoleOptions)[number]["value"];

export const employeePositionOptions = [
  "Staff Produksi",
  "Teknisi",
  "Operator Mesin",
  "Petugas Gudang",
  "Helper Gudang",
  "Petugas Kebersihan",
  "Tukang Kebun",
  "Press Plastik",
  "Lipat Karung",
  "Pallet Bahan Baku",
  "Helper Teknisi",
  "Sapu Mobil",
  "Ayak",
  "Forklift",
] as const;

export type EmployeePosition = (typeof employeePositionOptions)[number];

export interface Employee {
  id: string;
  barcode: string;
  name: string;
  role: string;
  isTestRecord?: boolean;
}

export interface AttendanceTerminal {
  id: string;
  divisionId: DivisionId;
  productionTypeId: ProductionTypeId | null;
  location: string;
}

export const attendanceEventOptions = [
  { value: "check_in", label: "Masuk (Check In)" },
  { value: "check_out", label: "Pulang (Check Out)" },
] as const;

export type AttendanceEventType =
  (typeof attendanceEventOptions)[number]["value"];

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  divisionId: DivisionId;
  productionTypeId?: ProductionTypeId;
  terminalId?: string;
  attendanceRole?: AttendanceRole;
  attendanceStatus?: AttendanceStatus;
  notes?: string;
  sessionId?: string;
  workDate: string;
  scannedAt: string;
  checkInAt?: string;
  checkOutAt?: string;
  workDurationMinutes?: number;
  method: "barcode" | "manual";
  reviewedAt?: string;
}

export interface ManualAttendanceSubmission {
  employeeId: string;
  divisionId: StaffAttendanceDivision;
  workDate: string;
  attendanceStatus: AttendanceStatus;
  notes?: string;
}

export interface OperationsReport extends Report {
  divisionId: DivisionId;
  reportTypeSlug?: string;
  productionTypeId?: ProductionTypeId;
  machineUsage?: MachineThreadUsage[];
  bagUsage?: MachineStockUsage[];
  productionHandover?: ProductionHandover;
  kanjiReworkHandover?: KanjiReworkHandover;
  maizenaProduction?: MaizenaProduction;
  saguProduction?: SaguProduction;
  tapiocaProduction?: TapiocaProduction;
  productionMaterialUsage?: ProductionMaterialUsage;
  productionWeighing?: ProductionWeighing;
  siftingReport?: SiftingReport;
  materials?: WasteMaterialItem[];
}

export interface OperationsData {
  employees: Employee[];
  terminals: AttendanceTerminal[];
  attendance: AttendanceRecord[];
  reports: OperationsReport[];
}

export interface DeletedReportVaultEntry {
  id: string;
  source: "operations" | "legacy_waste";
  reportType: string;
  reportName: string;
  reportNumber: string;
  reportDate: string;
  submittedBy: string;
  status: Report["status"];
  deletedAt: string;
  expiresAt: string;
}

export type ReportStatusAction = "approve" | "request-revision" | "collect";
