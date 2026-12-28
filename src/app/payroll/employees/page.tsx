"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Calculator, CalendarRange, RefreshCw } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  controlBaseClass,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { formatRupiah, formatRupiahUnrounded } from "@/lib/payroll/money";
import {
  formatSyncClockWita,
  usePayrollRealtimeSync,
} from "@/lib/payroll/usePayrollLiveSync";
import {
  payrollPeriodStatusMeta,
  type PayrollEmployeeSummary,
  type PayrollEmployeeWorkSummary,
  type PayrollLiveEmployeeEstimate,
  type PayrollLiveEstimateResponse,
  type PayrollPeriod,
} from "@/types/payroll";
import type { Employee } from "@/types/operations";

type ViewMode = "live" | "period";

interface PeriodSalaryRow {
  employeeId: string;
  employeeName: string;
  employeeBarcode: string;
  employeeRole: string;
  actualJobs: string[];
  dailyRoutes: PayrollEmployeeWorkSummary["dailyRoutes"];
  totalTransferCount: number;
  dailyStandardDays: number;
  dailyStandardAmount: number;
  dailyMachineDays: number;
  dailyMachineAmount: number;
  pieceworkBatchCount: number;
  pieceworkAllocatedAmount: number;
  adjustmentAmount: number;
  totalConfirmedPay: number;
  pendingValidationCount: number;
  hasActivity: boolean;
  status: "ready" | "pending_validation" | "needs_recalculate" | "no_activity";
}

