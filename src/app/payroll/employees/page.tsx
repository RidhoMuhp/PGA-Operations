"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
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
  payrollPeriodStatusMeta,
  type PayrollEmployeeSummary,
  type PayrollPeriod,
} from "@/types/payroll";
import type { Employee } from "@/types/operations";

interface EmployeeSalaryRow {
  employeeId: string;
  employeeName: string;
  employeeBarcode: string;
  employeeRole: string;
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
  status: "ready" | "pending_validation" | "no_activity";
}

function pickDefaultPeriod(periods: PayrollPeriod[]): PayrollPeriod | null {
  if (periods.length === 0) return null;
  return periods.find((p) => Boolean(p.lastCalculatedAt)) ?? periods[0];
}

export default function PayrollEmployeesPage() {
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>("");
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [summaries, setSummaries] = useState<PayrollEmployeeSummary[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingPeriod, setLoadingPeriod] = useState(false);
  const [error, setError] = useState("");
  const [migrationRequired, setMigrationRequired] = useState(false);

  const fetchPeriodSummaries = useCallback(async (periodId: string) => {
    if (!periodId) {
      setSummaries([]);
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
        setError(data?.error ?? "Gagal memuat data gaji karyawan untuk periode ini.");
        setSummaries([]);
        return;
      }
      setSummaries(data.summaries ?? []);
    } catch {
      setError("Tidak dapat terhubung ke server penggajian.");
      setSummaries([]);
    } finally {
      setLoadingPeriod(false);
    }
  }, []);

  const reloadAll = useCallback(async () => {
    setLoading(true);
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
      if (activePeriodId) {
        await fetchPeriodSummaries(activePeriodId);
      } else {
        setSummaries([]);
      }
    } catch {
      setError("Tidak dapat terhubung ke server penggajian.");
    } finally {
      setLoading(false);
    }
  }, [fetchPeriodSummaries, selectedPeriodId]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/payroll/periods", { cache: "no-store" }).then((res) =>
        res.json().then((data) => ({ ok: res.ok, data })),
      ),
      fetch("/api/payroll/rates", { cache: "no-store" })
        .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
        .catch(() => ({ ok: false, data: null })),
    ])
      .then(async ([periodsResult, ratesResult]) => {
        if (cancelled) return;
        if (!periodsResult.ok) {
          if (periodsResult.data?.code === "PAYROLL_MIGRATION_REQUIRED") {
            setMigrationRequired(true);
          }
          setError(
            periodsResult.data?.error ?? "Gagal memuat data gaji karyawan.",
          );
          return;
        }
        setMigrationRequired(false);
        setError("");
        const nextPeriods: PayrollPeriod[] = periodsResult.data.periods ?? [];
        setPeriods(nextPeriods);

        if (ratesResult.ok && ratesResult.data) {
          setEmployees(ratesResult.data.employees ?? []);
        }

        const defaultPeriod = pickDefaultPeriod(nextPeriods);
        if (!defaultPeriod) {
          setSelectedPeriodId("");
          setSummaries([]);
          return;
        }
        setSelectedPeriodId(defaultPeriod.id);

        const detailRes = await fetch(
          `/api/payroll/periods/${defaultPeriod.id}`,
          { cache: "no-store" },
        );
        const detailData = await detailRes.json();
        if (cancelled) return;
        if (!detailRes.ok) {
          setError(detailData?.error ?? "Gagal memuat data gaji karyawan.");
          setSummaries([]);
        } else {
          setSummaries(detailData.summaries ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Tidak dapat terhubung ke server penggajian.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function handlePeriodChange(nextPeriodId: string) {
    setSelectedPeriodId(nextPeriodId);
    void fetchPeriodSummaries(nextPeriodId);
  }

  const selectedPeriod = useMemo(
    () => periods.find((p) => p.id === selectedPeriodId) ?? null,
    [periods, selectedPeriodId],
  );

  const rows = useMemo<EmployeeSalaryRow[]>(() => {
    const summaryByEmployee = new Map<string, PayrollEmployeeSummary>();
    for (const summary of summaries) {
      summaryByEmployee.set(summary.employeeId, summary);
    }

    const merged: EmployeeSalaryRow[] = [];
    const seen = new Set<string>();

    for (const emp of employees) {
      seen.add(emp.id);
      const summary = summaryByEmployee.get(emp.id);
      if (summary) {
        merged.push({
          employeeId: emp.id,
          employeeName: summary.employeeName || emp.name,
          employeeBarcode: summary.employeeBarcode || emp.barcode,
          employeeRole: summary.employeeRole || emp.role,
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
          dailyStandardDays: 0,
          dailyStandardAmount: 0,
          dailyMachineDays: 0,
          dailyMachineAmount: 0,
          pieceworkBatchCount: 0,
          pieceworkAllocatedAmount: 0,
          adjustmentAmount: 0,
          totalConfirmedPay: 0,
          pendingValidationCount: 0,
          hasActivity: false,
          status: "no_activity",
        });
      }
    }

    // Include any summarized employee not in the active master list
    for (const summary of summaries) {
      if (seen.has(summary.employeeId)) continue;
      merged.push({
        employeeId: summary.employeeId,
        employeeName: summary.employeeName ?? summary.employeeId,
        employeeBarcode: summary.employeeBarcode ?? "",
        employeeRole: summary.employeeRole ?? "—",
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

    // Sort: employees with total pay / activity first, then by name
    merged.sort((a, b) => {
      if (a.hasActivity !== b.hasActivity) return a.hasActivity ? -1 : 1;
      if (b.totalConfirmedPay !== a.totalConfirmedPay) {
        return b.totalConfirmedPay - a.totalConfirmedPay;
      }
      return a.employeeName.localeCompare(b.employeeName, "id-ID");
    });

    return merged;
  }, [employees, summaries]);

  const filteredRows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return rows;
    return rows.filter(
      (row) =>
        row.employeeId.toLowerCase().includes(keyword) ||
        row.employeeName.toLowerCase().includes(keyword) ||
        row.employeeBarcode.toLowerCase().includes(keyword) ||
        row.employeeRole.toLowerCase().includes(keyword),
    );
  }, [rows, search]);

  const totals = useMemo(() => {
    return filteredRows.reduce(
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
  }, [filteredRows]);

  const isTableLoading = loading || loadingPeriod;

  return (
    <div className="space-y-4">
      {migrationRequired && (
        <Alert tone="warning" title="Migrasi Database Penggajian Diperlukan">
          <p className="text-sm">
            Tabel modul Penggajian belum terpasang di PostgreSQL. Jalankan migrasi
            aman melalui PowerShell sebagai admin database (<code>postgres</code>):
          </p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
            psql -U postgres -d pga_development -v ON_ERROR_STOP=1 -f .\supabase\migrations\20261214_payroll_module.sql
          </pre>
        </Alert>
      )}

      {error && !migrationRequired && <Alert tone="danger">{error}</Alert>}

      <Card>
        <CardContent className="space-y-4 pt-5">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
              <div className="w-full sm:max-w-xs">
                <SearchInput
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari ID, nama, atau posisi karyawan..."
                />
              </div>
              <select
                aria-label="Pilih periode penggajian"
                value={selectedPeriodId}
                onChange={(e) => handlePeriodChange(e.target.value)}
                disabled={loading || periods.length === 0}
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

            <div className="flex items-center gap-2">
              {selectedPeriod && (
                <Badge
                  tone={payrollPeriodStatusMeta[selectedPeriod.status].tone}
                  dot
                >
                  {payrollPeriodStatusMeta[selectedPeriod.status].label}
                </Badge>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void reloadAll()}
                disabled={isTableLoading}
              >
                <RefreshCw
                  size={14}
                  className={isTableLoading ? "animate-spin" : ""}
                />
                Muat Ulang
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[920px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-3">Karyawan</th>
                  <th className="px-4 py-3">Posisi</th>
                  <th className="px-4 py-3 text-right">Harian Biasa</th>
                  <th className="px-4 py-3 text-right">Harian Mesin</th>
                  <th className="px-4 py-3 text-right">Borongan</th>
                  <th className="px-4 py-3 text-right">Koreksi</th>
                  <th className="px-4 py-3 text-right">Total Gaji</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isTableLoading ? (
                  <TableLoadingRow colSpan={8} />
                ) : filteredRows.length === 0 ? (
                  <TableEmptyRow
                    colSpan={8}
                    title="Belum ada data karyawan yang sesuai filter."
                  />
                ) : (
                  filteredRows.map((row) => (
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
                      <td className="px-4 py-3 text-slate-700">
                        {row.employeeRole}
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
                              {formatRupiahUnrounded(row.pieceworkAllocatedAmount)}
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
                        ) : (
                          <Badge tone="neutral">Belum Ada Aktivitas</Badge>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {!isTableLoading && filteredRows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                    <td className="px-4 py-3" colSpan={2}>
                      Total ({filteredRows.length} karyawan)
                    </td>
                    <td className="tabular px-4 py-3 text-right">
                      {formatRupiah(totals.dailyStandardAmount)}
                    </td>
                    <td className="tabular px-4 py-3 text-right">
                      {formatRupiah(totals.dailyMachineAmount)}
                    </td>
                    <td className="tabular px-4 py-3 text-right text-amber-800">
                      {formatRupiahUnrounded(totals.pieceworkAllocatedAmount)}
                    </td>
                    <td className="tabular px-4 py-3 text-right">
                      {formatRupiah(totals.adjustmentAmount)}
                    </td>
                    <td className="tabular px-4 py-3 text-right font-bold">
                      {formatRupiah(totals.totalConfirmedPay)}
                    </td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
