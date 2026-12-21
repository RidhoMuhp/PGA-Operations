"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Eye,
  Lock,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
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
} from "@/components/ui";
import { formatWorkClock, formatWorkDuration } from "@/lib/attendance";
import { PAYROLL_APPROVE_ROLES } from "@/lib/authRoles";
import { formatRupiah, formatRupiahUnrounded } from "@/lib/payroll/money";
import {
  KNOWN_PIECEWORK_VARIANTS,
  payrollAllocationStatusMeta,
  payrollPeriodStatusMeta,
  payrollSchemeMeta,
  payrollValidationStatusMeta,
  type PayrollAdjustmentType,
  type PayrollPeriodDetailResponse,
  type PayrollPeriodStatus,
  type PayrollPieceworkScheme,
} from "@/types/payroll";
import type { Employee } from "@/types/operations";

type DetailTab =
  | "employees"
  | "divisions"
  | "daily"
  | "piecework"
  | "adjustments";

export default function PayrollPeriodDetailPage() {
  const params = useParams<{ id: string }>();
  const periodId = params?.id ?? "";
  const { role } = useAuthSession();

  const canApprove = Boolean(role && PAYROLL_APPROVE_ROLES.includes(role));

  const [detail, setDetail] = useState<PayrollPeriodDetailResponse | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [activeTab, setActiveTab] = useState<DetailTab>("employees");

  // Filters
  const [search, setSearch] = useState("");
  const [schemeFilter, setSchemeFilter] = useState("all");
  const [divisionFilter, setDivisionFilter] = useState("all");
  const [validationFilter, setValidationFilter] = useState("all");

  // Manual piecework batch modal (Kayu Manis / Kanji verified)
  const [pwOpen, setPwOpen] = useState(false);
  const [pwDate, setPwDate] = useState("");
  const [pwScheme, setPwScheme] = useState<PayrollPieceworkScheme>("piecework_cinnamon");
  const [pwVariant, setPwVariant] = useState("cinnamon_dus");
  const [pwLabel, setPwLabel] = useState("Borongan Kayu Manis");
  const [pwQty, setPwQty] = useState("");
  const [pwParticipants, setPwParticipants] = useState<string[]>([]);

  // Adjustment modal
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjEmployeeId, setAdjEmployeeId] = useState("");
  const [adjType, setAdjType] = useState<PayrollAdjustmentType>("addition");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");

  const loadDetail = useCallback(async () => {
    if (!periodId) return;
    setLoading(true);
    setError("");
    try {
      const [detailRes, ratesRes] = await Promise.all([
        fetch(`/api/payroll/periods/${periodId}`, { cache: "no-store" }),
        fetch("/api/payroll/rates", { cache: "no-store" }),
      ]);
      const detailData = await detailRes.json();
      if (!detailRes.ok) {
        setError(detailData?.error ?? "Gagal memuat detail periode penggajian.");
        return;
      }
      setDetail(detailData);
      setPwDate((current) => current || detailData.period.startDate);

      if (ratesRes.ok) {
        const ratesData = await ratesRes.json();
        setEmployees(ratesData.employees ?? []);
      }
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, [periodId]);

  useEffect(() => {
    if (!periodId) return;
    let cancelled = false;
    Promise.all([
      fetch(`/api/payroll/periods/${periodId}`, { cache: "no-store" }).then((r) =>
        r.json().then((data) => ({ ok: r.ok, data })),
      ),
      fetch("/api/payroll/rates", { cache: "no-store" }).then((r) =>
        r.json().then((data) => ({ ok: r.ok, data })),
      ),
    ])
      .then(([detailRes, ratesRes]) => {
        if (cancelled) return;
        if (!detailRes.ok) {
          setError(detailRes.data?.error ?? "Gagal memuat detail periode penggajian.");
          return;
        }
        setError("");
        setDetail(detailRes.data);
        setPwDate((current) => current || detailRes.data.period.startDate);
        if (ratesRes.ok) {
          setEmployees(ratesRes.data.employees ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Tidak dapat terhubung ke server.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [periodId]);

  async function handleCalculate() {
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(`/api/payroll/periods/${periodId}/calculate`, {
        method: "POST",
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal menghitung penggajian.");
        return;
      }
      setFeedback(
        `Perhitungan selesai: ${data.summaryCount} karyawan, ${data.dailyEntryCount} entri harian, ${data.pieceworkBatchCount} batch borongan.`,
      );
      await loadDetail();
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setBusy(false);
    }
  }

  async function handleTransitionStatus(targetStatus: PayrollPeriodStatus) {
    let reason: string | null = null;
    if (targetStatus === "revision_requested") {
      const input = window.prompt("Masukkan alasan pengembalian untuk revisi:");
      if (!input || !input.trim()) return;
      reason = input.trim();
    } else if (targetStatus === "approved") {
      const ok = window.confirm(
        "Setujui dan kunci periode penggajian ini? Setelah disetujui, perhitungan tidak dapat diubah langsung kecuali melalui Koreksi (Adjustment) beraudit.",
      );
      if (!ok) return;
    } else if (targetStatus === "paid") {
      const ok = window.confirm(
        "Tandai periode penggajian ini sebagai DIBAYARKAN? Status Dibayarkan bersifat permanen (immutable).",
      );
      if (!ok) return;
    }

    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(`/api/payroll/periods/${periodId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetStatus, reason }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal mengubah status periode.");
        return;
      }
      setFeedback(
        `Status periode berhasil diubah menjadi ${payrollPeriodStatusMeta[targetStatus].label}.`,
      );
      await loadDetail();
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreatePiecework(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const outputUnit = pwScheme === "piecework_cinnamon" ? "dus" : "zak";
      const response = await fetch("/api/payroll/piecework", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodId,
          workDate: pwDate,
          payrollScheme: pwScheme,
          productVariant: pwVariant,
          productLabel: pwLabel,
          outputQuantity: Number(pwQty),
          outputUnit,
          participantEmployeeIds: pwParticipants,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal menambahkan batch borongan.");
        return;
      }
      setPwOpen(false);
      setPwQty("");
      setPwParticipants([]);
      setFeedback(
        "Batch borongan terverifikasi ditambahkan. Klik 'Hitung / Hitung Ulang' agar rekap karyawan ikut tersinkronisasi.",
      );
      await loadDetail();
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePiecework(batchId: string) {
    if (!window.confirm("Hapus batch borongan manual ini?")) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/payroll/piecework/${batchId}`, {
        method: "DELETE",
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal menghapus batch borongan.");
        return;
      }
      setFeedback("Batch borongan dihapus.");
      await loadDetail();
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAdjustment(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/payroll/adjustments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          periodId,
          employeeId: adjEmployeeId,
          adjustmentType: adjType,
          amount: Number(adjAmount),
          reason: adjReason,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal menyimpan koreksi penggajian.");
        return;
      }
      setAdjOpen(false);
      setAdjAmount("");
      setAdjReason("");
      setFeedback("Koreksi penggajian tercatat pada audit trail.");
      await loadDetail();
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setBusy(false);
    }
  }

  function toggleParticipant(empId: string) {
    setPwParticipants((current) =>
      current.includes(empId)
        ? current.filter((id) => id !== empId)
        : [...current, empId],
    );
  }

  const filteredSummaries = useMemo(() => {
    if (!detail) return [];
    const kw = search.trim().toLowerCase();
    return detail.summaries.filter((s) => {
      if (validationFilter === "pending" && s.pendingValidationCount === 0) return false;
      if (validationFilter === "ready" && s.pendingValidationCount > 0) return false;
      if (!kw) return true;
      return (
        s.employeeId.toLowerCase().includes(kw) ||
        (s.employeeName ?? "").toLowerCase().includes(kw) ||
        (s.employeeRole ?? "").toLowerCase().includes(kw)
      );
    });
  }, [detail, search, validationFilter]);

  const filteredDailyEntries = useMemo(() => {
    if (!detail) return [];
    const kw = search.trim().toLowerCase();
    return detail.dailyEntries.filter((entry) => {
      if (schemeFilter !== "all" && entry.payrollScheme !== schemeFilter) return false;
      if (divisionFilter !== "all" && entry.divisionId !== divisionFilter) return false;
      if (
        validationFilter === "pending" &&
        (entry.validationStatus === "valid" ||
          entry.validationStatus === "same_day_secondary_segment")
      ) {
        return false;
      }
      if (
        validationFilter === "ready" &&
        entry.validationStatus !== "valid" &&
        entry.validationStatus !== "same_day_secondary_segment"
      ) {
        return false;
      }
      if (!kw) return true;
      return (
        entry.employeeId.toLowerCase().includes(kw) ||
        (entry.employeeName ?? "").toLowerCase().includes(kw) ||
        entry.activityLabel.toLowerCase().includes(kw) ||
        entry.workDate.includes(kw)
      );
    });
  }, [detail, search, schemeFilter, divisionFilter, validationFilter]);

  if (loading && !detail) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-slate-500">
          Memuat detail periode penggajian...
        </CardContent>
      </Card>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-4">
        <Alert tone="danger">{error || "Periode penggajian tidak ditemukan."}</Alert>
        <Link href="/payroll">
          <Button variant="secondary" size="md">
            Kembali ke Dashboard Penggajian
          </Button>
        </Link>
      </div>
    );
  }

  const { period, divisionRecap, pieceworkBatches, adjustments, warnings } = detail;
  const statusMeta = payrollPeriodStatusMeta[period.status];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${period.periodCode} · ${period.startDate} s/d ${period.endDate}`}
        title={period.title}
        description={
          period.isLocked
            ? `Periode terkunci (${statusMeta.label}). Perubahan hanya dapat dilakukan melalui mekanisme Koreksi (Adjustment) beraudit.`
            : "Jalankan perhitungan dari data Absensi Produksi & hasil produksi aktual, lalu lakukan pemeriksaan HRD dan persetujuan Manajer."
        }
        backHref="/payroll"
        backLabel="Kembali ke Dashboard Penggajian"
        actions={
          <>
            <Badge tone={statusMeta.tone} dot>
              {period.isLocked && <Lock size={11} />}
              {statusMeta.label}
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadDetail()}
              disabled={busy}
            >
              <RefreshCw size={14} />
              Muat Ulang
            </Button>
            {!period.isLocked && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleCalculate()}
                disabled={busy}
              >
                <Calculator size={14} />
                {period.lastCalculatedAt ? "Hitung Ulang" : "Hitung Gaji"}
              </Button>
            )}
            {(period.status === "calculated" ||
              period.status === "revision_requested") && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleTransitionStatus("reviewed")}
                disabled={busy}
              >
                <ClipboardCheck size={14} />
                Ajukan Diperiksa HRD
              </Button>
            )}
            {canApprove && period.status === "reviewed" && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleTransitionStatus("revision_requested")}
                  disabled={busy}
                >
                  <RotateCcw size={14} />
                  Kembalikan Revisi
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => void handleTransitionStatus("approved")}
                  disabled={busy}
                >
                  <CheckCircle2 size={14} />
                  Setujui & Kunci
                </Button>
              </>
            )}
            {period.status === "approved" && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleTransitionStatus("paid")}
                disabled={busy}
              >
                <CreditCard size={14} />
                Tandai Dibayarkan
              </Button>
            )}
          </>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      {warnings.length > 0 && (
        <Alert tone="warning" title={`Perhatian Validasi (${warnings.length})`}>
          <ul className="list-disc space-y-1 pl-4 text-xs">
            {warnings.map((w, idx) => (
              <li key={`${w.code}-${idx}`}>{w.message}</li>
            ))}
          </ul>
        </Alert>
      )}

      {/* Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Gaji Karyawan (Harian + Borongan)"
          value={formatRupiah(period.totalConfirmedPay ?? 0)}
          note={`Harian ${formatRupiah(period.totalDailyAmount ?? 0)} · Borongan ${formatRupiah(period.totalPieceworkAllocatedAmount ?? 0)}`}
          icon={<Wallet size={18} />}
          tone="brand"
        />
        <StatCard
          label="Total Nilai Produksi Borongan Bruto"
          value={formatRupiah(period.totalPieceworkGrossValue ?? 0)}
          note={`${pieceworkBatches.length} batch · Bagi rata tanpa pembulatan harian`}
          icon={<Package size={18} />}
          tone="warning"
        />
        <StatCard
          label="Karyawan Beraktivitas"
          value={period.activeEmployeeCount ?? 0}
          unit="orang"
          note={`${detail.dailyEntries.length} aktivitas harian tercatat`}
          icon={<Users size={18} />}
          tone="info"
        />
        <StatCard
          label="Item Menunggu Validasi"
          value={period.pendingValidationCount ?? 0}
          unit="item"
          note="Absensi belum pulang, tarif kosong, pindah lintas skema, atau alokasi borongan"
          icon={<AlertTriangle size={18} />}
          tone={(period.pendingValidationCount ?? 0) > 0 ? "warning" : "success"}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "employees" as const, label: `Rekap Karyawan (${detail.summaries.length})` },
            { id: "divisions" as const, label: `Rekap Divisi (${divisionRecap.length})` },
            { id: "daily" as const, label: `Transaksi Harian (${detail.dailyEntries.length})` },
            { id: "piecework" as const, label: `Borongan Kanji & Kayu Manis (${pieceworkBatches.length})` },
            { id: "adjustments" as const, label: `Koreksi (${adjustments.length})` },
          ].map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors ${
                  active
                    ? "border-brand-600 bg-brand-600 text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {!period.isLocked && (
            <Button variant="secondary" size="sm" onClick={() => setPwOpen(true)}>
              <Plus size={14} />
              Input Batch Borongan (Kayu Manis / Kanji)
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setAdjOpen(true)}>
            <Plus size={14} />
            Tambah Koreksi
          </Button>
        </div>
      </div>

      {/* Tab 1: Rekap Karyawan */}
      {activeTab === "employees" && (
        <Card>
          <CardHeader
            title="Rekap Penggajian per Karyawan"
            description="Menampilkan rincian terpisah antara Harian Biasa, Harian Mesin, keterlibatan Borongan, dan Koreksi. Klik 'Rincian' untuk melihat log aktivitas lengkap per karyawan."
          />
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari ID atau nama karyawan..."
              />
              <select
                aria-label="Filter status validasi"
                value={validationFilter}
                onChange={(e) => setValidationFilter(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="all">Semua Status Validasi</option>
                <option value="pending">Perlu Validasi</option>
                <option value="ready">Siap (Tanpa Peringatan)</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[960px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3">Pekerjaan &amp; Alur Pindah</th>
                    <th className="px-4 py-3 text-right">Harian Biasa</th>
                    <th className="px-4 py-3 text-right">Harian Mesin</th>
                    <th className="px-4 py-3 text-center">Upah Borongan</th>
                    <th className="px-4 py-3 text-right">Koreksi</th>
                    <th className="px-4 py-3 text-right">Total Gaji Karyawan</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3 text-right">Rincian</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSummaries.length === 0 ? (
                    <TableEmptyRow
                      colSpan={9}
                      title="Belum ada data rekap. Klik 'Hitung Gaji' di atas untuk membaca data dari Absensi Produksi & Laporan Produksi."
                    />
                  ) : (
                    filteredSummaries.map((item) => {
                      const work = detail.attendanceRoutesByEmployee?.[item.employeeId];
                      return (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <Link
                            href={`/payroll/periods/${period.id}/employees/${encodeURIComponent(item.employeeId)}`}
                            className="font-semibold text-brand-700 hover:underline"
                          >
                            {item.employeeName ?? item.employeeId}
                          </Link>
                          <p className="text-xs text-slate-500">
                            {item.employeeId}
                            {item.employeeRole ? ` · ${item.employeeRole}` : ""}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          {work && (work.actualJobs.length > 0 || work.dailyRoutes.length > 0) ? (
                            <div className="space-y-1">
                              {work.actualJobs.length > 0 && (
                                <p className="text-xs font-medium text-slate-900">
                                  {work.actualJobs.join(", ")}
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-1">
                                {work.dailyRoutes.slice(0, 2).map((route) => (
                                  <span
                                    key={route.workDate}
                                    title={`${route.workDate}: ${route.routeDetailed}`}
                                    className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                                  >
                                    {work.dailyRoutes.length > 1
                                      ? `${route.workDate.slice(5)}: `
                                      : ""}
                                    {route.routeShort}
                                  </span>
                                ))}
                                {work.totalTransferCount > 0 && (
                                  <Badge tone="info">
                                    {work.totalTransferCount}× pindah
                                  </Badge>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right">
                          <p className="font-medium text-slate-900">
                            {formatRupiah(item.dailyStandardAmount)}
                          </p>
                          <p className="text-xs text-slate-500">
                            {item.dailyStandardDays} hari
                          </p>
                        </td>
                        <td className="tabular px-4 py-3 text-right">
                          <p className="font-medium text-slate-900">
                            {formatRupiah(item.dailyMachineAmount)}
                          </p>
                          <p className="text-xs text-slate-500">
                            {item.dailyMachineDays} hari
                          </p>
                        </td>
                        <td className="px-4 py-3 text-center">
                          {item.pieceworkBatchCount > 0 ? (
                            <div className="space-y-0.5">
                              <p className="tabular font-medium text-amber-900">
                                {formatRupiahUnrounded(item.pieceworkAllocatedAmount)}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {item.pieceworkBatchCount} batch (tanpa bulat harian)
                              </p>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-slate-700">
                          {item.adjustmentAmount !== 0
                            ? formatRupiah(item.adjustmentAmount)
                            : "—"}
                        </td>
                        <td className="tabular px-4 py-3 text-right font-semibold text-slate-900">
                          {formatRupiah(item.totalConfirmedPay)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {item.pendingValidationCount > 0 ? (
                            <Badge tone="warning" dot>
                              {item.pendingValidationCount} perlu cek
                            </Badge>
                          ) : (
                            <Badge tone="success" dot>
                              Siap
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/payroll/periods/${period.id}/employees/${encodeURIComponent(item.employeeId)}`}
                          >
                            <Button variant="secondary" size="sm">
                              <Eye size={13} />
                              Rincian
                            </Button>
                          </Link>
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
      )}

      {/* Tab 2: Rekap Divisi */}
      {activeTab === "divisions" && (
        <Card>
          <CardHeader
            title="Rekap Penggajian Harian per Divisi"
            description="Ringkasan beban gaji Harian Biasa dan Harian Mesin berdasarkan divisi aktivitas aktual."
          />
          <CardContent>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[680px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Divisi</th>
                    <th className="px-4 py-3 text-right">Jumlah Pekerja</th>
                    <th className="px-4 py-3 text-right">Harian Biasa</th>
                    <th className="px-4 py-3 text-right">Harian Mesin</th>
                    <th className="px-4 py-3 text-right">Total Harian</th>
                    <th className="px-4 py-3 text-center">Menunggu Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {divisionRecap.length === 0 ? (
                    <TableEmptyRow colSpan={6} title="Belum ada rekap divisi." />
                  ) : (
                    divisionRecap.map((row) => (
                      <tr key={row.divisionId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-semibold text-slate-900">
                          <span className="inline-flex items-center gap-2">
                            <Building2 size={15} className="text-slate-400" />
                            {row.divisionLabel}
                          </span>
                        </td>
                        <td className="tabular px-4 py-3 text-right">
                          {row.employeeCount}
                        </td>
                        <td className="tabular px-4 py-3 text-right">
                          {formatRupiah(row.dailyStandardAmount)}
                        </td>
                        <td className="tabular px-4 py-3 text-right">
                          {formatRupiah(row.dailyMachineAmount)}
                        </td>
                        <td className="tabular px-4 py-3 text-right font-semibold text-slate-900">
                          {formatRupiah(row.totalDailyAmount)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {row.pendingValidationCount > 0 ? (
                            <Badge tone="warning">{row.pendingValidationCount} item</Badge>
                          ) : (
                            <Badge tone="success">0</Badge>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Tab 3: Transaksi Harian */}
      {activeTab === "daily" && (
        <Card>
          <CardHeader
            title="Rincian Transaksi Gaji Harian"
            description="Setiap baris berasal dari aktivitas Absensi Produksi aktual beserta snapshot tarif yang berlaku pada tanggal kerja."
          />
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-4">
              <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama, ID, aktivitas, tanggal..."
              />
              <select
                aria-label="Filter skema"
                value={schemeFilter}
                onChange={(e) => setSchemeFilter(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="all">Semua Skema Harian</option>
                <option value="daily_standard">Harian Biasa</option>
                <option value="daily_machine">Harian Mesin</option>
                <option value="unmapped">Belum Dipetakan</option>
              </select>
              <select
                aria-label="Filter divisi"
                value={divisionFilter}
                onChange={(e) => setDivisionFilter(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="all">Semua Divisi</option>
                <option value="production">Produksi</option>
                <option value="operations">Operasional</option>
                <option value="warehouse">Gudang</option>
                <option value="cleaning">Kebersihan</option>
              </select>
              <select
                aria-label="Filter validasi"
                value={validationFilter}
                onChange={(e) => setValidationFilter(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="all">Semua Status</option>
                <option value="pending">Perlu Validasi</option>
                <option value="ready">Valid</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[980px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3">Aktivitas & Jam Kerja</th>
                    <th className="px-4 py-3">Skema</th>
                    <th className="px-4 py-3 text-right">Snapshot Tarif</th>
                    <th className="px-4 py-3 text-right">Hari</th>
                    <th className="px-4 py-3 text-right">Nilai Gaji</th>
                    <th className="px-4 py-3">Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDailyEntries.length === 0 ? (
                    <TableEmptyRow colSpan={8} title="Tidak ada transaksi harian yang cocok." />
                  ) : (
                    filteredDailyEntries.map((entry) => {
                      const schMeta = payrollSchemeMeta[entry.payrollScheme];
                      const valMeta = payrollValidationStatusMeta[entry.validationStatus];
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/70">
                          <td className="tabular px-4 py-3 text-xs font-medium text-slate-700">
                            {entry.workDate}
                          </td>
                          <td className="px-4 py-3">
                            <Link
                              href={`/payroll/periods/${period.id}/employees/${encodeURIComponent(entry.employeeId)}`}
                              className="font-medium text-brand-700 hover:underline"
                            >
                              {entry.employeeName ?? entry.employeeId}
                            </Link>
                            <p className="text-xs text-slate-500">{entry.employeeId}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">
                              {entry.activityLabel}
                            </p>
                            <p className="tabular text-xs text-slate-500">
                              {entry.checkInAt ? formatWorkClock(entry.checkInAt) : "—"} –{" "}
                              {entry.checkOutAt ? formatWorkClock(entry.checkOutAt) : "Belum pulang"}
                              {entry.workDurationMinutes !== null
                                ? ` (${formatWorkDuration(entry.workDurationMinutes)})`
                                : ""}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={schMeta.tone}>{schMeta.label}</Badge>
                          </td>
                          <td className="tabular px-4 py-3 text-right text-slate-700">
                            {formatRupiah(entry.rateSnapshot)}
                          </td>
                          <td className="tabular px-4 py-3 text-right text-slate-700">
                            {entry.quantityDays}
                          </td>
                          <td className="tabular px-4 py-3 text-right font-semibold text-slate-900">
                            {formatRupiah(entry.grossAmount)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={valMeta.tone} dot>
                              {valMeta.label}
                            </Badge>
                            {entry.validationNote && (
                              <p className="mt-1 max-w-xs text-[11px] text-slate-500">
                                {entry.validationNote}
                              </p>
                            )}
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
      )}

      {/* Tab 4: Borongan Kanji & Kayu Manis */}
      {activeTab === "piecework" && (
        <div className="space-y-4">
          <Alert tone="info" title="Aturan Pembagian Borongan & Pembulatan Akhir Periode (Hari ke-6)">
            Nilai produksi borongan dihitung dari{" "}
            <strong>Hasil Produksi × Snapshot Tarif Master</strong> (Kanji per zak,
            Kayu Manis per dus), lalu dibagi rata ke pekerja bertugas{" "}
            <strong>tanpa pembulatan per hari</strong>. Pembulatan Rupiah hanya
            dilakukan pada <strong>total akumulasi akhir periode (hari ke-6)</strong>.
          </Alert>

          <Card>
            <CardHeader
              title="Daftar Batch Produksi Borongan"
              description="Menghubungkan hasil produksi aktual (Laporan Tapioka Approved atau input terverifikasi Kayu Manis) dengan pekerja bertugas."
            />
            <CardContent>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[960px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-3">Tanggal & Sumber</th>
                      <th className="px-4 py-3">Produk & Skema</th>
                      <th className="px-4 py-3 text-right">Hasil Produksi</th>
                      <th className="px-4 py-3 text-right">Snapshot Tarif</th>
                      <th className="px-4 py-3 text-right">Nilai Produksi Bruto</th>
                      <th className="px-4 py-3">Pekerja Bertugas</th>
                      <th className="px-4 py-3">Status Alokasi</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pieceworkBatches.length === 0 ? (
                      <TableEmptyRow
                        colSpan={8}
                        title="Belum ada batch borongan pada periode ini."
                      />
                    ) : (
                      pieceworkBatches.map((batch) => {
                        const allocMeta =
                          payrollAllocationStatusMeta[batch.allocationStatus];
                        const schMeta = payrollSchemeMeta[batch.payrollScheme];
                        return (
                          <tr key={batch.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3">
                              <p className="tabular font-medium text-slate-900">
                                {batch.workDate}
                              </p>
                              <p className="text-xs text-slate-500">
                                {batch.sourceType === "operations_report"
                                  ? `Laporan ${batch.sourceReportNumber ?? "Produksi"}`
                                  : "Input Terverifikasi HRD"}
                              </p>
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">
                                {batch.productLabel}
                              </p>
                              <Badge tone={schMeta.tone}>{schMeta.label}</Badge>
                            </td>
                            <td className="tabular px-4 py-3 text-right font-medium text-slate-900">
                              {batch.outputQuantity.toLocaleString("id-ID")}{" "}
                              {batch.outputUnit}
                            </td>
                            <td className="tabular px-4 py-3 text-right text-slate-700">
                              {formatRupiah(batch.rateSnapshot)}
                            </td>
                            <td className="tabular px-4 py-3 text-right font-semibold text-amber-900">
                              {formatRupiah(batch.totalProductionValue)}
                            </td>
                            <td className="px-4 py-3">
                              {batch.participants.length === 0 ? (
                                <span className="text-xs text-amber-700">
                                  Belum ada peserta tercatat
                                </span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {batch.participants.map((p) => (
                                    <Link
                                      key={p.id}
                                      href={`/payroll/periods/${period.id}/employees/${encodeURIComponent(p.employeeId)}`}
                                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 hover:border-brand-300 hover:text-brand-700"
                                    >
                                      {p.employeeName ?? p.employeeId}
                                    </Link>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <Badge tone={allocMeta.tone} dot>
                                {allocMeta.label}
                              </Badge>
                              {batch.validationNote && (
                                <p className="mt-1 max-w-xs text-[11px] text-slate-500">
                                  {batch.validationNote}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {batch.sourceType === "manual_verified" &&
                                !period.isLocked && (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={() => void handleDeletePiecework(batch.id)}
                                  >
                                    <Trash2 size={13} />
                                  </Button>
                                )}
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
        </div>
      )}

      {/* Tab 5: Koreksi (Adjustment) */}
      {activeTab === "adjustments" && (
        <Card>
          <CardHeader
            title="Riwayat Koreksi (Adjustment) Beraudit"
            description="Penyesuaian resmi untuk periode yang sudah disetujui atau dibayarkan tanpa mengubah atau menghapus transaksi asli."
          />
          <CardContent>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3">Jenis Koreksi</th>
                    <th className="px-4 py-3 text-right">Nominal</th>
                    <th className="px-4 py-3">Alasan</th>
                    <th className="px-4 py-3">Status & Pelaku</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adjustments.length === 0 ? (
                    <TableEmptyRow colSpan={6} title="Belum ada koreksi pada periode ini." />
                  ) : (
                    adjustments.map((adj) => (
                      <tr key={adj.id} className="hover:bg-slate-50/70">
                        <td className="tabular px-4 py-3 text-xs text-slate-600">
                          {new Intl.DateTimeFormat("id-ID", {
                            dateStyle: "short",
                            timeStyle: "short",
                          }).format(new Date(adj.createdAt))}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {adj.employeeName ?? adj.employeeId}
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            tone={
                              adj.adjustmentType === "deduction" ? "danger" : "success"
                            }
                          >
                            {adj.adjustmentType === "deduction"
                              ? "Potongan"
                              : adj.adjustmentType === "piecework_settlement"
                                ? "Penyelesaian Borongan"
                                : "Penambahan"}
                          </Badge>
                        </td>
                        <td className="tabular px-4 py-3 text-right font-semibold text-slate-900">
                          {adj.adjustmentType === "deduction" ? "-" : "+"}
                          {formatRupiah(adj.amount)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          {adj.reason}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <Badge
                            tone={
                              adj.status === "approved"
                                ? "success"
                                : adj.status === "rejected"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {adj.status}
                          </Badge>
                          <p className="mt-0.5 text-slate-500">
                            Oleh: {adj.createdByLabel}
                          </p>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Modal: Input Manual Verified Piecework Batch (e.g. Kayu Manis) */}
      <Modal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title="Input Batch Produksi Borongan Terverifikasi"
        subtitle="Gunakan form ini untuk mencatat hasil produksi Borongan Kayu Manis (dus) atau Kanji (zak) terverifikasi HRD beserta pekerja yang bertugas."
        size="lg"
      >
        <form onSubmit={handleCreatePiecework} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Tanggal Produksi" required>
              <input
                type="date"
                required
                min={period.startDate}
                max={period.endDate}
                value={pwDate}
                onChange={(e) => setPwDate(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              />
            </FieldLabel>
            <FieldLabel label="Kelompok Borongan" required>
              <select
                value={pwScheme}
                onChange={(e) => {
                  const next = e.target.value as PayrollPieceworkScheme;
                  setPwScheme(next);
                  const first = KNOWN_PIECEWORK_VARIANTS[next][0];
                  setPwVariant(first.variant);
                  setPwLabel(first.label);
                }}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="piecework_cinnamon">Borongan Kayu Manis (dus)</option>
                <option value="piecework_kanji">Borongan Kanji (zak)</option>
              </select>
            </FieldLabel>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Varian Produk" required>
              <select
                value={pwVariant}
                onChange={(e) => {
                  const v = e.target.value;
                  setPwVariant(v);
                  const found = KNOWN_PIECEWORK_VARIANTS[pwScheme].find(
                    (item) => item.variant === v,
                  );
                  if (found) setPwLabel(found.label);
                }}
                className={`${controlBaseClass} min-h-10`}
              >
                {KNOWN_PIECEWORK_VARIANTS[pwScheme].map((item) => (
                  <option key={item.variant} value={item.variant}>
                    {item.label} ({item.unit})
                  </option>
                ))}
              </select>
            </FieldLabel>

            <FieldLabel
              label={`Jumlah Hasil Produksi (${pwScheme === "piecework_cinnamon" ? "dus" : "zak"})`}
              required
            >
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={pwQty}
                onChange={(e) => setPwQty(e.target.value)}
                className={`${controlBaseClass} tabular min-h-10`}
                placeholder="Contoh: 25"
              />
            </FieldLabel>
          </div>

          <FieldLabel label={`Pekerja yang Bertugas (${pwParticipants.length} dipilih)`}>
            <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 p-2">
              <div className="grid gap-1.5 sm:grid-cols-2">
                {employees.map((emp) => {
                  const checked = pwParticipants.includes(emp.id);
                  return (
                    <label
                      key={emp.id}
                      className={`flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs ${
                        checked
                          ? "border-brand-500 bg-brand-50 text-brand-900"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleParticipant(emp.id)}
                      />
                      <span className="truncate font-medium">
                        {emp.id} — {emp.name}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </FieldLabel>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setPwOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={busy}>
              {busy ? "Menyimpan..." : "Simpan Batch Borongan"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add Audited Adjustment */}
      <Modal
        open={adjOpen}
        onClose={() => setAdjOpen(false)}
        title="Tambah Koreksi Penggajian (Adjustment)"
        subtitle="Koreksi tercatat secara terpisah pada audit trail tanpa mengubah transaksi asli."
        size="md"
      >
        <form onSubmit={handleCreateAdjustment} className="space-y-4">
          <FieldLabel label="Karyawan" required>
            <select
              required
              value={adjEmployeeId}
              onChange={(e) => setAdjEmployeeId(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="">-- Pilih Karyawan --</option>
              {employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.id} — {emp.name}
                </option>
              ))}
            </select>
          </FieldLabel>

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Jenis Koreksi" required>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as PayrollAdjustmentType)}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="addition">Penambahan (+)</option>
                <option value="deduction">Potongan (-)</option>
                <option value="piecework_settlement">Penyelesaian Borongan (+)</option>
              </select>
            </FieldLabel>
            <FieldLabel label="Nominal (Rp)" required>
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={adjAmount}
                onChange={(e) => setAdjAmount(e.target.value)}
                className={`${controlBaseClass} tabular min-h-10`}
              />
            </FieldLabel>
          </div>

          <FieldLabel label="Alasan Koreksi (Wajib untuk Audit)" required>
            <textarea
              required
              rows={2}
              value={adjReason}
              onChange={(e) => setAdjReason(e.target.value)}
              className={`${controlBaseClass} py-2`}
              placeholder="Jelaskan dasar koreksi..."
            />
          </FieldLabel>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setAdjOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={busy}>
              {busy ? "Menyimpan..." : "Simpan Koreksi"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
