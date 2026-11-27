"use client";

import { useEffect, useMemo, useState } from "react";
import { ArchiveRestore, RotateCcw } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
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
        const response = await fetch("/api/operations/vault", { cache: "no-store" });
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
      <header>
        <p className="text-sm font-semibold text-emerald-800">Penyimpanan sementara</p>
        <h2 className="mt-1 text-2xl font-bold text-slate-950">Vault Laporan</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Tempat laporan yang dihapus sementara, tersedia selama 30 hari, lalu dihapus permanen otomatis.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          {notice}
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-emerald-800">
            <ArchiveRestore size={20} />
          </span>
          <div>
            <p className="text-2xl font-bold text-slate-900">
              {loading ? "—" : entries.length}
            </p>
            <p className="text-xs text-slate-500">Arsip yang masih dapat dipulihkan</p>
          </div>
        </div>
      </section>

      {loading ? (
        <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Memuat Vault...
        </p>
      ) : groups.length ? (
        <div className="space-y-5">
          {groups.map(([reportType, groupEntries]) => (
            <section
              key={reportType}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              <div className="border-b border-slate-100 px-5 py-4">
                <h3 className="font-bold text-slate-900">{reportTypeName(reportType)}</h3>
                <p className="mt-1 text-xs text-slate-500">
                  {groupEntries.length} arsip dari jenis form ini
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">Laporan</th>
                      <th className="px-5 py-3">Nomor / tanggal laporan</th>
                      <th className="px-5 py-3">Dihapus</th>
                      <th className="px-5 py-3">Dihapus permanen</th>
                      <th className="px-5 py-3">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {groupEntries.map((entry) => (
                      <tr key={entry.id}>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-800">{entry.reportName}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {entry.submittedBy} · {entry.status.replaceAll("_", " ")}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          <p>{entry.reportNumber}</p>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {formatDate(entry.reportDate)}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {formatDate(entry.deletedAt)}
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">
                          {formatDate(entry.expiresAt)}
                        </td>
                        <td className="px-5 py-3.5">
                          <button
                            type="button"
                            disabled={restoringId !== null}
                            onClick={() => void restore(entry)}
                            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <RotateCcw size={14} />
                            {restoringId === entry.id ? "Memulihkan..." : "Pulihkan"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Vault kosong. Laporan yang dihapus akan muncul di sini.
        </p>
      )}
    </div>
  );
}
