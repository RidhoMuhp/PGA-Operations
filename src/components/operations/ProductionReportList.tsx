"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, FilePlus2, RotateCcw } from "lucide-react";
import ExportActionBar from "@/components/operations/ExportActionBar";
import ReportDetail from "@/components/reports/ReportDetail";
import ReportStatusBadge from "@/components/reports/ReportStatusBadge";
import ProductionReportForm from "@/components/operations/ProductionReportForm";
import { useOperations } from "@/components/operations/OperationsProvider";
import { resolveExportModuleFromProductionType } from "@/lib/export/export-config";
import {
  Button,
  buttonClasses,
  Card,
  CardHeader,
  controlBaseClass,
  PageHeader,
  Pagination,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import {
  isTapiocaProductionTypeId,
  productionTypes,
  ProductionType,
} from "@/data/mockOperations";
import { OperationsReport } from "@/types/operations";

function belongsToProductionLine(
  report: OperationsReport,
  productionTypeId: string,
): boolean {
  return isTapiocaProductionTypeId(productionTypeId)
    ? isTapiocaProductionTypeId(report.productionTypeId)
    : report.productionTypeId === productionTypeId;
}

const PAGE_SIZE = 15;

export default function ProductionReportList({ type }: { type: ProductionType }) {
  const router = useRouter();
  const { data, ready, deleteReport } = useOperations();
  const [search, setSearch] = useState("");
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<OperationsReport | null>(null);
  const [editing, setEditing] = useState<OperationsReport | null>(null);
  const editQueryHandled = useRef(false);

  const reports = useMemo(
    () =>
      data.reports
        .filter((report) => belongsToProductionLine(report, type.id))
        .filter((report) => !date || report.reportDate === date)
        .filter((report) => status === "all" || report.status === status)
        .filter((report) => {
          const query = search.trim().toLocaleLowerCase();
          return (
            !query ||
            report.reportName.toLocaleLowerCase().includes(query) ||
            report.reportNumber.toLocaleLowerCase().includes(query) ||
            report.submittedBy.toLocaleLowerCase().includes(query)
          );
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.reports, date, search, status, type.id],
  );

  useEffect(() => {
    if (!ready || editQueryHandled.current) return;

    const reportId = new URLSearchParams(window.location.search).get("edit");
    if (!reportId) {
      editQueryHandled.current = true;
      return;
    }

    editQueryHandled.current = true;
    const report = data.reports.find(
      (item) =>
        item.id === reportId &&
        belongsToProductionLine(item, type.id) &&
        ["draft", "revision_requested"].includes(item.status),
    );
    if (report) {
      queueMicrotask(() => setEditing(report));
    }
    router.replace(window.location.pathname);
  }, [data.reports, ready, router, type.id]);

  if (editing) {
    const editingType =
      productionTypes.find((item) => item.id === editing.productionTypeId) ?? type;
    return (
      <ProductionReportForm
        type={editingType}
        initialReport={editing}
        onCancel={() => setEditing(null)}
        onSaved={() => setEditing(null)}
      />
    );
  }

  const totalPages = Math.max(1, Math.ceil(reports.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = reports.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const hasFilters = search.trim() !== "" || date !== "" || status !== "all";

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Riwayat Produksi"
        title={
          isTapiocaProductionTypeId(type.id)
            ? "Laporan Produksi Tepung Tapioka"
            : type.name
        }
        description={
          isTapiocaProductionTypeId(type.id)
            ? "Riwayat gabungan seluruh varian Tepung Tapioka."
            : "Riwayat laporan harian khusus untuk lini produksi ini."
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExportActionBar
              module={resolveExportModuleFromProductionType(type.id)}
              filters={{
                date,
                status,
                search,
                productionType: type.id,
              }}
            />
            <Link
              href={`/divisions/production/${type.id}/reports/new?from=history`}
              className={buttonClasses({ variant: "primary", size: "md" })}
            >
              <FilePlus2 size={16} /> Buat Laporan Harian
            </Link>
          </div>
        }
      />

      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="grid gap-3 md:grid-cols-[minmax(220px,1fr)_180px_190px_auto]">
            <SearchInput
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Cari laporan, nomor, atau pelapor..."
              aria-label="Cari laporan produksi"
            />
            <input
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setPage(1);
              }}
              aria-label="Filter tanggal laporan"
              className={`${controlBaseClass} min-h-10`}
            />
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              aria-label="Filter status laporan"
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="all">Semua status</option>
              <option value="draft">Draft</option>
              <option value="submitted">Disubmit</option>
              <option value="under_review">Dalam Tinjauan</option>
              <option value="revision_requested">Perlu Revisi</option>
              <option value="approved">Disetujui</option>
              <option value="collected">Diterima</option>
            </select>
            {hasFilters && (
              <Button
                variant="ghost"
                size="md"
                onClick={() => {
                  setSearch("");
                  setDate("");
                  setStatus("all");
                  setPage(1);
                }}
              >
                <RotateCcw size={14} /> Reset
              </Button>
            )}
          </div>
        </div>

        <CardHeader
          title={`Laporan ${type.product}`}
          description={
            ready ? `${reports.length} laporan sesuai filter` : "Memuat data..."
          }
          className="py-3.5"
        />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Nomor / laporan</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Pelapor</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow colSpan={5} />
              ) : paginatedRows.length ? (
                paginatedRows.map((report) => (
                  <tr
                    key={report.id}
                    className="transition-colors hover:bg-slate-50/80"
                  >
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => setSelected(report)}
                        className="text-left font-medium text-slate-900 transition-colors hover:text-brand-700"
                      >
                        {report.reportName}
                      </button>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {report.reportNumber}
                      </p>
                    </td>
                    <td className="tabular px-4 py-3.5 text-slate-600">
                      {report.reportDate}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600">
                      {report.submittedBy}
                    </td>
                    <td className="px-4 py-3.5">
                      <ReportStatusBadge
                        status={report.status}
                        approvals={report.approvals}
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(report)}
                        aria-label={`Lihat ${report.reportName}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                      >
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <TableEmptyRow
                  colSpan={5}
                  title="Tidak ada laporan untuk filter ini"
                  description="Buat laporan harian baru atau reset filter untuk melihat data lain."
                />
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={safePage}
          pageSize={PAGE_SIZE}
          totalItems={reports.length}
          onPageChange={setPage}
        />
      </Card>

      <ReportDetail
        report={selected}
        onClose={() => setSelected(null)}
        onEdit={
          selected &&
          belongsToProductionLine(selected, type.id) &&
          ["draft", "revision_requested"].includes(selected.status)
            ? () => {
                setEditing(selected);
                setSelected(null);
              }
            : undefined
        }
        onDelete={
          selected &&
          belongsToProductionLine(selected, type.id) &&
          ["draft", "revision_requested"].includes(selected.status)
            ? async () => {
                await deleteReport(selected.id);
                setSelected(null);
              }
            : undefined
        }
      />
    </div>
  );
}
