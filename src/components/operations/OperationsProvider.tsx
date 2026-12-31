"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ReactNode } from "react";
import { attendanceStatusOptions, isEmployeeGender } from "@/types/operations";
import type {
  AttendanceEventType,
  AttendanceRole,
  AttendanceRecord,
  AttendanceRecordUpdatePayload,
  AttendanceTerminal,
  DevManualAttendanceSubmission,
  Employee,
  EmployeeGender,
  ManualAttendanceSubmission,
  OperationsData,
  OperationsReport,
  ReportStatusAction,
} from "@/types/operations";
import type { WasteMaterialSubmission } from "@/types/wasteMaterial";
import { getLocalDateString } from "@/data/mockOperations";
import { notifyPayrollSourceUpdated } from "@/lib/payroll/usePayrollLiveSync";
import {
  isMachineUsageVariant,
  machineUsageSlots,
  type MachineStockUsage,
} from "@/types/threadUsage";
import { OperationsApiError } from "@/lib/operationsApiError";
import { isValidReportApprovalsValue } from "@/lib/reportApprovals";
import {
  parseKanjiReworkHandover,
  parseMaizenaProduction,
  parseProductionHandover,
  parseProductionMaterialUsage,
  parseProductionWeighing,
  parseSaguProduction,
  parseSiftingReport,
  parseTapiocaProduction,
} from "@/lib/operationsValidation";

interface AttendanceResult {
  success: boolean;
  message: string;
  record?: AttendanceRecord;
}

interface ReportUpdateResult {
  success: boolean;
  message: string;
  report?: OperationsReport;
}

export interface ReportNotification {
  id: string;
  reportName: string;
  message: string;
  createdAt: string;
  isRead: boolean;
}

interface OperationsContextValue {
  data: OperationsData;
  ready: boolean;
  persistenceError: string;
  notifications: ReportNotification[];
  toastNotification: ReportNotification | null;
  dismissToastNotification: () => void;
  markNotificationsRead: () => void;
  registerEmployee: (
    name: string,
    role?: string,
    gender?: EmployeeGender | null,
  ) => Promise<Employee>;
  updateEmployee: (
    employeeId: string,
    name: string,
    role?: string,
    gender?: EmployeeGender | null,
  ) => Promise<Employee>;
  deleteEmployee: (employeeId: string) => Promise<{ deletedAttendanceCount: number }>;
  recordAttendance: (
    barcode: string,
    terminalId: string,
    attendanceRole?: AttendanceRole,
    attendanceType?: AttendanceEventType,
    workMachine?: string,
  ) => Promise<AttendanceResult>;
  createManualAttendance: (
    record: ManualAttendanceSubmission,
  ) => Promise<AttendanceRecord>;
  createDevManualAttendance: (
    record: DevManualAttendanceSubmission,
  ) => Promise<AttendanceRecord>;
  updateAttendanceRecord: (
    recordId: string,
    record: AttendanceRecordUpdatePayload,
  ) => Promise<AttendanceRecord>;
  deleteAttendanceRecord: (recordId: string) => Promise<void>;
  saveReport: (
    report: Omit<OperationsReport, "id" | "reportNumber" | "createdAt">,
  ) => Promise<OperationsReport>;
  updateReport: (
    reportId: string,
    report: Omit<OperationsReport, "id" | "reportNumber" | "createdAt">,
  ) => Promise<OperationsReport>;
  deleteReport: (reportId: string) => Promise<void>;
  restoreDeletedReport: (vaultEntryId: string) => Promise<OperationsReport>;
  createWasteReport: (report: WasteMaterialSubmission) => Promise<OperationsReport>;
  updateWasteReport: (
    reportId: string,
    report: WasteMaterialSubmission,
  ) => Promise<OperationsReport>;
  deleteWasteReport: (reportId: string) => Promise<void>;
  updateReportStatus: (
    reportId: string,
    action: ReportStatusAction,
    notes?: string,
  ) => Promise<ReportUpdateResult>;
}

const emptyData: OperationsData = {
  employees: [],
  terminals: [],
  attendance: [],
  reports: [],
};

const OperationsContext = createContext<OperationsContextValue | null>(null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isEmployee(value: unknown): value is Employee {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.barcode === "string" &&
    typeof value.name === "string" &&
    typeof value.role === "string" &&
    (value.gender === undefined ||
      value.gender === null ||
      isEmployeeGender(value.gender)) &&
    (value.isTestRecord === undefined || typeof value.isTestRecord === "boolean")
  );
}

