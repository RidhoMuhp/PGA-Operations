import { MachineStockUsage, MachineThreadUsage } from "@/types/threadUsage";
import { WasteMaterialItem } from "@/types/wasteMaterial";
import { Report } from "@/types/report";
import { ProductionHandover } from "@/types/productionHandover";
import { KanjiReworkHandover } from "@/types/kanjiReworkHandover";
import { MaizenaProduction } from "@/types/maizenaProduction";
import { SaguProduction } from "@/types/saguProduction";
import { CinnamonProduction } from "@/types/cinnamonProduction";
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
  | "maizena-rk"
  | "kayu-manis";

export function usesAttendanceRole(
  productionTypeId: ProductionTypeId | null | undefined,
) {
  return (
    productionTypeId === "maizena-rk" ||
    productionTypeId === "sagu" ||
    productionTypeId === "kayu-manis" ||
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
  { value: "packing", label: "Packing" },
  { value: "tumpah", label: "Tumpah" },
  { value: "pallet_output", label: "Pallet hasil" },
  { value: "pallet_material", label: "Pallet bahan baku" },
  { value: "machine_operator", label: "Operator mesin" },
  { value: "technician", label: "Teknisi" },
  { value: "production_staff", label: "Staf produksi" },
] as const;

export const activeAttendanceRoleOptions = [
  { value: "packing", label: "Packing" },
  { value: "tumpah", label: "Tumpah" },
  { value: "pallet_output", label: "Pallet hasil" },
  { value: "machine_operator", label: "Operator mesin" },
] as const;

export type AttendanceRole = (typeof attendanceRoleOptions)[number]["value"];

export const employeePositionOptions = [
  "Packing",
  "Tumpah",
  "Pallet Hasil",
  "Teknisi",
  "Checker",
  "Operator Mesin",
  "Staff Produksi",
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

export const employeeGenderOptions = ["Laki-laki", "Perempuan"] as const;

export type EmployeeGender = (typeof employeeGenderOptions)[number];

export function isEmployeeGender(value: unknown): value is EmployeeGender {
  return (
    typeof value === "string" &&
    (employeeGenderOptions as readonly string[]).includes(value)
  );
}

export interface Employee {
  id: string;
  barcode: string;
  name: string;
  role: string;
  gender?: EmployeeGender | null;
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

export interface DevManualAttendanceSubmission {
  employeeId: string;
  terminalId: string;
  workDate: string;
  checkInAt: string;
  checkOutAt?: string | null;
  attendanceRole?: AttendanceRole;
  workMachine?: string;
  notes?: string;
}

export interface AttendanceTransferPayload {
  terminalId: string;
  attendanceRole?: AttendanceRole;
  workMachine?: string;
  transferAt: string;
  checkOutAt?: string | null;
}

export type AttendanceRecordUpdatePayload = Pick<
  AttendanceRecord,
  | "employeeId"
  | "workDate"
  | "scannedAt"
  | "attendanceRole"
  | "attendanceStatus"
  | "notes"
> & {
  terminalId?: string;
  checkOutAt?: string | null;
  transferTo?: AttendanceTransferPayload;
};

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
  cinnamonProduction?: CinnamonProduction;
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
