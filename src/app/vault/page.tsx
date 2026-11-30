"use client";

import { useEffect, useMemo, useState } from "react";
import { ArchiveRestore, RotateCcw } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import ReportStatusBadge from "@/components/reports/ReportStatusBadge";
import {
  Alert,
  Button,
  Card,
  CardHeader,
  EmptyState,
  PageHeader,
  StatCard,
} from "@/components/ui";
import type { DeletedReportVaultEntry } from "@/types/operations";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVaultEntry(value: unknown): value is DeletedReportVaultEntry {
  if (!isRecord(value)) return false;
  const validStatuses = [
    "draft",
    "submitted",
    "under_review",
    "revision_requested",
    "approved",
    "collected",
  ];
  return (
    typeof value.id === "string" &&
    (value.source === "operations" || value.source === "legacy_waste") &&
    typeof value.reportType === "string" &&
    typeof value.reportName === "string" &&
    typeof value.reportNumber === "string" &&
    typeof value.reportDate === "string" &&
    typeof value.submittedBy === "string" &&
    typeof value.status === "string" &&
    validStatuses.includes(value.status) &&
    typeof value.deletedAt === "string" &&
    typeof value.expiresAt === "string"
  );
}

function reportTypeName(reportType: string) {
  return reportType
    .replaceAll("-", " ")
    .replace(/\b\w/g, (letter) => letter.toLocaleUpperCase());
}

function formatDate(value: string) {
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    ...(!isDateOnly ? { timeStyle: "short" as const } : {}),
  }).format(new Date(isDateOnly ? `${value}T00:00:00` : value));
}

export default function ReportVaultPage() {
  const { restoreDeletedReport } = useOperations();
  const [entries, setEntries] = useState<DeletedReportVaultEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const loadVault = async () => {
      try {
        const response = await fetch("/api/operations/vault", {
          cache: "no-store",
        });
        const payload: unknown = await response.json();
        if (!response.ok) {
          throw new Error(
            isRecord(payload) && typeof payload.error === "string"
              ? payload.error
              : `Vault gagal dimuat (HTTP ${response.status}).`,
          );
        }
        if (
          !isRecord(payload) ||
          !Array.isArray(payload.entries) ||
          !payload.entries.every(isVaultEntry)
        ) {
          throw new Error("Respons data Vault tidak valid.");
        }

        if (active) {
          setEntries(payload.entries);
          setError("");
        }
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Vault gagal dimuat.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadVault();
    return () => {
      active = false;
    };
  }, []);

  const groups = useMemo(() => {
    const grouped = new Map<string, DeletedReportVaultEntry[]>();
    for (const entry of entries) {
      const current = grouped.get(entry.reportType) ?? [];
      current.push(entry);
      grouped.set(entry.reportType, current);
    }
    return [...grouped.entries()];
  }, [entries]);

  const restore = async (entry: DeletedReportVaultEntry) => {
    setRestoringId(entry.id);
    setError("");
    setNotice("");
    try {
      await restoreDeletedReport(entry.id);
      setEntries((current) => current.filter((item) => item.id !== entry.id));
      setNotice(`${entry.reportName} berhasil dipulihkan ke daftar laporan.`);
    } catch (restoreError) {
      setError(
        restoreError instanceof Error
          ? restoreError.message
          : "Laporan gagal dipulihkan.",
      );
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Penyimpanan Sementara"
        title="Vault Laporan"
        description="Laporan yang dihapus disimpan sementara selama 30 hari sebelum dihapus permanen secara otomatis."
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <div className="max-w-sm">
        <StatCard
          label="Arsip yang dapat dipulihkan"
          value={loading ? "—" : entries.length}
          note="Retensi otomatis 30 hari"
          icon={<ArchiveRestore size={18} />}
          tone="brand"
        />
      </div>

      {loading ? (
        <Card className="p-10 text-center text-sm text-slate-500">
          Memuat Vault...
        </Card>
      ) : groups.length ? (
        <div className="space-y-5">
          {groups.map(([reportType, groupEntries]) => (
            <Card key={reportType}>
              <CardHeader
                title={reportTypeName(reportType)}
                description={`${groupEntries.length} arsip dari jenis form ini`}
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Laporan</th>
                      <th className="px-4 py-3">Nomor / tanggal</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Dihapus</th>
                      <th className="px-4 py-3">Kedaluwarsa</th>
                      <th className="px-5 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groupEntries.map((entry) => (
                      <tr
                        key={entry.id}
                        className="transition-colors hover:bg-slate-50/70"
                      >
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-slate-900">
                            {entry.reportName}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {entry.submittedBy}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-600">
                          <p className="font-mono text-xs">{entry.reportNumber}</p>
                          <p className="tabular mt-0.5 text-xs text-slate-500">
                            {formatDate(entry.reportDate)}
                          </p>
                        </td>
                        <td className="px-4 py-3.5">
                          <ReportStatusBadge status={entry.status} />
                        </td>
                        <td className="tabular px-4 py-3.5 text-slate-600">
                          {formatDate(entry.deletedAt)}
                        </td>
                        <td className="tabular px-4 py-3.5 text-slate-600">
                          {formatDate(entry.expiresAt)}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <Button
                            variant="primary"
                            size="xs"
                            disabled={restoringId !== null}
                            onClick={() => void restore(entry)}
                          >
                            <RotateCcw size={13} />
                            {restoringId === entry.id
                              ? "Memulihkan..."
                              : "Pulihkan"}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon={<ArchiveRestore size={22} />}
            title="Vault laporan kosong"
            description="Laporan yang dihapus akan disimpan sementara di sini selama 30 hari."
          />
        </Card>
      )}
    </div>
  );
}