function isTerminal(value: unknown): value is AttendanceTerminal {
  if (!isRecord(value)) return false;
  const validDivisions = ["production", "warehouse", "operations", "cleaning"];
  const isProductionTerminal = value.divisionId === "production";
  return (
    typeof value.id === "string" &&
    typeof value.divisionId === "string" &&
    validDivisions.includes(value.divisionId) &&
    (isProductionTerminal
      ? typeof value.productionTypeId === "string"
      : value.productionTypeId === null) &&
    typeof value.location === "string"
  );
}

function isMachineStockUsage(value: unknown): value is MachineStockUsage[] {
  if (!Array.isArray(value)) return false;
  const rowsValid = value.every(
    (row) =>
      isRecord(row) &&
      Number.isInteger(row.machine) &&
      Number(row.machine) >= 1 &&
      Number(row.machine) <= 11 &&
      (row.variant === undefined || isMachineUsageVariant(row.variant)) &&
      Number.isInteger(row.openingStock) &&
      Number.isInteger(row.added) &&
      Number.isInteger(row.used) &&
      Number.isInteger(row.remaining) &&
      (row.shortage === undefined ||
        (Number.isInteger(row.shortage) && Number(row.shortage) >= 0)) &&
      (row.surplus === undefined ||
        (Number.isInteger(row.surplus) && Number(row.surplus) >= 0)) &&
      Number(row.openingStock) >= 0 &&
      Number(row.added) >= 0 &&
      Number(row.used) >= 0 &&
      Number(row.remaining) >= 0 &&
      (Number(row.used) ===
        Number(row.openingStock) +
          Number(row.added) -
          Number(row.shortage ?? 0) +
          Number(row.surplus ?? 0) -
          Number(row.remaining) ||
        Number(row.remaining) ===
          Number(row.openingStock) + Number(row.added) - Number(row.used)),
  );
  if (!rowsValid) return false;
  const matchesGrouped =
    value.length === machineUsageSlots.length &&
    value.every(
      (row, index) =>
        row.machine === machineUsageSlots[index].machine &&
        (row.variant === undefined ||
          row.variant === machineUsageSlots[index].variant),
    );
  const matchesLegacy =
    value.length === 11 &&
    value.every((row, index) => row.machine === index + 1);
  return matchesGrouped || matchesLegacy;
}

function isAttendanceRecord(value: unknown): value is AttendanceRecord {
  if (!isRecord(value)) return false;
  const validAttendanceStatus = attendanceStatusOptions.some(
    (option) => option.value === value.attendanceStatus,
  );
  return (
    typeof value.id === "string" &&
    typeof value.employeeId === "string" &&
    ["production", "warehouse", "operations", "cleaning"].includes(String(value.divisionId)) &&
    typeof value.workDate === "string" &&
    typeof value.scannedAt === "string" &&
    (value.checkInAt === undefined || typeof value.checkInAt === "string") &&
    (value.checkOutAt === undefined || typeof value.checkOutAt === "string") &&
    (value.workDurationMinutes === undefined ||
      (typeof value.workDurationMinutes === "number" &&
        Number.isInteger(value.workDurationMinutes) &&
        value.workDurationMinutes >= 0)) &&
    (value.method === "barcode" || value.method === "manual") &&
    (value.productionTypeId === undefined || typeof value.productionTypeId === "string") &&
    (value.terminalId === undefined || typeof value.terminalId === "string") &&
    (value.attendanceRole === undefined ||
      [
        "machine_operator",
        "technician",
        "packing",
        "tumpah",
        "pallet_output",
        "pallet_material",
        "production_staff",
      ].includes(
        String(value.attendanceRole),
      )) &&
    (value.attendanceStatus === undefined || validAttendanceStatus) &&
    (value.notes === undefined || typeof value.notes === "string") &&
    (value.sessionId === undefined || typeof value.sessionId === "string") &&
    (value.reviewedAt === undefined || typeof value.reviewedAt === "string")
  );
}

