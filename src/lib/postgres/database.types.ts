import type { QueryResultRow } from "pg";
import type {
  AttendanceStatus,
  AttendanceRole,
  DivisionId,
  EmployeeGender,
  ProductionTypeId,
} from "@/types/operations";
import type { Report, ReportStatus } from "@/types/report";
import type { Json } from "@/types/database";

export interface EmployeeRow extends QueryResultRow {
  employee_id: string;
  barcode: string;
  full_name: string;
  role: string;
  gender?: EmployeeGender | null;
  is_test_record: boolean;
  created_at: string;
}

export interface TerminalRow extends QueryResultRow {
  id: string;
  division_id: DivisionId;
  production_type_id: ProductionTypeId | null;
  location: string;
  is_active: boolean;
}

export interface AttendanceRow extends QueryResultRow {
  id: string;
  employee_id: string;
  division_id: DivisionId;
  production_type_id: ProductionTypeId | null;
  terminal_id: string | null;
  attendance_role: AttendanceRole | null;
  attendance_status: AttendanceStatus | null;
  notes: string | null;
  session_id: string | null;
  work_date: string;
  scanned_at: string;
  check_in_at?: string | null;
  check_out_at?: string | null;
  work_duration_minutes?: number | null;
  method: "barcode" | "manual";
  reviewed_at: string | null;
}

export interface OperationsReportRow extends QueryResultRow {
  id: string;
  report_number: string;
  report_name: string;
  department: Report["department"];
  division_id: DivisionId;
  report_type_slug: string | null;
  production_type_id: ProductionTypeId | null;
  report_date: string;
  submitted_by: string;
  status: ReportStatus;
  created_at: string;
  notes: string | null;
  payload: Json;
}

export interface LegacyReportRow extends QueryResultRow {
  id: number;
  report_number: string;
  report_type: string;
  report_name: string;
  department: "Produksi" | "Gudang" | "Operasional" | "Absensi";
  report_date: string;
  submitted_by: string;
  status: ReportStatus;
  created_at: string;
  updated_at: string;
  notes: string | null;
}

export interface WasteMaterialItemRow extends QueryResultRow {
  id: number;
  report_id: number;
  item_name: string;
  weight_kg: number | null;
  quantity: number;
  quantity_unit: "kg" | "bal";
  created_at: string;
}
