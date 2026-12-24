"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  FlaskConical,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wallet,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  FieldLabel,
  Modal,
  PageHeader,
  SearchInput,
  StatCard,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { canRoleAccessPath } from "@/lib/authRoles";
import { formatRupiah } from "@/lib/payroll/money";
import {
  formatSyncClockWita,
  usePayrollRealtimeSync,
} from "@/lib/payroll/usePayrollLiveSync";
import {
  payrollPeriodStatusMeta,
  type PayrollLiveEstimateResponse,
  type PayrollPeriod,
  type PayrollPeriodStatus,
} from "@/types/payroll";

function getIsoDateOffset(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getMondaySaturdayRange(weekOffset: number): {
  startDate: string;
  endDate: string;
  title: string;
} {
  const now = new Date();
  const day = now.getDay(); // 0=Sun..6=Sat
  const diffToMonday = (day === 0 ? -6 : 1 - day) + weekOffset * 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday);
  const saturday = new Date(monday);
  saturday.setDate(monday.getDate() + 5);

  const fmt = (dt: Date) =>
    `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;

  const startDate = fmt(monday);
  const endDate = fmt(saturday);
  const label = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return {
    startDate,
    endDate,
    title: `Payroll Mingguan (${label.format(monday)} – ${label.format(saturday)})`,
  };
}

function addDaysToIso(isoDate: string, deltaDays: number): string {
  const baseMs = Date.parse(`${isoDate}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return isoDate;
  const next = new Date(baseMs + deltaDays * 86_400_000);
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

function getMondaySaturdayFromIso(
  baseIso: string,
  weekOffset: number,
): { startDate: string; endDate: string } {
  const baseMs = Date.parse(`${baseIso}T00:00:00Z`);
  if (!Number.isFinite(baseMs)) return { startDate: baseIso, endDate: baseIso };
  const day = new Date(baseMs).getUTCDay();
  const diffToMonday = (day === 0 ? -6 : 1 - day) + weekOffset * 7;
  const startDate = addDaysToIso(baseIso, diffToMonday);
  return { startDate, endDate: addDaysToIso(startDate, 5) };
}

export default function PayrollDashboardPage() {
  const { authenticated, role, devManualToolsEnabled } = useAuthSession();
  const canAccessManualTest =
    devManualToolsEnabled &&
    canRoleAccessPath(
      authenticated ? role : null,
      "/payroll/manual-test",
    );
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [liveEstimate, setLiveEstimate] =
    useState<PayrollLiveEstimateResponse | null>(null);
  const [loadingEstimate, setLoadingEstimate] = useState(true);
  const [estimateStartDate, setEstimateStartDate] = useState("");
  const [estimateEndDate, setEstimateEndDate] = useState("");
  const [todayDate, setTodayDate] = useState("");
  const [error, setError] = useState("");
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | PayrollPeriodStatus>("all");
  const [search, setSearch] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Create period modal
  const [createOpen, setCreateOpen] = useState(false);
  const defaultRange = useMemo(() => getMondaySaturdayRange(0), []);
  const [title, setTitle] = useState(defaultRange.title);
  const [startDate, setStartDate] = useState(defaultRange.startDate);
  const [endDate, setEndDate] = useState(defaultRange.endDate);
  const [notes, setNotes] = useState("");
  const [creating, setCreating] = useState(false);
  const [calculatingId, setCalculatingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");

  const loadEstimate = useCallback(
    async (
      nextStart?: string,
      nextEnd?: string,
      options?: { silent?: boolean },
    ) => {
      const silent = Boolean(options?.silent);
      if (!silent) setLoadingEstimate(true);
      try {
        const params = new URLSearchParams();
        if (nextStart) params.set("startDate", nextStart);
        if (nextEnd) params.set("endDate", nextEnd);
        const qs = params.toString();
        const response = await fetch(
          qs ? `/api/payroll/estimate?${qs}` : "/api/payroll/estimate",
          { cache: "no-store" },
        );
        const data = await response.json();
        if (!response.ok) {
          if (!silent && data?.code === "PAYROLL_MIGRATION_REQUIRED") {
            setMigrationRequired(true);
          }
          return;
        }
        const estimate = data as PayrollLiveEstimateResponse;
        setLiveEstimate(estimate);
        setTodayDate(estimate.todayDate);
        setEstimateStartDate(estimate.startDate);
        setEstimateEndDate(estimate.endDate);
      } catch {
        // Keep period error handling clean
      } finally {
        if (!silent) setLoadingEstimate(false);
      }
    },
    [],
  );

  const loadPeriods = useCallback(async (options?: { silent?: boolean }) => {
    const silent = Boolean(options?.silent);
    if (!silent) {
      setLoading(true);
      setError("");
    }
    try {
      const response = await fetch("/api/payroll/periods", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        if (!silent) {
          if (data?.code === "PAYROLL_MIGRATION_REQUIRED") {
            setMigrationRequired(true);
          }
          setError(data?.error ?? "Gagal memuat data penggajian.");
        }
        return;
      }
      setMigrationRequired(false);
      setPeriods(data.periods ?? []);
    } catch {
      if (!silent) setError("Tidak dapat terhubung ke server penggajian.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  // Realtime sync on Absensi Produksi / Laporan changes + auto-update every 30 minutes
  usePayrollRealtimeSync(() => {
    void loadEstimate(
      estimateStartDate || undefined,
      estimateEndDate || undefined,
      { silent: true },
    );
    void loadPeriods({ silent: true });
  }, !migrationRequired);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/payroll/periods", { cache: "no-store" }).then((res) =>
        res.json().then((data) => ({ ok: res.ok, data })),
      ),
      fetch("/api/payroll/estimate", { cache: "no-store" })
        .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
        .catch(() => ({ ok: false, data: null })),
    ])
      .then(([periodsRes, estimateRes]) => {
        if (cancelled) return;
        if (!periodsRes.ok) {
          if (periodsRes.data?.code === "PAYROLL_MIGRATION_REQUIRED") {
            setMigrationRequired(true);
          }
          setError(periodsRes.data?.error ?? "Gagal memuat data penggajian.");
        } else {
          setMigrationRequired(false);
          setError("");
          setPeriods(periodsRes.data.periods ?? []);
        }

        if (estimateRes.ok && estimateRes.data) {
          const estimate = estimateRes.data as PayrollLiveEstimateResponse;
          setLiveEstimate(estimate);
          setTodayDate(estimate.todayDate);
          setEstimateStartDate(estimate.startDate);
          setEstimateEndDate(estimate.endDate);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Tidak dapat terhubung ke server penggajian.");
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setLoadingEstimate(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleEstimateStartChange(nextStart: string) {
    setEstimateStartDate(nextStart);
    if (!nextStart) return;
    const adjustedEnd =
      !estimateEndDate || estimateEndDate < nextStart
        ? nextStart
        : estimateEndDate;
    setEstimateEndDate(adjustedEnd);
    void loadEstimate(nextStart, adjustedEnd);
  }

  function handleEstimateEndChange(nextEnd: string) {
    setEstimateEndDate(nextEnd);
    if (!nextEnd) return;
    const adjustedStart =
      !estimateStartDate || estimateStartDate > nextEnd
        ? nextEnd
        : estimateStartDate;
    setEstimateStartDate(adjustedStart);
    void loadEstimate(adjustedStart, nextEnd);
  }

  function applyEstimatePreset(preset: "today" | "this_week") {
    if (!todayDate) return;
    if (preset === "today") {
      setEstimateStartDate(todayDate);
      setEstimateEndDate(todayDate);
      void loadEstimate(todayDate, todayDate);
      return;
    }
    const range = getMondaySaturdayFromIso(todayDate, 0);
    setEstimateStartDate(range.startDate);
    setEstimateEndDate(range.endDate);
    void loadEstimate(range.startDate, range.endDate);
  }

  const filteredPeriods = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return periods.filter((period) => {
      if (statusFilter !== "all" && period.status !== statusFilter) return false;
      if (dateFrom && period.endDate < dateFrom) return false;
      if (dateTo && period.startDate > dateTo) return false;
      if (
        keyword &&
        !period.periodCode.toLowerCase().includes(keyword) &&
        !period.title.toLowerCase().includes(keyword)
      ) {
        return false;
      }
      return true;
    });
  }, [periods, statusFilter, dateFrom, dateTo, search]);

  const kpi = useMemo(() => {
    const activeEmployees = filteredPeriods.reduce(
      (max, p) => Math.max(max, p.activeEmployeeCount ?? 0),
      0,
    );
    const totalDaily = filteredPeriods.reduce(
      (sum, p) => sum + (p.totalDailyAmount ?? 0),
      0,
    );
    const totalDailyStandard = filteredPeriods.reduce(
      (sum, p) => sum + (p.totalDailyStandardAmount ?? 0),
      0,
    );
    const totalDailyMachine = filteredPeriods.reduce(
      (sum, p) => sum + (p.totalDailyMachineAmount ?? 0),
      0,
    );
    const totalPieceworkGross = filteredPeriods.reduce(
      (sum, p) => sum + (p.totalPieceworkGrossValue ?? 0),
      0,
    );
    const totalConfirmed = filteredPeriods.reduce(
      (sum, p) => sum + (p.totalConfirmedPay ?? 0),
      0,
    );
    const pendingValidation = filteredPeriods.reduce(
      (sum, p) => sum + (p.pendingValidationCount ?? 0),
      0,
    );
    const awaitingApproval = filteredPeriods.filter(
      (p) => p.status === "reviewed",
    ).length;
    const paidCount = filteredPeriods.filter((p) => p.status === "paid").length;

    return {
      activeEmployees,
      totalDaily,
      totalDailyStandard,
      totalDailyMachine,
      totalPieceworkGross,
      totalConfirmed,
      pendingValidation,
      awaitingApproval,
      paidCount,
    };
  }, [filteredPeriods]);

  async function handleCreatePeriod(event: React.FormEvent) {
    event.preventDefault();
    setCreating(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/payroll/periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, startDate, endDate, notes }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal membuat periode penggajian.");
        return;
      }
      setCreateOpen(false);
      setNotes("");
      setFeedback(`Periode ${data.period.periodCode} berhasil dibuat.`);
      await loadPeriods();
    } catch {
      setError("Gagal menghubungi server saat membuat periode.");
    } finally {
      setCreating(false);
    }
  }

  async function handleQuickCalculate(period: PayrollPeriod) {
    setCalculatingId(period.id);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(`/api/payroll/periods/${period.id}/calculate`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal menghitung penggajian.");
        return;
      }
      setFeedback(
        `Perhitungan ${period.periodCode} selesai: ${data.summaryCount} karyawan, ${data.dailyEntryCount} entri harian, ${data.pieceworkBatchCount} batch borongan.`,
      );
      await loadPeriods();
    } catch {
      setError("Gagal menghubungi server saat menghitung penggajian.");
    } finally {
      setCalculatingId(null);
    }
  }

  function applyWeekPreset(weekOffset: number) {
    const range = getMondaySaturdayRange(weekOffset);
    setStartDate(range.startDate);
    setEndDate(range.endDate);
    setTitle(range.title);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Payroll Management"
        title="Dashboard Penggajian PGA"
        description="Perhitungan gaji berbasis aktivitas kerja aktual dari Absensi Produksi dan hasil produksi (Harian Biasa, Harian Mesin, Borongan Kanji & Kayu Manis)."
        actions={
          <>
            <Link href="/payroll/employees">
              <Button variant="secondary" size="md">
                <Users size={15} />
                Gaji Karyawan
              </Button>
            </Link>
            {canAccessManualTest && (
              <Link href="/payroll/manual-test">
                <Button variant="secondary" size="md">
                  <FlaskConical size={15} />
                  Uji Manual
                </Button>
              </Link>
            )}
            <Link href="/payroll/rates">
              <Button variant="secondary" size="md">
                <SlidersHorizontal size={15} />
                Master Tarif
              </Button>
            </Link>
            <Link href="/payroll/audit">
              <Button variant="secondary" size="md">
                <ShieldCheck size={15} />
                Audit Log
              </Button>
            </Link>
            <Button
              variant="primary"
              size="md"
              onClick={() => setCreateOpen(true)}
              disabled={migrationRequired}
            >
              <Plus size={15} />
              Buat Periode
            </Button>
          </>
        }
      />

      {migrationRequired && (
        <Alert tone="warning" title="Migrasi Database Penggajian Diperlukan">
          {authenticated && role === "developer" ? (
            <>
              <p className="text-sm">
                Tabel modul Penggajian belum terpasang di PostgreSQL. Jalankan migrasi
                aman berikut melalui PowerShell sebagai admin database (<code>postgres</code>):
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

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={liveEstimate?.isTodayOnly ? "info" : "brand"} dot>
            {liveEstimate
              ? liveEstimate.isTodayOnly
                ? `Estimasi Hari Ini · ${liveEstimate.startDate}`
                : `Total Rentang · ${liveEstimate.startDate} s/d ${liveEstimate.endDate} (${liveEstimate.dayCount} hari)`
              : "Memuat Estimasi Hari Ini..."}
          </Badge>
          {liveEstimate && liveEstimate.totals.ongoingShiftCount > 0 && (
            <span className="text-xs text-slate-500">
              Termasuk {liveEstimate.totals.ongoingShiftCount} shift aktif berjalan
            </span>
          )}
          {liveEstimate && (
            <span className="text-xs text-slate-500">
              · Sync {formatSyncClockWita(liveEstimate.generatedAt)} · Auto-update 30 menit
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Estimasi dari tanggal"
            value={estimateStartDate}
            onChange={(e) => handleEstimateStartChange(e.target.value)}
            className={`${controlBaseClass} min-h-9 w-36 text-xs`}
          />
          <span className="text-xs text-slate-500">s/d</span>
          <input
            type="date"
            aria-label="Estimasi sampai tanggal"
            value={estimateEndDate}
            min={estimateStartDate || undefined}
            onChange={(e) => handleEstimateEndChange(e.target.value)}
            className={`${controlBaseClass} min-h-9 w-36 text-xs`}
          />
          <Button
            type="button"
            variant={liveEstimate?.isTodayOnly ? "primary" : "secondary"}
            size="sm"
            onClick={() => applyEstimatePreset("today")}
            disabled={!todayDate || loadingEstimate}
          >
            Hari Ini
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => applyEstimatePreset("this_week")}
            disabled={!todayDate || loadingEstimate}
          >
            Minggu Ini
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              void loadEstimate(
                estimateStartDate || undefined,
                estimateEndDate || undefined,
              )
            }
            disabled={loadingEstimate}
          >
            <RefreshCw
              size={13}
              className={loadingEstimate ? "animate-spin" : ""}
            />
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={
            liveEstimate?.isTodayOnly
              ? "Estimasi Gaji Hari Ini"
              : "Total Estimasi Rentang Tanggal"
          }
          value={formatRupiah(
            liveEstimate?.totals.estimatedTotalPay ?? kpi.totalConfirmed,
          )}
          note={`Harian ${formatRupiah(liveEstimate?.totals.totalDailyAmount ?? kpi.totalDaily)} · Borongan ${formatRupiah(liveEstimate?.totals.pieceworkAllocatedAmount ?? kpi.totalPieceworkGross)}`}
          icon={<Wallet size={18} />}
          tone="brand"
        />
        <StatCard
          label={
            liveEstimate?.isTodayOnly
              ? "Upah Harian Hari Ini"
              : "Upah Harian (Rentang)"
          }
          value={formatRupiah(
            liveEstimate?.totals.totalDailyAmount ?? kpi.totalDaily,
          )}
          note={`Biasa ${formatRupiah(liveEstimate?.totals.dailyStandardAmount ?? kpi.totalDailyStandard)} · Mesin ${formatRupiah(liveEstimate?.totals.dailyMachineAmount ?? kpi.totalDailyMachine)}`}
          icon={<Calculator size={18} />}
          tone="info"
        />
        <StatCard
          label={
            liveEstimate?.isTodayOnly
              ? "Pekerja Beraktivitas Hari Ini"
              : "Pekerja Beraktivitas (Rentang)"
          }
          value={liveEstimate?.totals.activeEmployeeCount ?? kpi.activeEmployees}
          unit="orang"
          note={`${filteredPeriods.length} periode tersimpan · ${kpi.paidCount} sudah dibayarkan`}
          icon={<Users size={18} />}
          tone="info"
        />
        <StatCard
          label="Perlu Cek & Persetujuan"
          value={
            liveEstimate?.totals.pendingValidationCount ?? kpi.pendingValidation
          }
          unit="item"
          note={`${kpi.awaitingApproval} periode menunggu approval Manajer`}
          icon={
            (liveEstimate?.totals.pendingValidationCount ??
              kpi.pendingValidation) > 0 ? (
              <AlertTriangle size={18} />
            ) : (
              <CheckCircle2 size={18} />
            )
          }
          tone={
            (liveEstimate?.totals.pendingValidationCount ??
              kpi.pendingValidation) > 0
              ? "warning"
              : "success"
          }
        />
      </div>

      <Card>
        <CardHeader
          title="Daftar Periode Penggajian"
          description="Kelola periode penggajian, jalankan perhitungan dari Absensi Produksi & Laporan Produksi, serta pantau status persetujuan."
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadPeriods()}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Muat Ulang
            </Button>
          }
        />
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-4">
            <SearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari kode / nama periode..."
            />
            <select
              aria-label="Filter status periode"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as "all" | PayrollPeriodStatus)
              }
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="all">Semua Status</option>
              <option value="draft">Draft</option>
              <option value="calculated">Terhitung</option>
              <option value="reviewed">Diperiksa HRD</option>
              <option value="approved">Disetujui Manajer</option>
              <option value="paid">Dibayarkan</option>
              <option value="revision_requested">Perlu Perbaikan</option>
            </select>
            <input
              type="date"
              aria-label="Filter mulai tanggal"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            />
            <input
              type="date"
              aria-label="Filter sampai tanggal"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            />
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[920px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-3">Periode</th>
                  <th className="px-4 py-3">Rentang Tanggal</th>
                  <th className="px-4 py-3 text-right">Pekerja</th>
                  <th className="px-4 py-3 text-right">Upah Harian</th>
                  <th className="px-4 py-3 text-right">Upah Borongan</th>
                  <th className="px-4 py-3 text-right">Total Gaji</th>
                  <th className="px-4 py-3 text-center">Validasi</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <TableLoadingRow colSpan={9} />
                ) : filteredPeriods.length === 0 ? (
                  <TableEmptyRow
                    colSpan={9}
                    title="Belum ada periode penggajian. Klik 'Buat Periode' untuk memulai."
                  />
                ) : (
                  filteredPeriods.map((period) => {
                    const statusMeta = payrollPeriodStatusMeta[period.status];
                    const isBusy = calculatingId === period.id;
                    return (
                      <tr key={period.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <Link
                            href={`/payroll/periods/${period.id}`}
                            className="font-semibold text-brand-700 hover:underline"
                          >
                            {period.periodCode}
                          </Link>
                          <p className="text-xs text-slate-500">{period.title}</p>
                        </td>
                        <td className="tabular px-4 py-3 text-slate-700">
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                            <CalendarRange size={13} className="text-slate-400" />
                            {period.startDate} s/d {period.endDate}
                          </span>
                        </td>
                        <td className="tabular px-4 py-3 text-right font-medium text-slate-900">
                          {period.activeEmployeeCount ?? 0}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-slate-700">
                          {formatRupiah(period.totalDailyAmount ?? 0)}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-amber-800">
                          {formatRupiah(
                            period.totalPieceworkAllocatedAmount ??
                              period.totalPieceworkGrossValue ??
                              0,
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right font-bold text-slate-900">
                          {formatRupiah(period.totalConfirmedPay ?? 0)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {(period.pendingValidationCount ?? 0) > 0 ? (
                            <Badge tone="warning" dot>
                              {period.pendingValidationCount} perlu cek
                            </Badge>
                          ) : period.lastCalculatedAt ? (
                            <Badge tone="success" dot>
                              Siap
                            </Badge>
                          ) : (
                            <Badge tone="neutral">Belum dihitung</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={statusMeta.tone} dot>
                            {statusMeta.label}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {!period.isLocked && (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={isBusy}
                                onClick={() => void handleQuickCalculate(period)}
                              >
                                <Calculator size={13} />
                                {isBusy ? "Menghitung..." : "Hitung"}
                              </Button>
                            )}
                            <Link href={`/payroll/periods/${period.id}`}>
                              <Button variant="primary" size="sm">
                                <ClipboardList size={13} />
                                Detail
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Periode Penggajian Baru"
        subtitle="Tentukan rentang tanggal aktivitas kerja yang akan dihitung dari Absensi Produksi dan hasil produksi."
        size="md"
      >
        <form onSubmit={handleCreatePeriod} className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => applyWeekPreset(0)}
            >
              Minggu Ini (Sen–Sab)
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => applyWeekPreset(-1)}
            >
              Minggu Lalu (Sen–Sab)
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                const today = getIsoDateOffset(0);
                setStartDate(today);
                setEndDate(today);
                setTitle(`Payroll Harian (${today})`);
              }}
            >
              Hari Ini Saja
            </Button>
          </div>

          <FieldLabel label="Nama Periode" required>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
              placeholder="Contoh: Payroll Mingguan Desember W2"
            />
          </FieldLabel>

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Tanggal Mulai" required>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              />
            </FieldLabel>
            <FieldLabel label="Tanggal Akhir" required>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              />
            </FieldLabel>
          </div>

          <FieldLabel label="Catatan (Opsional)">
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={`${controlBaseClass} py-2`}
              placeholder="Catatan tambahan periode..."
            />
          </FieldLabel>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setCreateOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={creating}>
              {creating ? "Menyimpan..." : "Simpan Periode"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