function isOperationsReport(value: unknown): value is OperationsReport {
  if (!isRecord(value)) return false;
  const materialsValid =
    value.materials === undefined ||
    (Array.isArray(value.materials) &&
      value.materials.every(
        (item) =>
          isRecord(item) &&
          typeof item.itemName === "string" &&
          typeof item.quantity === "number" &&
          Number.isFinite(item.quantity) &&
          item.quantity > 0 &&
          (item.quantityUnit === "kg" || item.quantityUnit === "bal") &&
          (item.weightKg === undefined || typeof item.weightKg === "number"),
      ));
  const bagUsageValid =
    value.bagUsage === undefined || isMachineStockUsage(value.bagUsage);
  const productionHandoverValid =
    value.productionHandover === undefined ||
    parseProductionHandover(value.productionHandover) !== null;
  const kanjiReworkHandoverValid =
    value.kanjiReworkHandover === undefined ||
    parseKanjiReworkHandover(value.kanjiReworkHandover) !== null;
  const maizenaProductionValid =
    value.maizenaProduction === undefined ||
    parseMaizenaProduction(value.maizenaProduction) !== null;
  const saguProductionValid =
    value.saguProduction === undefined ||
    parseSaguProduction(value.saguProduction) !== null;
  const tapiocaProductionValid =
    value.tapiocaProduction === undefined ||
    parseTapiocaProduction(value.tapiocaProduction) !== null;
  const productionMaterialUsageValid =
    value.productionMaterialUsage === undefined ||
    parseProductionMaterialUsage(value.productionMaterialUsage) !== null;
  const productionWeighingValid =
    value.productionWeighing === undefined ||
    parseProductionWeighing(value.productionWeighing) !== null;
  const siftingReportValid =
    value.siftingReport === undefined ||
    parseSiftingReport(value.siftingReport) !== null;
  const approvalsValid = isValidReportApprovalsValue(value.approvals);
  return (
    typeof value.id === "string" &&
    typeof value.reportNumber === "string" &&
    typeof value.reportName === "string" &&
    typeof value.department === "string" &&
    ["production", "warehouse", "operations", "cleaning"].includes(String(value.divisionId)) &&
    typeof value.reportDate === "string" &&
    typeof value.submittedBy === "string" &&
    typeof value.createdAt === "string" &&
    ["draft", "submitted", "under_review", "revision_requested", "approved", "collected"].includes(
      String(value.status),
    ) &&
    materialsValid &&
    bagUsageValid &&
    productionHandoverValid &&
    kanjiReworkHandoverValid &&
    maizenaProductionValid &&
    saguProductionValid &&
    tapiocaProductionValid &&
    productionMaterialUsageValid &&
    productionWeighingValid &&
    siftingReportValid &&
    approvalsValid
  );
}

function isOperationsData(value: unknown): value is OperationsData {
  return (
    isRecord(value) &&
    Array.isArray(value.employees) &&
    value.employees.every(isEmployee) &&
    Array.isArray(value.terminals) &&
    value.terminals.every(isTerminal) &&
    Array.isArray(value.attendance) &&
    value.attendance.every(isAttendanceRecord) &&
    Array.isArray(value.reports) &&
    value.reports.every(isOperationsReport)
  );
}

function errorMessage(payload: unknown, status: number): string {
  if (isRecord(payload) && typeof payload.error === "string") return payload.error;
  if (isRecord(payload) && typeof payload.message === "string") return payload.message;
  return `Permintaan database gagal (HTTP ${status}).`;
}

function errorDetails(payload: unknown): string[] {
  if (!isRecord(payload) || !Array.isArray(payload.details)) return [];
  return payload.details.filter(
    (item): item is string => typeof item === "string" && item.trim().length > 0,
  );
}

function apiErrorFromPayload(payload: unknown, status: number): OperationsApiError {
  return new OperationsApiError(
    errorMessage(payload, status),
    errorDetails(payload),
    status,
  );
}

function formatErrorForBanner(error: unknown, fallback: string): string {
  if (error instanceof OperationsApiError) {
    if (error.details.length > 0) {
      const preview = error.details.slice(0, 3).join("; ");
      const suffix =
        error.details.length > 3
          ? ` (+${error.details.length - 3} lainnya)`
          : "";
      return `${error.message} ${preview}${suffix}`;
    }
    return error.message || fallback;
  }
  return errorText(error, fallback);
}

