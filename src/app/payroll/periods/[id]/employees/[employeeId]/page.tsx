"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarDays,
  Clock3,
  Package,
  RefreshCw,
  User,
  Wallet,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  PageHeader,
  StatCard,
  TableEmptyRow,
} from "@/components/ui";
import { formatWorkClock, formatWorkDuration } from "@/lib/attendance";
import { formatRupiah, formatRupiahUnrounded } from "@/lib/payroll/money";
import {
  payrollAllocationStatusMeta,
  payrollPeriodStatusMeta,
  payrollSchemeMeta,
  payrollValidationStatusMeta,
  type PayrollEmployeeDetailResponse,
} from "@/types/payroll";

export default function PayrollEmployeeDetailPage() {
  const params = useParams<{ id: string; employeeId: string }>();
  const periodId = params?.id ?? "";
  const employeeId = params?.employeeId ? decodeURIComponent(params.employeeId) : "";

  const [detail, setDetail] = useState<PayrollEmployeeDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDetail = useCallback(async () => {
    if (!periodId || !employeeId) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/payroll/periods/${periodId}/employees/${encodeURIComponent(employeeId)}`,
        { cache: "no-store" },
      );
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal memuat rincian penggajian karyawan.");
        return;
      }
      setDetail(data);
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, [periodId, employeeId]);

  useEffect(() => {
    if (!periodId || !employeeId) return;
    let cancelled = false;
    fetch(
      `/api/payroll/periods/${periodId}/employees/${encodeURIComponent(employeeId)}`,
      { cache: "no-store" },
    )
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok) {
          setError(data?.error ?? "Gagal memuat rincian penggajian karyawan.");
        } else {
          setError("");
          setDetail(data);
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
  }, [periodId, employeeId]);

  if (loading && !detail) {
    return (
      <Card>
        <CardContent className="py-12 text-center text-sm text-slate-500">
          Memuat rincian penggajian karyawan...
        </CardContent>
      </Card>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-4">
        <Alert tone="danger">{error || "Data karyawan tidak ditemukan."}</Alert>
        <Link href={`/payroll/periods/${periodId}`}>
          <Button variant="secondary" size="md">
            Kembali ke Detail Periode
          </Button>
        </Link>
      </div>
    );
  }

  const {
    period,
    employee,
    summary,
    dailyEntries,
    pieceworkBatches,
    adjustments,
    workSummary,
  } = detail;
  const periodStatus = payrollPeriodStatusMeta[period.status];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${period.periodCode} (${period.startDate} s/d ${period.endDate})`}
        title={`Rincian Gaji — ${employee.name}`}
        description={`ID: ${employee.id} · Barcode: ${employee.barcode} · Posisi Master: ${employee.role}. Seluruh riwayat aktivitas kerja harian dan keterlibatan borongan ditampilkan terpisah secara transparan.`}
        backHref={`/payroll/periods/${period.id}`}
        backLabel="Kembali ke Rekap Periode"
        actions={
          <>
            <Badge tone={periodStatus.tone} dot>
              {periodStatus.label}
            </Badge>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadDetail()}
              disabled={loading}
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              Muat Ulang
            </Button>
          </>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Gaji Harian Biasa"
          value={formatRupiah(summary?.dailyStandardAmount ?? 0)}
          note={`${summary?.dailyStandardDays ?? 0} hari kerja valid`}
          icon={<User size={18} />}
          tone="info"
        />
        <StatCard
          label="Total Gaji Harian Mesin"
          value={formatRupiah(summary?.dailyMachineAmount ?? 0)}
          note={`${summary?.dailyMachineDays ?? 0} hari kerja valid (tarif individual)`}
          icon={<Clock3 size={18} />}
          tone="brand"
        />
        <StatCard
          label="Akumulasi Borongan (Tanpa Bulat Harian)"
          value={formatRupiahUnrounded(summary?.pieceworkAllocatedAmount ?? 0)}
          note={
            (summary?.pieceworkBatchCount ?? 0) > 0
              ? `${summary?.pieceworkBatchCount} batch · Dibulatkan pada total akhir periode (hari ke-6)`
              : "Tidak ada aktivitas borongan pada periode ini"
          }
          icon={<Package size={18} />}
          tone="warning"
        />
        <StatCard
          label="Total Gaji Karyawan (Harian + Borongan)"
          value={formatRupiah(summary?.totalConfirmedPay ?? 0)}
          note={
            (summary?.pendingValidationCount ?? 0) > 0
              ? `${summary?.pendingValidationCount} item menunggu validasi · Harian + Borongan dibulatkan akhir periode`
              : "Gabungan Harian Biasa + Harian Mesin + Borongan (dibulatkan akhir periode)"
          }
          icon={
            (summary?.pendingValidationCount ?? 0) > 0 ? (
              <AlertTriangle size={18} />
            ) : (
              <Wallet size={18} />
            )
          }
          tone={(summary?.pendingValidationCount ?? 0) > 0 ? "warning" : "success"}
        />
      </div>

      {/* Alur Perpindahan & Pekerjaan Aktual dari Absensi Produksi */}
      {workSummary && workSummary.dailyRoutes.length > 0 && (
        <Card>
          <CardHeader
            title="Alur Perpindahan & Pekerjaan Aktual (Absensi Produksi)"
            description="Diambil langsung dari riwayat Absensi Produksi pada periode ini, termasuk perpindahan antar posisi dalam hari yang sama."
          />
          <CardContent className="space-y-3">
            {workSummary.actualJobs.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-600">
                  Pekerjaan yang dijalankan:
                </span>
                {workSummary.actualJobs.map((job) => (
                  <Badge key={job} tone="brand">
                    {job}
                  </Badge>
                ))}
                {workSummary.totalTransferCount > 0 && (
                  <Badge tone="info">
                    Total {workSummary.totalTransferCount}× perpindahan posisi
                  </Badge>
                )}
              </div>
            )}
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-2.5">Tanggal</th>
                    <th className="px-4 py-2.5">Pekerjaan</th>
                    <th className="px-4 py-2.5">Alur Pindah &amp; Jam</th>
                    <th className="px-4 py-2.5 text-center">Perpindahan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {workSummary.dailyRoutes.map((route) => (
                    <tr key={route.workDate}>
                      <td className="tabular px-4 py-2.5 font-medium text-slate-800">
                        {route.workDate}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700">
                        {route.jobs.length > 0 ? route.jobs.join(", ") : "Absensi Awal"}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-slate-800">
                        {route.routeDetailed}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        {route.transferCount > 0 ? (
                          <Badge tone="info">{route.transferCount}× pindah</Badge>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Section 1: Daily Work Activities */}
      <Card>
        <CardHeader
          title="1. Rincian Aktivitas & Gaji Harian"
          description="Menampilkan setiap catatan Absensi Produksi secara terpisah (termasuk perpindahan pekerjaan dalam hari yang sama), tarif snapshot yang dipakai, dan status validasinya."
        />
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[900px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Pekerjaan / Unit Kerja</th>
                  <th className="px-4 py-3">Kategori Gaji</th>
                  <th className="px-4 py-3">Jam & Durasi</th>
                  <th className="px-4 py-3 text-right">Tarif Digunakan</th>
                  <th className="px-4 py-3 text-right">Hari</th>
                  <th className="px-4 py-3 text-right">Nilai Gaji</th>
                  <th className="px-4 py-3">Status Validasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dailyEntries.length === 0 ? (
                  <TableEmptyRow
                    colSpan={8}
                    title="Tidak ada aktivitas gaji Harian pada periode ini."
                  />
                ) : (
                  dailyEntries.map((entry) => {
                    const schMeta = payrollSchemeMeta[entry.payrollScheme];
                    const valMeta = payrollValidationStatusMeta[entry.validationStatus];
                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/70">
                        <td className="tabular px-4 py-3 font-medium text-slate-800">
                          <span className="inline-flex items-center gap-1.5 text-xs">
                            <CalendarDays size={13} className="text-slate-400" />
                            {entry.workDate}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">
                            {entry.activityLabel}
                          </p>
                          <p className="text-xs text-slate-500">
                            Divisi: {entry.divisionId}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={schMeta.tone}>{schMeta.label}</Badge>
                        </td>
                        <td className="tabular px-4 py-3 text-xs text-slate-700">
                          <p>
                            {entry.checkInAt ? formatWorkClock(entry.checkInAt) : "—"} –{" "}
                            {entry.checkOutAt
                              ? formatWorkClock(entry.checkOutAt)
                              : "Belum pulang"}
                          </p>
                          {entry.workDurationMinutes !== null && (
                            <p className="text-slate-500">
                              Durasi: {formatWorkDuration(entry.workDurationMinutes)}
                            </p>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-slate-700">
                          {formatRupiah(entry.rateSnapshot)}
                        </td>
                        <td className="tabular px-4 py-3 text-right">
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

      {/* Section 2: Piecework Involvement */}
      <Card>
        <CardHeader
          title="2. Rincian Keterlibatan Produksi Borongan"
          description="Alokasi harian per pekerja (Nilai Batch ÷ Jumlah Tim) disimpan tanpa pembulatan per hari; pembulatan dilakukan pada total akhir periode (hari ke-6)."
        />
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[840px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Produk & Skema</th>
                  <th className="px-4 py-3 text-right">Hasil Produksi</th>
                  <th className="px-4 py-3 text-right">Tarif Produk</th>
                  <th className="px-4 py-3 text-right">Nilai Produksi Batch</th>
                  <th className="px-4 py-3 text-center">Tim Bertugas</th>
                  <th className="px-4 py-3 text-right">Alokasi Individu</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pieceworkBatches.length === 0 ? (
                  <TableEmptyRow
                    colSpan={8}
                    title="Karyawan tidak memiliki keterlibatan Borongan pada periode ini."
                  />
                ) : (
                  pieceworkBatches.map((batch) => {
                    const me = batch.participants.find(
                      (p) => p.employeeId === employee.id,
                    );
                    const allocMeta =
                      payrollAllocationStatusMeta[batch.allocationStatus];
                    const schMeta = payrollSchemeMeta[batch.payrollScheme];
                    return (
                      <tr key={batch.id} className="hover:bg-slate-50/70">
                        <td className="tabular px-4 py-3 text-xs font-medium text-slate-700">
                          {batch.workDate}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {batch.productLabel}
                          </p>
                          <Badge tone={schMeta.tone}>{schMeta.label}</Badge>
                        </td>
                        <td className="tabular px-4 py-3 text-right">
                          {batch.outputQuantity.toLocaleString("id-ID")}{" "}
                          {batch.outputUnit}
                        </td>
                        <td className="tabular px-4 py-3 text-right">
                          {formatRupiah(batch.rateSnapshot)}
                        </td>
                        <td className="tabular px-4 py-3 text-right font-semibold text-amber-900">
                          {formatRupiah(batch.totalProductionValue)}
                        </td>
                        <td className="tabular px-4 py-3 text-center text-xs text-slate-600">
                          {batch.participants.length} orang
                        </td>
                        <td className="tabular px-4 py-3 text-right font-semibold text-emerald-800">
                          {me?.allocatedAmount !== null &&
                          me?.allocatedAmount !== undefined
                            ? formatRupiahUnrounded(me.allocatedAmount)
                            : "Belum dialokasi"}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={allocMeta.tone} dot>
                            {allocMeta.label}
                          </Badge>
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

      {/* Section 3: Adjustments */}
      {adjustments.length > 0 && (
        <Card>
          <CardHeader
            title="3. Koreksi (Adjustment) Karyawan"
            description="Penyesuaian beraudit untuk karyawan pada periode ini."
          />
          <CardContent>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                    <th className="px-4 py-3">Jenis</th>
                    <th className="px-4 py-3 text-right">Nominal</th>
                    <th className="px-4 py-3">Alasan</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adjustments.map((adj) => (
                    <tr key={adj.id}>
                      <td className="px-4 py-3">{adj.adjustmentType}</td>
                      <td className="tabular px-4 py-3 text-right font-semibold">
                        {adj.adjustmentType === "deduction" ? "-" : "+"}
                        {formatRupiah(adj.amount)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">{adj.reason}</td>
                      <td className="px-4 py-3">
                        <Badge
                          tone={adj.status === "approved" ? "success" : "warning"}
                        >
                          {adj.status}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
