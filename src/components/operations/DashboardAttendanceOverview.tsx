"use client";

import { useMemo, useState } from "react";
import { CalendarDays, RotateCcw, Users } from "lucide-react";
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
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendanceRemarkInfo,
  isAttendancePresent,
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
          : "";
        const roleLabel = record.attendanceRole
          ? (attendanceRoleLabelMap.get(record.attendanceRole) ?? "")
          : "";
        const remark = getAttendanceRemarkInfo(record);

        const haystack = [
          employee?.name ?? "",
          record.employeeId,
          divisionName,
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

  const summary = useMemo(() => {
    let presentCount = 0;
    let absentCount = 0;
    let incompleteProductionCount = 0;

    for (const record of filteredRecords) {
      if (isAttendancePresent(record)) {
        presentCount += 1;
        if (record.divisionId === "production" && !record.checkOutAt) {
          incompleteProductionCount += 1;
        }
      } else {
        absentCount += 1;
      }
    }

    return {
      total: filteredRecords.length,
      presentCount,
      absentCount,
      incompleteProductionCount,
    };
  }, [filteredRecords]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const paginatedRecords = filteredRecords.slice(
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

      {/* Table */}
      <div className="overflow-x-auto">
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
                const lineName = record.productionTypeId
                  ? productionTypeLabelMap.get(record.productionTypeId)
                  : undefined;
                const roleLabel = record.attendanceRole
                  ? attendanceRoleLabelMap.get(record.attendanceRole)
                  : undefined;
                const present = isAttendancePresent(record);
                const remark = getAttendanceRemarkInfo(record);
                const checkInAt = getAttendanceCheckInAt(record);
                const durationMinutes = getAttendanceDurationMinutes(record);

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
                      <p className="font-medium text-slate-800">
                        {divisionName}
                      </p>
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
                      ) : record.divisionId === "production" ? (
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
                      {present ? (
                        <Badge tone="success" dot>
                          Hadir
                        </Badge>
                      ) : (
                        <Badge tone="danger" dot>
                          Tidak Hadir
                        </Badge>
                      )}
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
      </div>

      <Pagination
        page={safePage}
        pageSize={PAGE_SIZE}
        totalItems={filteredRecords.length}
        onPageChange={setPage}
      />
    </Card>
  );
}
