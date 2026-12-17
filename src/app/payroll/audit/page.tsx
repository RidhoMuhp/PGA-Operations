"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  PageHeader,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import type { PayrollAuditLog } from "@/types/payroll";

export default function PayrollAuditLogPage() {
  const [logs, setLogs] = useState<PayrollAuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [entityFilter, setEntityFilter] = useState("all");
  const [search, setSearch] = useState("");

  const fetchLogs = useCallback(async () => {
    try {
      const response = await fetch("/api/payroll/audit-logs?limit=200", {
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal memuat audit log penggajian.");
        return;
      }
      setError("");
      setLogs(data.logs ?? []);
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    await fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/payroll/audit-logs?limit=200", { cache: "no-store" })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok) {
          setError(data?.error ?? "Gagal memuat audit log penggajian.");
        } else {
          setError("");
          setLogs(data.logs ?? []);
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
  }, []);

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (entityFilter !== "all" && log.entityType !== entityFilter) return false;
      if (!kw) return true;
      return (
        log.action.toLowerCase().includes(kw) ||
        log.actorLabel.toLowerCase().includes(kw) ||
        log.entityId.toLowerCase().includes(kw) ||
        (log.reason ?? "").toLowerCase().includes(kw)
      );
    });
  }, [logs, entityFilter, search]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Integritas & Audit"
        title="Audit Log Penggajian"
        description="Catatan permanen (append-only) seluruh perubahan tarif, aturan aktivitas, perhitungan periode, persetujuan Manajer, pembayaran, dan koreksi."
        backHref="/payroll"
        backLabel="Kembali ke Dashboard Penggajian"
        actions={
          <Button
            variant="secondary"
            size="md"
            onClick={() => void loadLogs()}
            disabled={loading}
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            Muat Ulang
          </Button>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}

      <Card>
        <CardHeader
          title="Riwayat Aktivitas Penggajian"
          description="Data audit tidak dapat diubah atau dihapus melalui aplikasi."
        />
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <SearchInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari aksi, pelaku, alasan..."
            />
            <select
              aria-label="Filter entitas audit"
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="all">Semua Entitas</option>
              <option value="payroll_rate_config">Master Tarif</option>
              <option value="payroll_activity_rule">Aturan Aktivitas</option>
              <option value="payroll_period">Periode Penggajian</option>
              <option value="payroll_piecework_batch">Batch Borongan</option>
              <option value="payroll_adjustment">Koreksi (Adjustment)</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[840px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pelaku</th>
                  <th className="px-4 py-3">Entitas</th>
                  <th className="px-4 py-3">Aksi</th>
                  <th className="px-4 py-3">Alasan & Ringkasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <TableLoadingRow colSpan={5} />
                ) : filtered.length === 0 ? (
                  <TableEmptyRow colSpan={5} title="Belum ada catatan audit." />
                ) : (
                  filtered.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="tabular px-4 py-3 text-xs text-slate-600">
                        {new Intl.DateTimeFormat("id-ID", {
                          dateStyle: "short",
                          timeStyle: "medium",
                        }).format(new Date(log.createdAt))}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{log.actorLabel}</p>
                        <p className="text-xs text-slate-500">{log.actorRole}</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="neutral">{log.entityType}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="brand">
                          <ShieldCheck size={12} />
                          {log.action}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {log.reason && <p className="font-medium">{log.reason}</p>}
                        {log.afterSnapshot && (
                          <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                            {JSON.stringify(log.afterSnapshot)}
                          </p>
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
    </div>
  );
}
