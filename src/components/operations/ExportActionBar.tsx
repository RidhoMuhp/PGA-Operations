"use client";

import { useEffect, useRef, useState } from "react";
import {
  CalendarRange,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  X,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { Button, controlCompactClass } from "@/components/ui";
import {
  exportModuleRegistry,
  type ExportFormat,
  type ExportModuleId,
} from "@/lib/export/export-config";

export interface ExportFilterParams {
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  division?: string;
  productionType?: string;
  status?: string;
  approvalTab?: string;
  attendanceStatus?: string;
  search?: string;
  itemType?: string;
  slug?: string;
}

function extractFilename(
  contentDisposition: string | null,
  fallback: string,
): string {
  if (!contentDisposition) return fallback;
  const match = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return match?.[1] || fallback;
}

export default function ExportActionBar({
  module,
  filters = {},
  size = "sm",
  allowCustomRange = true,
  className = "",
}: {
  module: ExportModuleId;
  filters?: ExportFilterParams;
  size?: "xs" | "sm" | "md";
  allowCustomRange?: boolean;
  className?: string;
}) {
  const { authenticated, role } = useAuthSession();
  const moduleConfig = exportModuleRegistry[module];

  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(
    null,
  );
  const [rangeOpen, setRangeOpen] = useState(false);
  const [customDateFrom, setCustomDateFrom] = useState("");
  const [customDateTo, setCustomDateTo] = useState("");
  const [exportAllDates, setExportAllDates] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!rangeOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        popoverRef.current &&
        event.target instanceof Node &&
        !popoverRef.current.contains(event.target)
      ) {
        setRangeOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [rangeOpen]);

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  const canExport = Boolean(
    authenticated && role && moduleConfig.allowedRoles.includes(role),
  );
  if (!canExport) return null;

  async function triggerExport(format: ExportFormat) {
    if (exportingFormat) return;
    setFeedback(null);

    if (
      !exportAllDates &&
      customDateFrom &&
      customDateTo &&
      customDateFrom > customDateTo
    ) {
      setFeedback({
        tone: "error",
        message: "Tanggal awal tidak boleh lebih besar dari tanggal akhir.",
      });
      return;
    }

    const searchParams = new URLSearchParams();
    searchParams.set("module", module);
    searchParams.set("format", format);

    if (!exportAllDates) {
      if (customDateFrom || customDateTo) {
        if (customDateFrom) searchParams.set("dateFrom", customDateFrom);
        if (customDateTo) searchParams.set("dateTo", customDateTo);
      } else {
        if (filters.dateFrom) searchParams.set("dateFrom", filters.dateFrom);
        if (filters.dateTo) searchParams.set("dateTo", filters.dateTo);
        if (!filters.dateFrom && !filters.dateTo && filters.date) {
          searchParams.set("date", filters.date);
        }
      }
    }

    if (filters.division && filters.division !== "all") {
      searchParams.set("division", filters.division);
    }
    if (filters.productionType && filters.productionType !== "all") {
      searchParams.set("productionType", filters.productionType);
    }
    if (filters.status && filters.status !== "all") {
      searchParams.set("status", filters.status);
    }
    if (filters.approvalTab && filters.approvalTab !== "all") {
      searchParams.set("approvalTab", filters.approvalTab);
    }
    if (filters.attendanceStatus && filters.attendanceStatus !== "all") {
      searchParams.set("attendanceStatus", filters.attendanceStatus);
    }
    if (filters.search?.trim()) {
      searchParams.set("search", filters.search.trim());
    }
    if (filters.itemType && filters.itemType !== "all") {
      searchParams.set("itemType", filters.itemType);
    }
    if (filters.slug) {
      searchParams.set("slug", filters.slug);
    }

    setExportingFormat(format);
    try {
      const response = await fetch(
        `/api/operations/export?${searchParams.toString()}`,
        {
          method: "GET",
          cache: "no-store",
        },
      );

      if (!response.ok) {
        let errorMsg = "Gagal mengekspor data.";
        try {
          const body: unknown = await response.json();
          if (
            typeof body === "object" &&
            body !== null &&
            "error" in body &&
            typeof body.error === "string"
          ) {
            errorMsg = body.error;
          }
        } catch {
          // ignore non-JSON error body
        }
        setFeedback({ tone: "error", message: errorMsg });
        return;
      }

      const blob = await response.blob();
      const filename = extractFilename(
        response.headers.get("content-disposition"),
        `${moduleConfig.filePrefix}.${format}`,
      );
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);

      setRangeOpen(false);
      setFeedback({
        tone: "success",
        message: `${format === "xlsx" ? "Excel" : "CSV"} berhasil diunduh.`,
      });
    } catch {
      setFeedback({
        tone: "error",
        message: "Koneksi gagal saat mengekspor laporan.",
      });
    } finally {
      setExportingFormat(null);
    }
  }

  const hasCustomRange =
    exportAllDates || Boolean(customDateFrom || customDateTo);

  return (
    <div
      className={`relative inline-flex flex-wrap items-center gap-1.5 ${className}`}
      ref={popoverRef}
    >
      {allowCustomRange && (
        <Button
          variant="secondary"
          size={size}
          disabled={exportingFormat !== null}
          onClick={() => setRangeOpen((prev) => !prev)}
          title="Atur rentang tanggal khusus untuk export"
          className={
            hasCustomRange
              ? "border-brand-300 bg-brand-50 text-brand-700 hover:bg-brand-100/70"
              : ""
          }
        >
          <CalendarRange size={14} aria-hidden="true" />
          <span className="hidden sm:inline">
            {exportAllDates
              ? "Semua tgl"
              : customDateFrom || customDateTo
                ? "Rentang aktif"
                : "Rentang"}
          </span>
        </Button>
      )}

      <Button
        variant="secondary"
        size={size}
        disabled={exportingFormat !== null}
        onClick={() => void triggerExport("xlsx")}
        className="border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:border-emerald-300 hover:bg-emerald-50"
      >
        {exportingFormat === "xlsx" ? (
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        ) : (
          <FileSpreadsheet size={14} aria-hidden="true" />
        )}
        <span>{exportingFormat === "xlsx" ? "Menyiapkan..." : "Export Excel"}</span>
      </Button>

      <Button
        variant="secondary"
        size={size}
        disabled={exportingFormat !== null}
        onClick={() => void triggerExport("csv")}
      >
        {exportingFormat === "csv" ? (
          <Loader2 size={14} className="animate-spin" aria-hidden="true" />
        ) : (
          <Download size={14} aria-hidden="true" />
        )}
        <span>{exportingFormat === "csv" ? "Menyiapkan..." : "Export CSV"}</span>
      </Button>

      {rangeOpen && (
        <div className="absolute right-0 top-full z-30 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-slate-800">
              Rentang Tanggal Export
            </p>
            <button
              type="button"
              onClick={() => setRangeOpen(false)}
              aria-label="Tutup pengaturan rentang"
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X size={14} />
            </button>
          </div>
          <label className="mb-2.5 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={exportAllDates}
              onChange={(event) => {
                setExportAllDates(event.target.checked);
                if (event.target.checked) {
                  setCustomDateFrom("");
                  setCustomDateTo("");
                }
              }}
              className="h-3.5 w-3.5 accent-brand-600"
            />
            <span>Ekspor semua tanggal (abaikan filter tanggal)</span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                Dari tanggal
              </span>
              <input
                type="date"
                disabled={exportAllDates}
                value={customDateFrom}
                onChange={(event) => setCustomDateFrom(event.target.value)}
                className={`${controlCompactClass} mt-1 text-xs`}
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-medium text-slate-600">
                Sampai tanggal
              </span>
              <input
                type="date"
                disabled={exportAllDates}
                value={customDateTo}
                onChange={(event) => setCustomDateTo(event.target.value)}
                className={`${controlCompactClass} mt-1 text-xs`}
              />
            </label>
          </div>
          <p className="mt-2 text-[11px] text-slate-500">
            Kosongkan untuk mengikuti filter aktif pada halaman ini.
          </p>
          {hasCustomRange && (
            <button
              type="button"
              onClick={() => {
                setExportAllDates(false);
                setCustomDateFrom("");
                setCustomDateTo("");
              }}
              className="mt-2 text-[11px] font-medium text-brand-700 hover:underline"
            >
              Reset ke filter halaman
            </button>
          )}
        </div>
      )}

      {feedback && (
        <span
          role="status"
          aria-live="polite"
          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium ${
            feedback.tone === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.tone === "success" && (
            <CheckCircle2 size={13} aria-hidden="true" />
          )}
          <span>{feedback.message}</span>
        </span>
      )}
    </div>
  );
}