function addDaysToIso(isoDate: string, deltaDays: number): string {
  const baseMs = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return isoDate;
  const next = new Date(baseMs + deltaDays * 86_400_000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getMondaySaturdayFromIso(
  baseIso: string,
  weekOffset: number,
): { startDate: string; endDate: string } {
  const baseMs = Date.parse(`${baseIso}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return { startDate: baseIso, endDate: baseIso };
  const day = new Date(baseMs).getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = (day === 0 ? -6 : 1 - day) + weekOffset * 7;
  const startDate = addDaysToIso(baseIso, diffToMonday);
  const endDate = addDaysToIso(startDate, 5);
  return { startDate, endDate };
}

function pickDefaultPeriod(periods: PayrollPeriod[]): PayrollPeriod | null {
  if (periods.length === 0) return null;
  return periods.find((p) => Boolean(p.lastCalculatedAt)) ?? periods[0];
}

export default function PayrollEmployeesPage() {
  const { authenticated, role } = useAuthSession();
  const isDeveloper = authenticated && role === "developer";
  const [viewMode, setViewMode] = useState<ViewMode>("live");

  // Live estimation state (default: today WITA, or user-selected range)
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [todayDate, setTodayDate] = useState("");
  const [liveEstimate, setLiveEstimate] =
    useState<PayrollLiveEstimateResponse | null>(null);
  const [loadingLive, setLoadingLive] = useState(true);

  // Saved period state (optional secondary mode)
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [summaries, setSummaries] = useState<PayrollEmployeeSummary[]>([]);
  const [attendanceRoutesByEmployee, setAttendanceRoutesByEmployee] = useState<
    Record<string, PayrollEmployeeWorkSummary>
  >({});
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  const [periodLoadedOnce, setPeriodLoadedOnce] = useState(false);
  const [calculating, setCalculating] = useState(false);

  // Shared UI state
  const [search, setSearch] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [migrationRequired, setMigrationRequired] = useState(false);

  const fetchLiveEstimate = useCallback(
    async (
      nextStart?: string,
      nextEnd?: string,
      options?: { silent?: boolean },
    ) => {
      const silent = Boolean(options?.silent);
      if (!silent) {
        setLoadingLive(true);
        setError("");
      }
      try {
        const params = new URLSearchParams();
        if (nextStart) params.set("startDate", nextStart);
        if (nextEnd) params.set("endDate", nextEnd);
        const qs = params.toString();
        const url = qs ? `/api/payroll/estimate?${qs}` : "/api/payroll/estimate";
        const response = await fetch(url, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) {
          if (!silent) {
            if (data?.code === "PAYROLL_MIGRATION_REQUIRED") {
              setMigrationRequired(true);
            }
            setError(data?.error ?? "Gagal memuat estimasi gaji karyawan.");
          }
          return;
        }
        setMigrationRequired(false);
        const estimate = data as PayrollLiveEstimateResponse;
        setLiveEstimate(estimate);
        setTodayDate(estimate.todayDate);
        setStartDate(estimate.startDate);
        setEndDate(estimate.endDate);
      } catch {
        if (!silent) {
          setError("Tidak dapat terhubung ke server penggajian.");
        }
      } finally {
        if (!silent) {
          setLoadingLive(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/payroll/estimate", { cache: "no-store" })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok) {
          if (data?.code === "PAYROLL_MIGRATION_REQUIRED") {
            setMigrationRequired(true);
          }
          setError(data?.error ?? "Gagal memuat estimasi gaji hari ini.");
        } else {
          const estimate = data as PayrollLiveEstimateResponse;
          setMigrationRequired(false);
          setError("");
          setLiveEstimate(estimate);
          setTodayDate(estimate.todayDate);
          setStartDate(estimate.startDate);
          setEndDate(estimate.endDate);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Tidak dapat terhubung ke server penggajian.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingLive(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const fetchPeriodSummaries = useCallback(async (periodId: string) => {
    if (!periodId) {
      setSummaries([]);
      setAttendanceRoutesByEmployee({});
      return;
    }
    setLoadingPeriod(true);
    setError("");
    try {
      const response = await fetch(`/api/payroll/periods/${periodId}`, {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        if (data?.code === "PAYROLL_MIGRATION_REQUIRED") {
          setMigrationRequired(true);
        }
        setError(
          data?.error ?? "Gagal memuat data gaji karyawan untuk periode ini.",
        );
        setSummaries([]);
        setAttendanceRoutesByEmployee({});
        return;
      }
      setSummaries(data.summaries ?? []);
      setAttendanceRoutesByEmployee(data.attendanceRoutesByEmployee ?? {});
    } catch {
      setError("Tidak dapat terhubung ke server penggajian.");
      setSummaries([]);
      setAttendanceRoutesByEmployee({});
    } finally {
      setLoadingPeriod(false);
    }
  }, []);

  // Realtime sync on Absensi Produksi / Laporan changes + auto-update every 30 minutes
  usePayrollRealtimeSync(() => {
    if (viewMode === "live") {
      void fetchLiveEstimate(
        startDate || undefined,
        endDate || undefined,
        { silent: true },
      );
    } else if (selectedPeriodId) {
      void fetchPeriodSummaries(selectedPeriodId);
    }
  }, !migrationRequired);

  const loadPeriodModeData = useCallback(async () => {
    setLoadingPeriod(true);
    setError("");
    try {
      const [periodsRes, ratesRes] = await Promise.all([
        fetch("/api/payroll/periods", { cache: "no-store" }),
        fetch("/api/payroll/rates", { cache: "no-store" }),
      ]);
      const periodsData = await periodsRes.json();
      if (!periodsRes.ok) {
        if (periodsData?.code === "PAYROLL_MIGRATION_REQUIRED") {
          setMigrationRequired(true);
        }
        setError(periodsData?.error ?? "Gagal memuat daftar periode penggajian.");
        return;
      }
      setMigrationRequired(false);
      const nextPeriods: PayrollPeriod[] = periodsData.periods ?? [];
      setPeriods(nextPeriods);

      if (ratesRes.ok) {
        const ratesData = await ratesRes.json();
        setEmployees(ratesData.employees ?? []);
      }

      const activePeriodId =
        nextPeriods.some((p) => p.id === selectedPeriodId)
          ? selectedPeriodId
          : (pickDefaultPeriod(nextPeriods)?.id ?? "");

      setSelectedPeriodId(activePeriodId);
      setPeriodLoadedOnce(true);
      if (activePeriodId) {
        await fetchPeriodSummaries(activePeriodId);
      } else {
        setSummaries([]);
        setAttendanceRoutesByEmployee({});
      }
    } catch {
      setError("Tidak dapat terhubung ke server penggajian.");
    } finally {
      setLoadingPeriod(false);
    }
  }, [fetchPeriodSummaries, selectedPeriodId]);

  function handleSwitchMode(nextMode: ViewMode) {
    setViewMode(nextMode);
    setFeedback("");
    setError("");
    if (nextMode === "period" && !periodLoadedOnce) {
      void loadPeriodModeData();
    } else if (nextMode === "live") {
      void fetchLiveEstimate(startDate || undefined, endDate || undefined);
    }
  }

  function handleStartDateChange(nextStart: string) {
    setStartDate(nextStart);
    setFeedback("");
    if (!nextStart) return;
    const adjustedEnd = !endDate || endDate < nextStart ? nextStart : endDate;
    setEndDate(adjustedEnd);
    void fetchLiveEstimate(nextStart, adjustedEnd);
  }

  function handleEndDateChange(nextEnd: string) {
    setEndDate(nextEnd);
    setFeedback("");
    if (!nextEnd) return;
    const adjustedStart = !startDate || startDate > nextEnd ? nextEnd : startDate;
    setStartDate(adjustedStart);
    void fetchLiveEstimate(adjustedStart, nextEnd);
  }

  function applyLivePreset(preset: "today" | "this_week" | "last_week") {
    if (!todayDate) return;
    setFeedback("");
    if (preset === "today") {
      setStartDate(todayDate);
      setEndDate(todayDate);
      void fetchLiveEstimate(todayDate, todayDate);
      return;
    }
    const range = getMondaySaturdayFromIso(
      todayDate,
      preset === "this_week" ? 0 : -1,
    );
    setStartDate(range.startDate);
    setEndDate(range.endDate);
    void fetchLiveEstimate(range.startDate, range.endDate);
  }

  function handlePeriodChange(nextPeriodId: string) {
    setSelectedPeriodId(nextPeriodId);
    setFeedback("");
    void fetchPeriodSummaries(nextPeriodId);
  }

  async function handleRecalculateSelectedPeriod() {
    if (!selectedPeriodId) return;
    setCalculating(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(
        `/api/payroll/periods/${selectedPeriodId}/calculate`,
        { method: "POST" },
      );
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal menghitung ulang gaji dari absensi.");
        return;
      }
      setFeedback(
        `Gaji berhasil disinkronkan dari Absensi Produksi: ${data.summaryCount} karyawan, ${data.dailyEntryCount} entri harian, ${data.pieceworkBatchCount} batch borongan.`,
      );
      await fetchPeriodSummaries(selectedPeriodId);
    } catch {
      setError("Tidak dapat terhubung ke server saat menghitung ulang gaji.");
    } finally {
      setCalculating(false);
    }
  }

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.id === selectedPeriodId) ?? null,
    [periods, selectedPeriodId],
  );

  // Filtered rows for Live mode
  const filteredLiveRows = useMemo<PayrollLiveEmployeeEstimate[]>(() => {
    const source = liveEstimate?.employees ?? [];
    const keyword = search.trim().toLowerCase();
    if (!keyword) return source;
    return source.filter(
      (row) =>
        row.employeeId.toLowerCase().includes(keyword) ||
        row.employeeName.toLowerCase().includes(keyword) ||
        row.employeeBarcode.toLowerCase().includes(keyword) ||
        row.employeeRole.toLowerCase().includes(keyword) ||
        row.actualJobs.some((job) => job.toLowerCase().includes(keyword)) ||
        row.dailyRoutes.some((r) => r.routeShort.toLowerCase().includes(keyword)),
    );
  }, [liveEstimate, search]);

  const liveTotals = useMemo(() => {
    return filteredLiveRows.reduce(
      (acc, row) => ({
        dailyStandardAmount: acc.dailyStandardAmount + row.dailyStandardAmount,
        dailyMachineAmount: acc.dailyMachineAmount + row.dailyMachineAmount,
        pieceworkAllocatedAmount:
          acc.pieceworkAllocatedAmount + row.pieceworkAllocatedAmount,
        estimatedTotalPay: acc.estimatedTotalPay + row.estimatedTotalPay,
      }),
      {
        dailyStandardAmount: 0,
        dailyMachineAmount: 0,
        pieceworkAllocatedAmount: 0,
        estimatedTotalPay: 0,
      },
    );
  }, [filteredLiveRows]);

  // Merged & filtered rows for Saved Period mode
  const periodRows = useMemo<PeriodSalaryRow[]>(() => {
    const summaryByEmployee = new Map<string, PayrollEmployeeSummary>();
    for (const summary of summaries) {
      summaryByEmployee.set(summary.employeeId, summary);
    }

    const merged: PeriodSalaryRow[] = [];
    const seen = new Set<string>();

    for (const emp of employees) {
      seen.add(emp.id);
      const summary = summaryByEmployee.get(emp.id);
      const work = attendanceRoutesByEmployee[emp.id];
      const hasLiveAttendance = Boolean(work && work.dailyRoutes.length > 0);
      if (summary) {
        merged.push({
          employeeId: emp.id,
          employeeName: summary.employeeName || emp.name,
          employeeBarcode: summary.employeeBarcode || emp.barcode,
          employeeRole: summary.employeeRole || emp.role,
          actualJobs: work?.actualJobs ?? [],
          dailyRoutes: work?.dailyRoutes ?? [],
          totalTransferCount: work?.totalTransferCount ?? 0,
          dailyStandardDays: summary.dailyStandardDays,
          dailyStandardAmount: summary.dailyStandardAmount,
          dailyMachineDays: summary.dailyMachineDays,
          dailyMachineAmount: summary.dailyMachineAmount,
          pieceworkBatchCount: summary.pieceworkBatchCount,
          pieceworkAllocatedAmount: summary.pieceworkAllocatedAmount,
          adjustmentAmount: summary.adjustmentAmount,
          totalConfirmedPay: summary.totalConfirmedPay,
          pendingValidationCount: summary.pendingValidationCount,
          hasActivity: true,
          status: summary.status,
        });
      } else {
        merged.push({
          employeeId: emp.id,
          employeeName: emp.name,
          employeeBarcode: emp.barcode,
          employeeRole: emp.role,
          actualJobs: work?.actualJobs ?? [],
          dailyRoutes: work?.dailyRoutes ?? [],
          totalTransferCount: work?.totalTransferCount ?? 0,
          dailyStandardDays: 0,
          dailyStandardAmount: 0,
          dailyMachineDays: 0,
          dailyMachineAmount: 0,
          pieceworkBatchCount: 0,
          pieceworkAllocatedAmount: 0,
          adjustmentAmount: 0,
          totalConfirmedPay: 0,
          pendingValidationCount: 0,
          hasActivity: hasLiveAttendance,
          status: hasLiveAttendance ? "needs_recalculate" : "no_activity",
        });
      }
    }

    for (const summary of summaries) {
      if (seen.has(summary.employeeId)) continue;
      const work = attendanceRoutesByEmployee[summary.employeeId];
      merged.push({
        employeeId: summary.employeeId,
        employeeName: summary.employeeName ?? summary.employeeId,
        employeeBarcode: summary.employeeBarcode ?? "",
        employeeRole: summary.employeeRole ?? "—",
        actualJobs: work?.actualJobs ?? [],
        dailyRoutes: work?.dailyRoutes ?? [],
        totalTransferCount: work?.totalTransferCount ?? 0,
        dailyStandardDays: summary.dailyStandardDays,
        dailyStandardAmount: summary.dailyStandardAmount,
        dailyMachineDays: summary.dailyMachineDays,
        dailyMachineAmount: summary.dailyMachineAmount,
        pieceworkBatchCount: summary.pieceworkBatchCount,
        pieceworkAllocatedAmount: summary.pieceworkAllocatedAmount,
        adjustmentAmount: summary.adjustmentAmount,
        totalConfirmedPay: summary.totalConfirmedPay,
        pendingValidationCount: summary.pendingValidationCount,
        hasActivity: true,
        status: summary.status,
      });
    }

    merged.sort((a, b) => {
      if (a.hasActivity !== b.hasActivity) return a.hasActivity ? -1 : 1;
      if (b.totalConfirmedPay !== a.totalConfirmedPay) {
        return b.totalConfirmedPay - a.totalConfirmedPay;
      }
      return a.employeeName.localeCompare(b.employeeName, "id-ID");
    });

    return merged;
  }, [attendanceRoutesByEmployee, employees, summaries]);

  const filteredPeriodRows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return periodRows;
    return periodRows.filter(
      (row) =>
        row.employeeId.toLowerCase().includes(keyword) ||
        row.employeeName.toLowerCase().includes(keyword) ||
        row.employeeBarcode.toLowerCase().includes(keyword) ||
        row.employeeRole.toLowerCase().includes(keyword) ||
        row.actualJobs.some((job) => job.toLowerCase().includes(keyword)) ||
        row.dailyRoutes.some((r) => r.routeShort.toLowerCase().includes(keyword)),
    );
  }, [periodRows, search]);

  const periodTotals = useMemo(() => {
    return filteredPeriodRows.reduce(
      (acc, row) => ({
        dailyStandardAmount: acc.dailyStandardAmount + row.dailyStandardAmount,
        dailyMachineAmount: acc.dailyMachineAmount + row.dailyMachineAmount,
        pieceworkAllocatedAmount:
          acc.pieceworkAllocatedAmount + row.pieceworkAllocatedAmount,
        adjustmentAmount: acc.adjustmentAmount + row.adjustmentAmount,
        totalConfirmedPay: acc.totalConfirmedPay + row.totalConfirmedPay,
      }),
      {
        dailyStandardAmount: 0,
        dailyMachineAmount: 0,
        pieceworkAllocatedAmount: 0,
        adjustmentAmount: 0,
        totalConfirmedPay: 0,
      },
    );
  }, [filteredPeriodRows]);

  const isTodayOnly = Boolean(liveEstimate?.isTodayOnly);
  const isThisWeekActive = useMemo(() => {
    if (!todayDate || !startDate || !endDate) return false;
    const range = getMondaySaturdayFromIso(todayDate, 0);
    return startDate === range.startDate && endDate === range.endDate;
  }, [todayDate, startDate, endDate]);

  const isLastWeekActive = useMemo(() => {
    if (!todayDate || !startDate || !endDate) return false;
    const range = getMondaySaturdayFromIso(todayDate, -1);
    return startDate === range.startDate && endDate === range.endDate;
  }, [todayDate, startDate, endDate]);

  return (
    <div className="space-y-4">
      {migrationRequired && (
        <Alert tone="warning" title="Migrasi Database Penggajian Diperlukan">
          {isDeveloper ? (
            <>
              <p className="text-sm">
                Tabel modul Penggajian belum terpasang di PostgreSQL. Jalankan migrasi
                aman melalui PowerShell sebagai admin database (<code>postgres</code>):
              </p>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
                psql -U postgres -d &lt;nama_database&gt; -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261214_payroll_module.sql
              </pre>
            </>
          ) : (
            <p className="text-sm">
              Modul Penggajian belum diinisialisasi di database server. Hubungi Developer atau tim IT.
            </p>
          )}
        </Alert>
      )}

      {error && !migrationRequired && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      <Card>
        <CardContent className="space-y-4 pt-5">
          {/* Mode toggle + date range / period controls */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => handleSwitchMode("live")}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    viewMode === "live"
                      ? "bg-white text-brand-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Estimasi Live (Hari Ini / Rentang)
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode("period")}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    viewMode === "period"
                      ? "bg-white text-brand-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Periode Tersimpan
                </button>
              </div>

              {viewMode === "live" && liveEstimate && (
                <>
                  <Badge tone={isTodayOnly ? "info" : "brand"} dot>
                    {isTodayOnly
                      ? `Estimasi Hari Ini · ${liveEstimate.startDate}`
                      : `Total Rentang · ${liveEstimate.startDate} s/d ${liveEstimate.endDate} (${liveEstimate.dayCount} hari)`}
                  </Badge>
                  <span className="text-xs text-slate-500">
                    Sync {formatSyncClockWita(liveEstimate.generatedAt)} · Auto-update 30 menit
                  </span>
                </>
              )}

              {viewMode === "period" && selectedPeriod && (
                <Badge
                  tone={payrollPeriodStatusMeta[selectedPeriod.status].tone}
                  dot
                >
                  {payrollPeriodStatusMeta[selectedPeriod.status].label}
                </Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {viewMode === "period" &&
                selectedPeriod &&
                !selectedPeriod.isLocked && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => void handleRecalculateSelectedPeriod()}
                    disabled={loadingPeriod || calculating}
                  >
                    <Calculator size={14} />
                    {calculating ? "Menghitung..." : "Hitung / Sinkron Absensi"}
                  </Button>
                )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  viewMode === "live"
                    ? void fetchLiveEstimate(
                        startDate || undefined,
                        endDate || undefined,
                      )
                    : void loadPeriodModeData()
                }
                disabled={loadingLive || loadingPeriod || calculating}
              >
                <RefreshCw
                  size={14}
                  className={
                    loadingLive || loadingPeriod ? "animate-spin" : ""
                  }
                />
                Muat Ulang
              </Button>
            </div>
          </div>

          {/* Filter Bar */}
          {viewMode === "live" ? (
            <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="w-full sm:max-w-xs">
                  <SearchInput
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari ID, nama, pekerjaan, atau alur..."
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                    <CalendarRange size={14} className="text-slate-400" />
                    Tanggal:
                  </span>
                  <input
                    type="date"
                    aria-label="Dari tanggal"
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className={`${controlBaseClass} min-h-9 w-36 bg-white text-xs`}
                  />
                  <span className="text-xs text-slate-500">s/d</span>
                  <input
                    type="date"
                    aria-label="Sampai tanggal"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                    className={`${controlBaseClass} min-h-9 w-36 bg-white text-xs`}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  variant={isTodayOnly ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => applyLivePreset("today")}
                  disabled={!todayDate || loadingLive}
                >
                  Hari Ini
                </Button>
                <Button
                  type="button"
                  variant={isThisWeekActive ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => applyLivePreset("this_week")}
                  disabled={!todayDate || loadingLive}
                >
                  Minggu Ini
                </Button>
                <Button
                  type="button"
                  variant={isLastWeekActive ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => applyLivePreset("last_week")}
                  disabled={!todayDate || loadingLive}
                >
                  Minggu Lalu
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="w-full sm:max-w-xs">
                <SearchInput
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari ID, nama, pekerjaan, atau alur..."
                />
              </div>
              <select
                aria-label="Pilih periode penggajian"
                value={selectedPeriodId}
                onChange={(e) => handlePeriodChange(e.target.value)}
                disabled={loadingPeriod || periods.length === 0}
                className={`${controlBaseClass} min-h-10 w-full sm:max-w-sm`}
              >
                {periods.length === 0 ? (
                  <option value="">Belum ada periode penggajian</option>
                ) : (
                  periods.map((period) => (
                    <option key={period.id} value={period.id}>
                      {period.periodCode} · {period.startDate} s/d {period.endDate} (
                      {payrollPeriodStatusMeta[period.status].label})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {viewMode === "live" &&
            liveEstimate &&
            liveEstimate.warnings.length > 0 && (
              <Alert tone="warning" title="Catatan Sinkronisasi Data">
                <ul className="list-disc space-y-1 pl-4 text-xs">
                  {liveEstimate.warnings.slice(0, 4).map((warn, idx) => (
                    <li key={`${warn.code}-${idx}`}>{warn.message}</li>
                  ))}
                </ul>
              </Alert>
            )}

          {/* LIVE ESTIMATION TABLE */}
          {viewMode === "live" ? (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[900px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3">Pekerjaan &amp; Alur Pindah</th>
                    <th className="px-4 py-3 text-right">Harian Biasa</th>
                    <th className="px-4 py-3 text-right">Harian Mesin</th>
                    <th className="px-4 py-3 text-right">Borongan</th>
                    <th className="px-4 py-3 text-right">
                      {isTodayOnly ? "Estimasi Hari Ini" : "Total Rentang"}
                    </th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingLive ? (
                    <TableLoadingRow colSpan={7} />
                  ) : filteredLiveRows.length === 0 ? (
                    <TableEmptyRow
                      colSpan={7}
                      title="Belum ada data karyawan yang sesuai filter."
                    />
                  ) : (
                    filteredLiveRows.map((row) => (
                      <tr key={row.employeeId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <span className="font-semibold text-slate-900">
                            {row.employeeName}
                          </span>
                          <p className="font-mono text-xs text-slate-500">
                            {row.employeeId}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {row.actualJobs.length > 0 ||
                          row.dailyRoutes.length > 0 ? (
                            <div className="space-y-1">
                              {row.actualJobs.length > 0 && (
                                <p className="text-xs font-medium text-slate-900">
                                  {row.actualJobs.join(", ")}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-1">
                                {row.dailyRoutes.slice(0, 2).map((route) => (
                                  <span
                                    key={route.workDate}
                                    title={`${route.workDate}: ${route.routeDetailed}`}
                                    className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                                  >
                                    {row.dailyRoutes.length > 1
                                      ? `${route.workDate.slice(5)}: `
                                      : ""}
                                    {route.routeShort}
                                  </span>
                                ))}
                                {row.dailyRoutes.length > 2 && (
                                  <span className="text-[11px] text-slate-500">
                                    +{row.dailyRoutes.length - 2} hari
                                  </span>
                                )}
                                {row.totalTransferCount > 0 && (
                                  <Badge tone="info">
                                    {row.totalTransferCount}× pindah
                                  </Badge>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">
                              {row.employeeRole}
                            </span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-slate-700">
                          {row.dailyStandardAmount > 0 ? (
                            <>
                              <p className="font-medium text-slate-900">
                                {formatRupiah(row.dailyStandardAmount)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {row.dailyStandardDays} hari
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-400">Rp0</span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-slate-700">
                          {row.dailyMachineAmount > 0 ? (
                            <>
                              <p className="font-medium text-slate-900">
                                {formatRupiah(row.dailyMachineAmount)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {row.dailyMachineDays} hari
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-400">Rp0</span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right">
                          {row.pieceworkAllocatedAmount > 0 ? (
                            <>
                              <p className="font-medium text-amber-800">
                                {formatRupiahUnrounded(
                                  row.pieceworkAllocatedAmount,
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {row.pieceworkBatchCount} batch
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-400">Rp0</span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right font-bold text-slate-900">
                          {formatRupiah(row.estimatedTotalPay)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="space-y-1">
                            {row.status === "ready" ? (
                              <Badge tone="success" dot>
                                Siap
                              </Badge>
                            ) : row.status === "ongoing_estimate" ? (
                              <Badge tone="info" dot>
                                Estimasi (Aktif)
                              </Badge>
                            ) : row.status === "pending_validation" ? (
                              <span
                                title={row.validationReasons.join(" | ")}
                                className="inline-flex"
                              >
                                <Badge tone="warning" dot>
                                  {row.pendingValidationCount} perlu cek
                                </Badge>
                              </span>
                            ) : row.status === "non_payable" ? (
                              <Badge tone="neutral">Tidak Dihitung</Badge>
                            ) : row.status === "morning_only" ? (
                              <Badge tone="neutral" dot>
                                Baru Absen Awal
                              </Badge>
                            ) : (
                              <Badge tone="neutral">Belum Ada Aktivitas</Badge>
                            )}
                            {(row.status === "pending_validation" ||
                              row.status === "non_payable") &&
                              row.validationReasons[0] && (
                                <p
                                  className={`max-w-[220px] text-[11px] leading-snug ${
                                    row.status === "non_payable"
                                      ? "text-slate-500"
                                      : "text-amber-700"
                                  }`}
                                >
                                  {row.validationReasons[0]}
                                </p>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {!loadingLive && filteredLiveRows.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                      <td className="px-4 py-3" colSpan={2}>
                        {isTodayOnly
                          ? `Total Estimasi Hari Ini (${filteredLiveRows.length} karyawan)`
                          : `Total Rentang ${startDate} s/d ${endDate} (${filteredLiveRows.length} karyawan)`}
                      </td>
                      <td className="tabular px-4 py-3 text-right">
                        {formatRupiah(liveTotals.dailyStandardAmount)}
                      </td>
                      <td className="tabular px-4 py-3 text-right">
                        {formatRupiah(liveTotals.dailyMachineAmount)}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-amber-800">
                        {formatRupiahUnrounded(
                          liveTotals.pieceworkAllocatedAmount,
                        )}
                      </td>
                      <td className="tabular px-4 py-3 text-right font-bold">
                        {formatRupiah(liveTotals.estimatedTotalPay)}
                      </td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          ) : (
            /* SAVED PERIOD TABLE */
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[920px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3">Pekerjaan &amp; Alur Pindah</th>
                    <th className="px-4 py-3 text-right">Harian Biasa</th>
                    <th className="px-4 py-3 text-right">Harian Mesin</th>
                    <th className="px-4 py-3 text-right">Borongan</th>
                    <th className="px-4 py-3 text-right">Koreksi</th>
                    <th className="px-4 py-3 text-right">Total Gaji</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingPeriod ? (
                    <TableLoadingRow colSpan={8} />
                  ) : filteredPeriodRows.length === 0 ? (
                    <TableEmptyRow
                      colSpan={8}
                      title="Belum ada data karyawan yang sesuai filter."
                    />
                  ) : (
                    filteredPeriodRows.map((row) => (
                      <tr key={row.employeeId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          {selectedPeriodId && row.hasActivity ? (
                            <Link
                              href={`/payroll/periods/${selectedPeriodId}/employees/${encodeURIComponent(row.employeeId)}`}
                              className="font-semibold text-brand-700 hover:underline"
                            >
                              {row.employeeName}
                            </Link>
                          ) : (
                            <span className="font-semibold text-slate-900">
                              {row.employeeName}
                            </span>
                          )}
                          <p className="font-mono text-xs text-slate-500">
                            {row.employeeId}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {row.actualJobs.length > 0 ||
                          row.dailyRoutes.length > 0 ? (
                            <div className="space-y-1">
                              {row.actualJobs.length > 0 && (
                                <p className="text-xs font-medium text-slate-900">
                                  {row.actualJobs.join(", ")}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-1">
                                {row.dailyRoutes.slice(0, 2).map((route) => (
                                  <span
                                    key={route.workDate}
                                    title={`${route.workDate}: ${route.routeDetailed}`}
                                    className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                                  >
                                    {row.dailyRoutes.length > 1
                                      ? `${route.workDate.slice(5)}: `
                                      : ""}
                                    {route.routeShort}
                                  </span>
                                ))}
                                {row.dailyRoutes.length > 2 && (
                                  <span className="text-[11px] text-slate-500">
                                    +{row.dailyRoutes.length - 2} hari
                                  </span>
                                )}
                                {row.totalTransferCount > 0 && (
                                  <Badge tone="info">
                                    {row.totalTransferCount}× pindah
                                  </Badge>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">
                              {row.employeeRole}
                            </span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-slate-700">
                          {row.dailyStandardAmount > 0 ? (
                            <>
                              <p className="font-medium text-slate-900">
                                {formatRupiah(row.dailyStandardAmount)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {row.dailyStandardDays} hari
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-400">Rp0</span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-slate-700">
                          {row.dailyMachineAmount > 0 ? (
                            <>
                              <p className="font-medium text-slate-900">
                                {formatRupiah(row.dailyMachineAmount)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {row.dailyMachineDays} hari
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-400">Rp0</span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right">
                          {row.pieceworkAllocatedAmount > 0 ? (
                            <>
                              <p className="font-medium text-amber-800">
                                {formatRupiahUnrounded(
                                  row.pieceworkAllocatedAmount,
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {row.pieceworkBatchCount} batch
                              </p>
                            </>
                          ) : (
                            <span className="text-slate-400">Rp0</span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-slate-700">
                          {row.adjustmentAmount !== 0 ? (
                            formatRupiah(row.adjustmentAmount)
                          ) : (
                            <span className="text-slate-400">Rp0</span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right font-bold text-slate-900">
                          {formatRupiah(row.totalConfirmedPay)}
                        </td>
                        <td className="px-4 py-3">
                          {row.status === "ready" ? (
                            <Badge tone="success" dot>
                              Siap
                            </Badge>
                          ) : row.status === "pending_validation" ? (
                            <Badge tone="warning" dot>
                              {row.pendingValidationCount} perlu cek
                            </Badge>
                          ) : row.status === "needs_recalculate" ? (
                            <Badge tone="info" dot>
                              Perlu Hitung Gaji
                            </Badge>
                          ) : (
                            <Badge tone="neutral">Belum Ada Aktivitas</Badge>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {!loadingPeriod && filteredPeriodRows.length > 0 && (
                  <tfoot>
                    <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                      <td className="px-4 py-3" colSpan={2}>
                        Total ({filteredPeriodRows.length} karyawan)
                      </td>
                      <td className="tabular px-4 py-3 text-right">
                        {formatRupiah(periodTotals.dailyStandardAmount)}
                      </td>
                      <td className="tabular px-4 py-3 text-right">
                        {formatRupiah(periodTotals.dailyMachineAmount)}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-amber-800">
                        {formatRupiahUnrounded(
                          periodTotals.pieceworkAllocatedAmount,
                        )}
                      </td>
                      <td className="tabular px-4 py-3 text-right">
                        {formatRupiah(periodTotals.adjustmentAmount)}
                      </td>
                      <td className="tabular px-4 py-3 text-right font-bold">
                        {formatRupiah(periodTotals.totalConfirmedPay)}
                      </td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
