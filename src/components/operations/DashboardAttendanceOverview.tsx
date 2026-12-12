"use client";

import { useMemo, useState } from "react";
import { ArrowRight, CalendarDays, Clock3, RotateCcw, Users } from "lucide-react";
import ExportActionBar from "@/components/operations/ExportActionBar";
import {
  Badge,
  Card,
  CardHeader,
  controlBaseClass,
  Pagination,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { divisions, productionTypes } from "@/data/mockOperations";
import {
  buildDailyEmployeeAttendanceSummaries,
  buildEmployeeAttendanceChecklist,
  formatWorkClock,
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendanceRemarkInfo,
  getAttendanceUnitShortCode,
  getOperationalTerminalLabel,
  isAttendancePresent,
  isContinuationAttendanceNote,
  WORK_SCHEDULE_RULE,
} from "@/lib/attendance";
import {
  attendanceRoleOptions,
  type AttendanceRecord,
  type DivisionId,
  type Employee,
  type ProductionTypeId,
} from "@/types/operations";

const PAGE_SIZE = 10;

const divisionLabelMap = new Map(divisions.map((item) => [item.id, item.name]));
const productionTypeLabelMap = new Map(
  productionTypes.map((item) => [item.id, item.name]),
);
const attendanceRoleLabelMap = new Map(
  attendanceRoleOptions.map((item) => [item.value, item.label]),
);

function formatClock(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatShortDate(value: string) {
  const dateOnly = value.slice(0, 10);
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${dateOnly}T00:00:00`));
}

interface DashboardAttendanceOverviewProps {
  attendance: AttendanceRecord[];
  employees: Employee[];
  today: string;
  ready: boolean;
}

export default function DashboardAttendanceOverview({
  attendance,
  employees,
  today,
  ready,
}: DashboardAttendanceOverviewProps) {
  const [customDate, setCustomDate] = useState<string | null>(null);
  const selectedDate = customDate ?? today;
  const [selectedDivision, setSelectedDivision] = useState<"all" | DivisionId>(
    "all",
  );
  const [selectedProductionType, setSelectedProductionType] = useState<
    "all" | ProductionTypeId
  >("all");
  const [selectedStatus, setSelectedStatus] = useState<
    "all" | "present" | "absent"
  >("all");
  const [viewMode, setViewMode] = useState<"route" | "detail" | "unrecorded">(
    "route",
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);

  const employeeMap = useMemo(
    () => new Map(employees.map((employee) => [employee.id, employee])),
    [employees],
  );

  const filteredRecords = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();

    return attendance
      .filter((record) => {
        if (selectedDate && record.workDate !== selectedDate) return false;
        if (
          selectedDivision !== "all" &&
          record.divisionId !== selectedDivision
        ) {
          return false;
        }
        if (
          selectedDivision === "production" &&
          selectedProductionType !== "all" &&
          record.productionTypeId !== selectedProductionType
        ) {
          return false;
        }

        const present = isAttendancePresent(record);
        if (selectedStatus === "present" && !present) return false;
        if (selectedStatus === "absent" && present) return false;

        if (!query) return true;

        const employee = employeeMap.get(record.employeeId);
        const divisionName = divisionLabelMap.get(record.divisionId) ?? "";
        const lineName = record.productionTypeId
          ? (productionTypeLabelMap.get(record.productionTypeId) ?? "")
          : (getOperationalTerminalLabel(record.terminalId) ?? "");
        const roleLabel = record.attendanceRole
          ? (attendanceRoleLabelMap.get(record.attendanceRole) ?? "")
          : "";
        const remark = getAttendanceRemarkInfo(record);

        const lineCode = getAttendanceUnitShortCode(record);
        const haystack = [
          employee?.name ?? "",
          record.employeeId,
          divisionName,
          lineCode,
          lineName,
          roleLabel,
          record.terminalId ?? "",
          present ? "hadir" : "tidak hadir",
          remark.label,
          remark.detail ?? "",
        ]
          .join(" ")
          .toLocaleLowerCase();

        return haystack.includes(query);
      })
      .sort((a, b) => {
        const dateCompare = b.workDate.localeCompare(a.workDate);
        if (dateCompare !== 0) return dateCompare;
        const timeA = a.checkOutAt ?? a.checkInAt ?? a.scannedAt;
        const timeB = b.checkOutAt ?? b.checkInAt ?? b.scannedAt;
        return timeB.localeCompare(timeA);
      });
  }, [
    attendance,
    employeeMap,
    searchQuery,
    selectedDate,
    selectedDivision,
    selectedProductionType,
    selectedStatus,
  ]);

  const dailySummaries = useMemo(
    () => buildDailyEmployeeAttendanceSummaries(filteredRecords, attendance),
    [attendance, filteredRecords],
  );

  const dailySummaryByKey = useMemo(
    () => new Map(dailySummaries.map((item) => [item.key, item])),
    [dailySummaries],
  );

  const summary = useMemo(() => {
    let presentCount = 0;
    let absentCount = 0;
    let incompleteProductionCount = 0;
    let lateCount = 0;
    let transferEmployeesCount = 0;

    for (const item of dailySummaries) {
      if (item.present) {
        presentCount += 1;
        if (item.hasOpenProductionSession) {
          incompleteProductionCount += 1;
        }
        if (item.punctuality?.status === "late") {
          lateCount += 1;
        }
        if (item.transferCount > 0) {
          transferEmployeesCount += 1;
        }
      } else {
        absentCount += 1;
      }
    }

    return {
      total: dailySummaries.length,
      presentCount,
      absentCount,
      incompleteProductionCount,
      lateCount,
      transferEmployeesCount,
    };
  }, [dailySummaries]);

  const employeeChecklist = useMemo(
    () =>
      selectedDate
        ? buildEmployeeAttendanceChecklist(employees, attendance, selectedDate)
        : [],
    [attendance, employees, selectedDate],
  );

  const allUnrecordedEmployees = useMemo(
    () => employeeChecklist.filter((item) => item.status === "belum_absen"),
    [employeeChecklist],
  );

  const filteredUnrecordedEmployees = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    if (!query) return allUnrecordedEmployees;
    return allUnrecordedEmployees.filter(({ employee }) =>
      [employee.name, employee.id, employee.barcode, employee.role]
        .join(" ")
        .toLocaleLowerCase()
        .includes(query),
    );
  }, [allUnrecordedEmployees, searchQuery]);

  const effectiveViewMode =
    viewMode === "unrecorded" && !selectedDate ? "route" : viewMode;

  const activeListLength =
    effectiveViewMode === "route"
      ? dailySummaries.length
      : effectiveViewMode === "unrecorded"
        ? filteredUnrecordedEmployees.length
        : filteredRecords.length;
  const totalPages = Math.max(1, Math.ceil(activeListLength / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedRecords = filteredRecords.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const paginatedSummaries = dailySummaries.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const paginatedUnrecorded = filteredUnrecordedEmployees.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const hasCustomFilter =
    customDate !== null ||
    selectedDivision !== "all" ||
    selectedProductionType !== "all" ||
    selectedStatus !== "all" ||
    searchQuery.trim().length > 0;

  function resetFilters() {
    setCustomDate(null);
    setSelectedDivision("all");
    setSelectedProductionType("all");
    setSelectedStatus("all");
    setSearchQuery("");
    setPage(1);
  }

  return (
    <Card>
      <CardHeader
        title="Riwayat Absensi Pegawai"
        description="Overview kehadiran seluruh divisi berdasarkan tanggal, lini, kategori pekerjaan, jam masuk/pulang, status hadir, dan keterangan."
        icon={
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
            <Users size={16} aria-hidden="true" />
          </span>
        }
        action={
          <div className="flex flex-wrap items-center gap-2">
            {ready && (
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="success" dot>
                  Hadir: <span className="tabular font-semibold">{summary.presentCount}</span>
                </Badge>
                {summary.lateCount > 0 && (
                  <Badge tone="danger">
                    Terlambat:{" "}
                    <span className="tabular font-semibold">{summary.lateCount}</span>
                  </Badge>
                )}
                {summary.transferEmployeesCount > 0 && (
                  <Badge tone="info">
                    Pindah Lini:{" "}
                    <span className="tabular font-semibold">
                      {summary.transferEmployeesCount}
                    </span>
                  </Badge>
                )}
                <Badge tone={summary.absentCount > 0 ? "danger" : "neutral"} dot>
                  Tidak Hadir:{" "}
                  <span className="tabular font-semibold">{summary.absentCount}</span>
                </Badge>
                {summary.incompleteProductionCount > 0 && (
                  <Badge tone="warning">
                    Belum Pulang:{" "}
                    <span className="tabular font-semibold">
                      {summary.incompleteProductionCount}
                    </span>
                  </Badge>
                )}
                {selectedDate && (
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode("unrecorded");
                      setPage(1);
                    }}
                    className="cursor-pointer transition-opacity hover:opacity-80"
                    title="Klik untuk melihat daftar pegawai yang belum absen"
                  >
                    <Badge
                      tone={
                        allUnrecordedEmployees.length > 0
                          ? "warning"
                          : "success"
                      }
                      dot
                    >
                      {allUnrecordedEmployees.length > 0 ? (
                        <>
                          Belum Absen:{" "}
                          <span className="tabular font-semibold">
                            {allUnrecordedEmployees.length}
                          </span>
                        </>
                      ) : (
                        "Semua Sudah Absen"
                      )}
                    </Badge>
                  </button>
                )}
              </div>
            )}
            <ExportActionBar
              module="attendance"
              size="xs"
              filters={{
                date: selectedDate,
                division: selectedDivision,
                productionType: selectedProductionType,
                attendanceStatus: selectedStatus,
                search: searchQuery,
              }}
            />
          </div>
        }
      />

      {/* Work Hours Rule & View Mode Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 bg-brand-50/40 px-5 py-2.5">
        <p className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <Clock3 size={13} className="shrink-0 text-brand-600" aria-hidden="true" />
          <span>
            Aturan jam kerja:{" "}
            <strong className="font-semibold text-slate-900">
              {WORK_SCHEDULE_RULE.label}
            </strong>
            {" · "}Kode alur:{" "}
            <span className="font-mono text-[11px] font-semibold text-slate-700">
              AWAL, SG, TP-1K, TP-500, TP-200, TP-2K, MZ, MZ-RK, HLP-GDG, KBN, PRS, KBR, LPT-KRG, PLT-BB, HLP-TEK, SPU-MBL, AYK, FKL
            </span>
          </span>
        </p>

        <div
          className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs"
          role="tablist"
          aria-label="Mode tampilan riwayat absensi"
        >
          <button
            type="button"
            role="tab"
            aria-selected={effectiveViewMode === "route"}
            onClick={() => {
              setViewMode("route");
              setPage(1);
            }}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
              effectiveViewMode === "route"
                ? "bg-navy-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Alur Harian ({dailySummaries.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={effectiveViewMode === "detail"}
            onClick={() => {
              setViewMode("detail");
              setPage(1);
            }}
            className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
              effectiveViewMode === "detail"
                ? "bg-navy-900 text-white"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Detail Scan ({filteredRecords.length})
          </button>
          {selectedDate && (
            <button
              type="button"
              role="tab"
              aria-selected={effectiveViewMode === "unrecorded"}
              onClick={() => {
                setViewMode("unrecorded");
                setPage(1);
              }}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                effectiveViewMode === "unrecorded"
                  ? "bg-amber-600 text-white"
                  : allUnrecordedEmployees.length > 0
                    ? "text-amber-700 hover:bg-amber-50"
                    : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Belum Absen ({filteredUnrecordedEmployees.length})
            </button>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="border-b border-slate-100 bg-slate-50/50 px-5 py-3.5">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <SearchInput
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Cari nama, ID, kategori, atau keterangan..."
              aria-label="Cari riwayat absensi"
            />
          </div>

          <div className="relative lg:col-span-2">
            <CalendarDays
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="date"
              value={selectedDate}
              onChange={(event) => {
                const nextValue = event.target.value;
                setCustomDate(nextValue === today ? null : nextValue);
                setPage(1);
              }}
              aria-label="Filter tanggal absensi"
              className={`${controlBaseClass} min-h-10 pl-8`}
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={selectedDivision}
              onChange={(event) => {
                const nextDivision = event.target.value as "all" | DivisionId;
                setSelectedDivision(nextDivision);
                if (nextDivision !== "production") {
                  setSelectedProductionType("all");
                }
                setPage(1);
              }}
              aria-label="Filter divisi absensi"
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="all">Semua divisi</option>
              {divisions.map((division) => (
                <option key={division.id} value={division.id}>
                  {division.name}
                </option>
              ))}
            </select>
          </div>

          {selectedDivision === "production" && (
            <div className="lg:col-span-2">
              <select
                value={selectedProductionType}
                onChange={(event) => {
                  setSelectedProductionType(
                    event.target.value as "all" | ProductionTypeId,
                  );
                  setPage(1);
                }}
                aria-label="Filter lini produksi"
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="all">Semua lini</option>
                {productionTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="lg:col-span-2">
            <select
              value={selectedStatus}
              onChange={(event) => {
                setSelectedStatus(
                  event.target.value as "all" | "present" | "absent",
                );
                setPage(1);
              }}
              aria-label="Filter status kehadiran"
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="all">Semua status</option>
              <option value="present">Hadir</option>
              <option value="absent">Tidak Hadir</option>
            </select>
          </div>

          {hasCustomFilter && (
            <div
              className={
                selectedDivision === "production"
                  ? "sm:col-span-2 lg:col-span-12"
                  : "lg:col-span-2"
              }
            >
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 lg:w-auto"
              >
                <RotateCcw size={13} aria-hidden="true" />
                Reset (Hari ini)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Instant detection strip when searching an employee who hasn't checked in */}
      {ready &&
        selectedDate &&
        effectiveViewMode !== "unrecorded" &&
        searchQuery.trim().length > 0 &&
        filteredUnrecordedEmployees.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/80 px-5 py-2.5 text-xs text-amber-900">
            <span>
              <strong>Belum absen</strong> pada {formatShortDate(selectedDate)}:{" "}
              {filteredUnrecordedEmployees
                .slice(0, 5)
                .map(({ employee }) => `${employee.name} (${employee.id})`)
                .join(", ")}
              {filteredUnrecordedEmployees.length > 5
                ? ` +${filteredUnrecordedEmployees.length - 5} lainnya`
                : ""}
            </span>
            <button
              type="button"
              onClick={() => {
                setViewMode("unrecorded");
                setPage(1);
              }}
              className="font-semibold text-amber-950 underline hover:text-amber-800"
            >
              Lihat daftar Belum Absen ({filteredUnrecordedEmployees.length})
            </button>
          </div>
        )}

      {/* Table */}
      <div className="overflow-x-auto">
        {effectiveViewMode === "unrecorded" ? (
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Pegawai</th>
                <th className="px-4 py-3">Barcode</th>
                <th className="px-4 py-3">Jabatan / Posisi</th>
                <th className="px-4 py-3">Status ({formatShortDate(selectedDate)})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow colSpan={4} />
              ) : paginatedUnrecorded.length > 0 ? (
                paginatedUnrecorded.map(({ employee }) => (
                  <tr
                    key={employee.id}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">
                        {employee.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {employee.id}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {employee.barcode}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{employee.role}</td>
                    <td className="px-4 py-3">
                      <Badge tone="warning" dot>
                        Belum Absen
                      </Badge>
                    </td>
                  </tr>
                ))
              ) : (
                <TableEmptyRow
                  colSpan={4}
                  title={
                    searchQuery.trim()
                      ? "Tidak ada pegawai yang cocok di daftar Belum Absen"
                      : "Semua pegawai sudah tercatat absen"
                  }
                  description={
                    searchQuery.trim()
                      ? "Pegawai yang dicari kemungkinan sudah melakukan absensi pada tanggal ini."
                      : `Seluruh ${employeeChecklist.length} pegawai aktif sudah memiliki catatan kehadiran pada ${formatShortDate(selectedDate)}.`
                  }
                />
              )}
            </tbody>
          </table>
        ) : effectiveViewMode === "route" ? (
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Pegawai</th>
                <th className="px-4 py-3">Alur Perpindahan & Jam</th>
                <th className="px-4 py-3">Masuk / Pulang & Durasi</th>
                <th className="px-4 py-3">Ketepatan (08:00–17:00)</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow colSpan={5} />
              ) : paginatedSummaries.length > 0 ? (
                paginatedSummaries.map((item) => {
                  const employee = employeeMap.get(item.employeeId);
                  return (
                    <tr
                      key={item.key}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">
                          {employee?.name ?? "Pegawai tidak dikenal"}
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {item.employeeId}
                          {!selectedDate ? ` · ${formatShortDate(item.workDate)}` : ""}
                        </p>
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {item.segments.map((seg, idx) => (
                            <span
                              key={seg.record.id}
                              className="inline-flex items-center gap-1.5"
                            >
                              {idx > 0 && (
                                <ArrowRight
                                  size={12}
                                  className="shrink-0 text-slate-400"
                                  aria-hidden="true"
                                />
                              )}
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs ${
                                  !isAttendancePresent(seg.record)
                                    ? "border-rose-200 bg-rose-50 text-rose-700"
                                    : seg.checkOutAt
                                      ? "border-slate-200 bg-white text-slate-800"
                                      : "border-brand-200 bg-brand-50 text-brand-800"
                                }`}
                              >
                                <strong className="font-mono font-semibold">
                                  {seg.code}
                                </strong>
                                <span className="tabular text-[11px] text-slate-500">
                                  {!isAttendancePresent(seg.record)
                                    ? getAttendanceRemarkInfo(seg.record).label
                                    : seg.record.divisionId === "production" ||
                                        seg.record.divisionId === "operations"
                                      ? `${formatWorkClock(seg.checkInAt)}–${
                                          seg.checkOutAt
                                            ? formatWorkClock(seg.checkOutAt)
                                            : "aktif"
                                        }`
                                      : formatWorkClock(seg.checkInAt)}
                                </span>
                              </span>
                            </span>
                          ))}
                        </div>
                        {item.transferCount > 0 && (
                          <p className="mt-1 text-[11px] font-medium text-brand-700">
                            {item.transferCount}× pindah lini · {item.routeShort}
                          </p>
                        )}
                      </td>

                      <td className="tabular px-4 py-3 text-xs text-slate-700">
                        {!item.present ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-slate-500">Masuk:</span>
                              <span className="font-semibold text-slate-900">
                                {formatWorkClock(item.firstCheckInAt)}
                              </span>
                              <span className="text-slate-300">·</span>
                              <span className="text-slate-500">Pulang:</span>
                              <span
                                className={
                                  item.lastCheckOutAt
                                    ? "font-semibold text-slate-900"
                                    : "text-amber-600"
                                }
                              >
                                {item.lastCheckOutAt
                                  ? formatWorkClock(item.lastCheckOutAt)
                                  : item.hasOpenProductionSession
                                    ? "Belum"
                                    : "—"}
                              </span>
                            </div>
                            {item.totalDurationMinutes !== null && (
                              <p className="text-[11px] text-slate-500">
                                Total: {formatWorkDuration(item.totalDurationMinutes)}
                              </p>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {!item.present ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          <div className="flex flex-col items-start gap-1">
                            {item.punctuality && (
                              <Badge
                                tone={
                                  item.punctuality.status === "late"
                                    ? "danger"
                                    : "success"
                                }
                              >
                                {item.punctuality.label}
                              </Badge>
                            )}
                            {item.checkOutTiming &&
                              item.checkOutTiming.status !== "on_time" && (
                                <Badge
                                  tone={
                                    item.checkOutTiming.status === "early"
                                      ? "warning"
                                      : "violet"
                                  }
                                >
                                  {item.checkOutTiming.label}
                                </Badge>
                              )}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          {item.present ? (
                            <Badge tone="success" dot>
                              Hadir
                            </Badge>
                          ) : (
                            <Badge tone="danger" dot>
                              Tidak Hadir
                            </Badge>
                          )}
                          {item.hasOpenProductionSession && (
                            <span className="text-[11px] text-amber-600">
                              Belum absen pulang
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <TableEmptyRow
                  colSpan={5}
                  title="Belum ada catatan absensi"
                  description={
                    selectedDate
                      ? `Tidak ada data absensi untuk ${formatShortDate(selectedDate)} sesuai filter yang dipilih.`
                      : "Tidak ada data absensi yang cocok dengan filter yang dipilih."
                  }
                />
              )}
            </tbody>
          </table>
        ) : (
        <table className="w-full min-w-[780px] text-left text-sm">
          <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-5 py-3">Pegawai</th>
              <th className="px-4 py-3">Divisi / Lini</th>
              <th className="px-4 py-3">Kategori</th>
              <th className="px-4 py-3">Jam & Durasi</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Keterangan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!ready ? (
              <TableLoadingRow colSpan={6} />
            ) : paginatedRecords.length > 0 ? (
              paginatedRecords.map((record) => {
                const employee = employeeMap.get(record.employeeId);
                const divisionName =
                  divisionLabelMap.get(record.divisionId) ?? record.divisionId;
                const lineCode = getAttendanceUnitShortCode(record);
                const lineName = record.productionTypeId
                  ? productionTypeLabelMap.get(record.productionTypeId)
                  : (getOperationalTerminalLabel(record.terminalId) ?? undefined);
                const roleLabel = record.attendanceRole
                  ? attendanceRoleLabelMap.get(record.attendanceRole)
                  : undefined;
                const present = isAttendancePresent(record);
                const remark = getAttendanceRemarkInfo(record);
                const checkInAt = getAttendanceCheckInAt(record);
                const durationMinutes = getAttendanceDurationMinutes(record);
                const daily = dailySummaryByKey.get(
                  `${record.employeeId}::${record.workDate}`,
                );
                const isFirstSession =
                  !isContinuationAttendanceNote(record.notes) &&
                  daily?.segments[0]?.record.id === record.id;

                return (
                  <tr
                    key={record.id}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <td className="px-5 py-3">
                      <p className="font-medium text-slate-900">
                        {employee?.name ?? "Pegawai tidak dikenal"}
                      </p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {record.employeeId}
                      </p>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                          {lineCode}
                        </span>
                        <p className="font-medium text-slate-800">
                          {divisionName}
                        </p>
                      </div>
                      {(lineName || record.terminalId) && (
                        <p className="mt-0.5 text-xs text-slate-500">
                          {[lineName, record.terminalId]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {roleLabel ? (
                        <span className="inline-flex rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {roleLabel}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>

                    <td className="tabular px-4 py-3 text-xs text-slate-700">
                      {!selectedDate && (
                        <p className="mb-0.5 text-[11px] font-medium text-slate-500">
                          {formatShortDate(record.workDate)}
                        </p>
                      )}
                      {!present ? (
                        <span className="text-slate-400">—</span>
                      ) : record.divisionId === "production" ||
                        record.divisionId === "operations" ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-slate-500">Masuk:</span>
                            <span className="font-semibold text-slate-900">
                              {formatClock(checkInAt)}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="text-slate-500">Pulang:</span>
                            <span
                              className={
                                record.checkOutAt
                                  ? "font-semibold text-slate-900"
                                  : "text-slate-400"
                              }
                            >
                              {record.checkOutAt
                                ? formatClock(record.checkOutAt)
                                : "—"}
                            </span>
                          </div>
                          {durationMinutes !== null && (
                            <p className="text-[11px] text-slate-500">
                              Durasi: {formatWorkDuration(durationMinutes)}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <p>
                            <span className="text-slate-500">Masuk:</span>{" "}
                            <span className="font-semibold text-slate-900">
                              {formatClock(checkInAt)}
                            </span>
                          </p>
                          {record.checkOutAt && (
                            <p>
                              <span className="text-slate-500">Pulang:</span>{" "}
                              <span className="font-semibold text-slate-900">
                                {formatClock(record.checkOutAt)}
                              </span>
                            </p>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        {present ? (
                          <Badge tone="success" dot>
                            Hadir
                          </Badge>
                        ) : (
                          <Badge tone="danger" dot>
                            Tidak Hadir
                          </Badge>
                        )}
                        {present &&
                          isFirstSession &&
                          daily?.punctuality?.status === "late" && (
                            <Badge tone="danger">
                              {daily.punctuality.label}
                            </Badge>
                          )}
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex flex-col items-start gap-1">
                        <Badge tone={remark.tone}>{remark.label}</Badge>
                        {remark.detail && (
                          <p className="max-w-[240px] text-xs text-slate-500">
                            {remark.detail}
                          </p>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <TableEmptyRow
                colSpan={6}
                title="Belum ada catatan absensi"
                description={
                  selectedDate
                    ? `Tidak ada data absensi untuk ${formatShortDate(selectedDate)} sesuai filter yang dipilih.`
                    : "Tidak ada data absensi yang cocok dengan filter yang dipilih."
                }
              />
            )}
          </tbody>
        </table>
        )}
      </div>

      <Pagination
        page={safePage}
        pageSize={PAGE_SIZE}
        totalItems={activeListLength}
        onPageChange={setPage}
      />
    </Card>
  );
}