async function responseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function OperationsProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<OperationsData>(emptyData);
  const [ready, setReady] = useState(false);
  const [persistenceError, setPersistenceError] = useState("");
  const [notifications, setNotifications] = useState<ReportNotification[]>([]);
  const [toastNotification, setToastNotification] =
    useState<ReportNotification | null>(null);

  const notifyReportSubmitted = useCallback((report: OperationsReport) => {
    if (report.status !== "submitted") return;

    const notification: ReportNotification = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      reportName: report.reportName,
      message: "Laporan berhasil disubmit.",
      createdAt: new Date().toISOString(),
      isRead: false,
    };
    setNotifications((current) => [notification, ...current].slice(0, 20));
    setToastNotification(notification);
    window.setTimeout(() => {
      setToastNotification((current) =>
        current?.id === notification.id ? null : current,
      );
    }, 5000);
  }, []);

  const dismissToastNotification = useCallback(() => {
    setToastNotification(null);
  }, []);

  const markNotificationsRead = useCallback(() => {
    setNotifications((current) =>
      current.map((notification) =>
        notification.isRead ? notification : { ...notification, isRead: true },
      ),
    );
  }, []);

  useEffect(() => {
    if (window.location.pathname === "/login") return;

    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/operations", { cache: "no-store" });
        const payload = await responseJson(response);
        if (!response.ok) throw new Error(errorMessage(payload, response.status));
        if (!isOperationsData(payload)) {
          throw new Error("Respons database operasi memiliki format yang tidak valid.");
        }
        if (active) {
          setData(payload);
          setPersistenceError("");
        }
      } catch (error) {
        if (active) {
          setPersistenceError(errorText(error, "Koneksi ke database operasi gagal."));
        }
      } finally {
        if (active) setReady(true);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const registerEmployee = useCallback<OperationsContextValue["registerEmployee"]>(
    async (name, role, gender) => {
      try {
        const response = await fetch("/api/operations/employees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            ...(role ? { role } : {}),
            ...(gender !== undefined ? { gender } : {}),
          }),
        });
        const payload = await responseJson(response);
        if (!response.ok) throw new Error(errorMessage(payload, response.status));
        if (!isRecord(payload) || !isEmployee(payload.employee)) {
          throw new Error("Respons pendaftaran pegawai tidak valid.");
        }
        const employee = payload.employee;
        setData((current) => ({
          ...current,
          employees: [...current.employees, employee].sort((a, b) =>
            a.id.localeCompare(b.id),
          ),
        }));
        setPersistenceError("");
        return employee;
      } catch (error) {
        const message = errorText(error, "Pendaftaran pegawai gagal disimpan.");
        setPersistenceError(message);
        throw new Error(message);
      }
    },
    [],
  );

  const updateEmployee = useCallback<OperationsContextValue["updateEmployee"]>(
    async (employeeId, name, role, gender) => {
      try {
        const response = await fetch(
          `/api/operations/employees/${encodeURIComponent(employeeId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name,
              ...(role ? { role } : {}),
              ...(gender !== undefined ? { gender } : {}),
            }),
          },
        );
        const payload = await responseJson(response);
        if (!response.ok) throw new Error(errorMessage(payload, response.status));
        if (!isRecord(payload) || !isEmployee(payload.employee)) {
          throw new Error("Respons perubahan pegawai dari database tidak valid.");
        }

        const updatedEmployee = payload.employee;
        setData((current) => ({
          ...current,
          employees: current.employees.map((employee) =>
            employee.id === updatedEmployee.id ? updatedEmployee : employee,
          ),
        }));
        setPersistenceError("");
        return updatedEmployee;
      } catch (error) {
        const message = errorText(error, "Pegawai gagal diperbarui.");
        setPersistenceError(message);
        throw new Error(message);
      }
    },
    [],
  );

  const deleteEmployee = useCallback<OperationsContextValue["deleteEmployee"]>(
    async (employeeId) => {
      try {
        const response = await fetch(
          `/api/operations/employees/${encodeURIComponent(employeeId)}`,
          { method: "DELETE" },
        );
        const payload = await responseJson(response);
        if (!response.ok) throw new Error(errorMessage(payload, response.status));
        if (!isRecord(payload) || payload.success !== true) {
          throw new Error("Respons penghapusan pegawai tidak valid.");
        }

        const deletedAttendanceCount =
          typeof payload.deletedAttendanceCount === "number" &&
          Number.isFinite(payload.deletedAttendanceCount) &&
          payload.deletedAttendanceCount >= 0
            ? payload.deletedAttendanceCount
            : 0;

        setData((current) => ({
          ...current,
          employees: current.employees.filter((employee) => employee.id !== employeeId),
          attendance: current.attendance.filter((record) => record.employeeId !== employeeId),
        }));
        setPersistenceError("");
        return { deletedAttendanceCount };
      } catch (error) {
        const message = errorText(error, "Pegawai gagal dihapus.");
        setPersistenceError(message);
        throw new Error(message);
      }
    },
    [],
  );

  const recordAttendance = useCallback<OperationsContextValue["recordAttendance"]>(
    async (barcode, terminalId, attendanceRole, attendanceType, workMachine) => {
      try {
        const response = await fetch("/api/operations/attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            barcode,
            terminalId,
            ...(attendanceRole ? { attendanceRole } : {}),
            ...(attendanceType ? { attendanceType } : {}),
            ...(workMachine?.trim() ? { workMachine: workMachine.trim() } : {}),
            workDate: getLocalDateString(),
          }),
        });
        const payload = await responseJson(response);
        if (!response.ok) {
          const message = errorMessage(payload, response.status);
          if (response.status >= 500) setPersistenceError(message);
          return { success: false, message };
        }
        if (
          !isRecord(payload) ||
          payload.success !== true ||
          typeof payload.message !== "string" ||
          !isAttendanceRecord(payload.record)
        ) {
          throw new Error("Respons scan dari database tidak valid.");
        }
        const record = payload.record;
        const closedRecords = Array.isArray(payload.closedRecords)
          ? payload.closedRecords.filter(isAttendanceRecord)
          : [];
        const closedById = new Map(
          closedRecords.map((closedItem) => [closedItem.id, closedItem]),
        );

        setData((current) => {
          const seenIds = new Set<string>();
          const updatedList = current.attendance.map((item) => {
            if (item.id === record.id) {
              seenIds.add(item.id);
              return record;
            }
            const closedMatch = closedById.get(item.id);
            if (closedMatch) {
              seenIds.add(item.id);
              return closedMatch;
            }
            return item;
          });
          const missingRecords: AttendanceRecord[] = [];
          if (!seenIds.has(record.id)) {
            missingRecords.push(record);
            seenIds.add(record.id);
          }
          for (const closedItem of closedRecords) {
            if (!seenIds.has(closedItem.id)) {
              missingRecords.push(closedItem);
              seenIds.add(closedItem.id);
            }
          }
          return {
            ...current,
            attendance:
              missingRecords.length > 0
                ? [...missingRecords, ...updatedList]
                : updatedList,
          };
        });
        setPersistenceError("");
        notifyPayrollSourceUpdated("barcode_attendance");
        return {
          success: true,
          message: payload.message,
          record,
        };
      } catch (error) {
        const message = errorText(error, "Scan gagal disimpan ke database.");
        setPersistenceError(message);
        return { success: false, message };
      }
    },
    [],
  );

  const createManualAttendance = useCallback<
    OperationsContextValue["createManualAttendance"]
  >(
    async (record) => {
      try {
        const response = await fetch("/api/operations/attendance/manual", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(record),
        });
        const payload = await responseJson(response);
        if (!response.ok) throw new Error(errorMessage(payload, response.status));
        if (!isRecord(payload) || !isAttendanceRecord(payload.record)) {
          throw new Error("Respons absensi manual dari database tidak valid.");
        }

        const savedRecord = payload.record;
        setData((current) => ({
          ...current,
          attendance: [savedRecord, ...current.attendance],
        }));
        setPersistenceError("");
        notifyPayrollSourceUpdated("manual_attendance");
        return savedRecord;
      } catch (error) {
        const message = errorText(error, "Absensi manual gagal disimpan.");
        setPersistenceError(message);
        throw new Error(message);
      }
    },
    [],
  );

  const createDevManualAttendance = useCallback<
    OperationsContextValue["createDevManualAttendance"]
  >(
    async (record) => {
      const response = await fetch("/api/operations/attendance/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      });
      const payload = await responseJson(response);
      if (!response.ok) {
        const message = errorMessage(payload, response.status);
        if (response.status >= 500) setPersistenceError(message);
        throw new Error(message);
      }
      if (!isRecord(payload) || !isAttendanceRecord(payload.record)) {
        throw new Error("Respons absensi manual dari database tidak valid.");
      }

      const savedRecord = payload.record;
      const closedRecords = Array.isArray(payload.closedRecords)
        ? payload.closedRecords.filter(isAttendanceRecord)
        : [];
      const closedById = new Map(
        closedRecords.map((closedItem) => [closedItem.id, closedItem]),
      );
      setData((current) => {
        const updatedList = current.attendance.map(
          (item) => closedById.get(item.id) ?? item,
        );
        return {
          ...current,
          attendance: [savedRecord, ...updatedList],
        };
      });
      setPersistenceError("");
      notifyPayrollSourceUpdated("dev_manual_attendance");
      return savedRecord;
    },
    [],
  );

  const updateAttendanceRecord = useCallback<
    OperationsContextValue["updateAttendanceRecord"]
  >(
    async (recordId, record) => {
      try {
        const response = await fetch(
          `/api/operations/attendance/${encodeURIComponent(recordId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(record),
          },
        );
        const payload = await responseJson(response);
        if (!response.ok) {
          const message = errorMessage(payload, response.status);
          if (response.status >= 500) setPersistenceError(message);
          throw new Error(message);
        }
        if (!isRecord(payload) || !isAttendanceRecord(payload.record)) {
          throw new Error("Respons perubahan absensi tidak valid.");
        }

        const updatedRecord = payload.record;
        const createdRecord = isAttendanceRecord(payload.createdRecord)
          ? payload.createdRecord
          : null;
        setData((current) => {
          const nextAttendance = current.attendance.map((currentRecord) =>
            currentRecord.id === updatedRecord.id ? updatedRecord : currentRecord,
          );
          if (
            createdRecord &&
            !nextAttendance.some((item) => item.id === createdRecord.id)
          ) {
            return {
              ...current,
              attendance: [createdRecord, ...nextAttendance],
            };
          }
          return {
            ...current,
            attendance: nextAttendance,
          };
        });
        setPersistenceError("");
        notifyPayrollSourceUpdated(
          createdRecord ? "attendance_transfer" : "attendance_updated",
        );
        return updatedRecord;
      } catch (error) {
        const message = errorText(error, "Catatan absensi gagal diperbarui.");
        throw new Error(message);
      }
    },
    [],
  );

  const deleteAttendanceRecord = useCallback<
    OperationsContextValue["deleteAttendanceRecord"]
  >(
    async (recordId) => {
      try {
        const response = await fetch(
          `/api/operations/attendance/${encodeURIComponent(recordId)}`,
          { method: "DELETE" },
        );
        const payload = await responseJson(response);
        if (!response.ok) {
          const message = errorMessage(payload, response.status);
          if (response.status >= 500) setPersistenceError(message);
          throw new Error(message);
        }
        if (!isRecord(payload) || payload.success !== true) {
          throw new Error("Respons penghapusan absensi tidak valid.");
        }

        const reopenedRecord = isAttendanceRecord(payload.reopenedRecord)
          ? payload.reopenedRecord
          : null;

        setData((current) => ({
          ...current,
          attendance: current.attendance
            .filter((record) => record.id !== recordId)
            .map((record) =>
              reopenedRecord && record.id === reopenedRecord.id
                ? reopenedRecord
                : record,
            ),
        }));
        setPersistenceError("");
        notifyPayrollSourceUpdated("attendance_deleted");
      } catch (error) {
        const message = errorText(error, "Catatan absensi gagal dihapus.");
        throw new Error(message);
      }
    },
    [],
  );

  const saveReport = useCallback<OperationsContextValue["saveReport"]>(
    async (report) => {
      try {
        const response = await fetch("/api/operations/reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(report),
        });
        const payload = await responseJson(response);
        if (!response.ok) throw apiErrorFromPayload(payload, response.status);
        if (!isRecord(payload) || !isOperationsReport(payload.report)) {
          throw new Error("Respons laporan dari database tidak valid.");
        }
        const savedReport = payload.report;
        setData((current) => ({
          ...current,
          reports: [savedReport, ...current.reports],
        }));
        notifyReportSubmitted(savedReport);
        notifyPayrollSourceUpdated("report_saved");
        setPersistenceError("");
        return savedReport;
      } catch (error) {
        setPersistenceError(
          formatErrorForBanner(error, "Laporan gagal disimpan ke database."),
        );
        if (error instanceof OperationsApiError) throw error;
        throw new Error(errorText(error, "Laporan gagal disimpan ke database."));
      }
    },
    [notifyReportSubmitted],
  );

  const updateReport = useCallback<OperationsContextValue["updateReport"]>(
    async (reportId, report) => {
      try {
        const response = await fetch(
          `/api/operations/reports/${encodeURIComponent(reportId)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(report),
          },
        );
        const payload = await responseJson(response);
        if (!response.ok) throw apiErrorFromPayload(payload, response.status);
        if (!isRecord(payload) || !isOperationsReport(payload.report)) {
          throw new Error("Respons perubahan laporan dari database tidak valid.");
        }

        const updatedReport = payload.report;
        setData((current) => ({
          ...current,
          reports: current.reports.map((currentReport) =>
            currentReport.id === updatedReport.id ? updatedReport : currentReport,
          ),
        }));
        notifyReportSubmitted(updatedReport);
        notifyPayrollSourceUpdated("report_updated");
        setPersistenceError("");
        return updatedReport;
      } catch (error) {
        setPersistenceError(
          formatErrorForBanner(error, "Laporan gagal diperbarui."),
        );
        if (error instanceof OperationsApiError) throw error;
        throw new Error(errorText(error, "Laporan gagal diperbarui."));
      }
    },
    [notifyReportSubmitted],
  );

  const deleteReport = useCallback<OperationsContextValue["deleteReport"]>(
    async (reportId) => {
      try {
        const response = await fetch(
          `/api/operations/reports/${encodeURIComponent(reportId)}`,
          { method: "DELETE" },
        );
        const payload = await responseJson(response);
        if (!response.ok) throw new Error(errorMessage(payload, response.status));
        if (!isRecord(payload) || payload.success !== true) {
          throw new Error("Respons penghapusan laporan tidak valid.");
        }

        setData((current) => ({
          ...current,
          reports: current.reports.filter((report) => report.id !== reportId),
        }));
        setPersistenceError("");
      } catch (error) {
        const message = errorText(error, "Laporan gagal dihapus.");
        setPersistenceError(message);
        throw new Error(message);
      }
    },
    [],
  );

  const restoreDeletedReport = useCallback<
    OperationsContextValue["restoreDeletedReport"]
  >(async (vaultEntryId) => {
    try {
      const response = await fetch(
        `/api/operations/vault/${encodeURIComponent(vaultEntryId)}/restore`,
        { method: "POST" },
      );
      const payload = await responseJson(response);
      if (!response.ok) throw new Error(errorMessage(payload, response.status));
      if (!isRecord(payload) || !isOperationsReport(payload.report)) {
        throw new Error("Respons pemulihan laporan dari Vault tidak valid.");
      }

      const restoredReport = payload.report;
      setData((current) => ({
        ...current,
        reports: [
          restoredReport,
          ...current.reports.filter((report) => report.id !== restoredReport.id),
        ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      }));
      setPersistenceError("");
      return restoredReport;
    } catch (error) {
      const message = errorText(error, "Laporan gagal dipulihkan dari Vault.");
      setPersistenceError(message);
      throw new Error(message);
    }
  }, []);

  const createWasteReport = useCallback<OperationsContextValue["createWasteReport"]>(
    async (report) => {
      try {
        const response = await fetch("/api/operations/waste-reports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(report),
        });
        const payload = await responseJson(response);
        if (!response.ok) throw apiErrorFromPayload(payload, response.status);
        if (!isRecord(payload) || !isOperationsReport(payload.report)) {
          throw new Error("Respons laporan barang bekas dari database tidak valid.");
        }
        const savedReport = payload.report;
        setData((current) => ({
          ...current,
          reports: [savedReport, ...current.reports],
        }));
        notifyReportSubmitted(savedReport);
        notifyPayrollSourceUpdated("report_saved");
        setPersistenceError("");
        return savedReport;
      } catch (error) {
        setPersistenceError(
          formatErrorForBanner(error, "Laporan barang bekas gagal disimpan."),
        );
        if (error instanceof OperationsApiError) throw error;
        throw new Error(errorText(error, "Laporan barang bekas gagal disimpan."));
      }
    },
    [notifyReportSubmitted],
  );

  const updateWasteReport = useCallback<OperationsContextValue["updateWasteReport"]>(
    async (reportId, report) => {
      try {
        const legacyId = reportId.startsWith("legacy-waste-")
          ? reportId.slice("legacy-waste-".length)
          : "";
        if (!legacyId) throw new Error("ID laporan barang bekas tidak valid.");

        const response = await fetch(`/api/operations/waste-reports/${encodeURIComponent(legacyId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(report),
        });
        const payload = await responseJson(response);
        if (!response.ok) throw apiErrorFromPayload(payload, response.status);
        if (!isRecord(payload) || !isOperationsReport(payload.report)) {
          throw new Error("Respons perubahan laporan barang bekas tidak valid.");
        }
        const updatedReport = payload.report;
        setData((current) => ({
          ...current,
          reports: current.reports.map((currentReport) =>
            currentReport.id === updatedReport.id ? updatedReport : currentReport,
          ),
        }));
        notifyReportSubmitted(updatedReport);
        notifyPayrollSourceUpdated("report_updated");
        setPersistenceError("");
        return updatedReport;
      } catch (error) {
        setPersistenceError(
          formatErrorForBanner(error, "Laporan barang bekas gagal diperbarui."),
        );
        if (error instanceof OperationsApiError) throw error;
        throw new Error(errorText(error, "Laporan barang bekas gagal diperbarui."));
      }
    },
    [notifyReportSubmitted],
  );

  const deleteWasteReport = useCallback<OperationsContextValue["deleteWasteReport"]>(
    async (reportId) => {
      try {
        const legacyId = reportId.startsWith("legacy-waste-")
          ? reportId.slice("legacy-waste-".length)
          : "";
        if (!legacyId) throw new Error("ID laporan barang bekas tidak valid.");

        const response = await fetch(
          `/api/operations/waste-reports/${encodeURIComponent(legacyId)}`,
          { method: "DELETE" },
        );
        const payload = await responseJson(response);
        if (!response.ok) throw new Error(errorMessage(payload, response.status));
        if (!isRecord(payload) || payload.success !== true) {
          throw new Error("Respons penghapusan laporan barang bekas tidak valid.");
        }

        setData((current) => ({
          ...current,
          reports: current.reports.filter((report) => report.id !== reportId),
        }));
        setPersistenceError("");
      } catch (error) {
        const message = errorText(error, "Laporan barang bekas gagal dihapus.");
        setPersistenceError(message);
        throw new Error(message);
      }
    },
    [],
  );

  const updateReportStatus = useCallback<OperationsContextValue["updateReportStatus"]>(
    async (reportId, action, notes) => {
      try {
        const response = await fetch(`/api/operations/reports/${encodeURIComponent(reportId)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, notes }),
        });
        const payload = await responseJson(response);
        if (!response.ok) return { success: false, message: errorMessage(payload, response.status) };
        if (
          !isRecord(payload) ||
          payload.success !== true ||
          typeof payload.message !== "string" ||
          !isOperationsReport(payload.report)
        ) {
          throw new Error("Respons status laporan dari database tidak valid.");
        }
        const updatedReport = payload.report;
        setData((current) => ({
          ...current,
          reports: current.reports.map((report) =>
            report.id === updatedReport.id ? updatedReport : report,
          ),
        }));
        notifyPayrollSourceUpdated("report_status_updated");
        setPersistenceError("");
        return { success: true, message: payload.message, report: updatedReport };
      } catch (error) {
        const message = errorText(error, "Status laporan gagal diperbarui.");
        setPersistenceError(message);
        return { success: false, message };
      }
    },
    [],
  );

  const value = useMemo(
    () => ({
      data,
      ready,
      persistenceError,
      notifications,
      toastNotification,
      dismissToastNotification,
      markNotificationsRead,
      registerEmployee,
      updateEmployee,
      deleteEmployee,
      recordAttendance,
      createManualAttendance,
      createDevManualAttendance,
      updateAttendanceRecord,
      deleteAttendanceRecord,
      saveReport,
      updateReport,
      deleteReport,
      restoreDeletedReport,
      createWasteReport,
      updateWasteReport,
      deleteWasteReport,
      updateReportStatus,
    }),
    [
      data,
      ready,
      persistenceError,
      notifications,
      toastNotification,
      dismissToastNotification,
      markNotificationsRead,
      registerEmployee,
      updateEmployee,
      deleteEmployee,
      recordAttendance,
      createManualAttendance,
      createDevManualAttendance,
      updateAttendanceRecord,
      deleteAttendanceRecord,
      saveReport,
      updateReport,
      deleteReport,
      restoreDeletedReport,
      createWasteReport,
      updateWasteReport,
      deleteWasteReport,
      updateReportStatus,
    ],
  );

  return <OperationsContext.Provider value={value}>{children}</OperationsContext.Provider>;
}

export function useOperations() {
  const context = useContext(OperationsContext);
  if (!context) {
    throw new Error("useOperations must be used inside OperationsProvider.");
  }
  return context;
}

export function useLocalToday() {
  return getLocalDateString();
}
