"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, RotateCcw } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import ExportActionBar from "@/components/operations/ExportActionBar";
import ReportDetail from "@/components/reports/ReportDetail";
import ReportStatusBadge from "@/components/reports/ReportStatusBadge";
import { useOperations } from "@/components/operations/OperationsProvider";
import { OPERATIONAL_ROLES } from "@/lib/authRoles";
import {
  Button,
  Card,
  CardHeader,
  controlBaseClass,
  PageHeader,
  Pagination,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { divisions } from "@/data/mockOperations";
import { OperationsReport } from "@/types/operations";

const formReportSlugs = [
  "pemakaian-benang",
  "pemakaian-karung",
  "pemakaian-bahan-baku-produksi",
  "timbangan-hasil-produksi",
  "laporan-ayakan",
  "serah-terima-hasil-produksi",
  "perbaikan-kanji",
  "laporan-plastik-kardus-bekas",
];

const PAGE_SIZE = 15;

export default function ReportsIndex({ history = false }: { history?: boolean }) {
  const router = useRouter();
  const { authenticated, role } = useAuthSession();
  const activeRole = authenticated ? role : null;
  const canEditReports = Boolean(
    activeRole && OPERATIONAL_ROLES.includes(activeRole),
  );
  const canDeleteReports = Boolean(activeRole);
  const { data, ready, deleteReport, deleteWasteReport } = useOperations();
  const [search, setSearch] = useState("");
  const [division, setDivision] = useState("all");
  const [status, setStatus] = useState("all");
  const [date, setDate] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<OperationsReport | null>(null);

  const selectedIsEditable =
    canEditReports &&
    !!selected &&
    ["draft", "revision_requested"].includes(selected.status) &&
    (selected.productionTypeId !== undefined ||
      formReportSlugs.includes(selected.reportTypeSlug ?? ""));

  const reports = useMemo(
    () =>
      data.reports
        .filter((report) => division === "all" || report.divisionId === division)
        .filter((report) => status === "all" || report.status === status)
        .filter((report) => !date || report.reportDate === date)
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
    [data.reports, date, division, search, status],
  );

  const totalPages = Math.max(1, Math.ceil(reports.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = reports.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const hasFilters =
    search.trim() !== "" || division !== "all" || status !== "all" || date !== "";

  const resetFilters = () => {
    setSearch("");
    setDivision("all");
    setStatus("all");
    setDate("");
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={history ? "Arsip Operasional" : "Semua Divisi"}
        title={history ? "Riwayat Laporan" : "Semua Laporan"}
        description={
          history
            ? "Telusuri dan tinjau arsip laporan operasional dari seluruh divisi."
            : "Daftar lengkap laporan lintas divisi termasuk draft, antrean tinjauan, dan laporan disetujui."
        }
        actions={
          <ExportActionBar
            module="all-reports"
            filters={{
              date,
              division,
              status,
              search,
            }}
          />
        }
      />

      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="grid gap-3 md:grid-cols-[minmax(220px,1fr)_170px_170px_175px_auto]">
            <SearchInput
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Cari laporan, nomor, atau pelapor..."
              aria-label="Cari laporan"
            />
            <select
              value={division}
              onChange={(event) => {
                setDivision(event.target.value);
                setPage(1);
              }}
              aria-label="Filter divisi"
              className={`${controlBaseClass} min-h-10`}
            >
              <option value="all">Semua divisi</option>
              {divisions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              aria-label="Filter status"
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
            <input
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setPage(1);
              }}
              aria-label="Filter tanggal"
              className={`${controlBaseClass} min-h-10`}
            />
            {hasFilters && (
              <Button variant="ghost" size="md" onClick={resetFilters}>
                <RotateCcw size={14} /> Reset
              </Button>
            )}
          </div>
        </div>

        <CardHeader
          title={history ? "Arsip Laporan" : "Daftar Laporan"}
          description={
            ready ? `${reports.length} laporan sesuai filter` : "Memuat data..."
          }
          className="py-3.5"
        />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Laporan</th>
                <th className="px-4 py-3">Divisi</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Pelapor</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow colSpan={6} />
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
                    <td className="px-4 py-3.5 text-slate-600">
                      <span>{report.department}</span>
                      {report.productionTypeId ? (
                        <span className="mt-0.5 block text-[11px] capitalize text-slate-400">
                          {report.productionTypeId.replaceAll("-", " ")}
                        </span>
                      ) : null}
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
                  colSpan={6}
                  title="Tidak ada laporan sesuai filter"
                  description={
                    hasFilters
                      ? "Coba ubah kata kunci atau reset filter pencarian."
                      : "Belum ada laporan yang tercatat."
                  }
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
          selectedIsEditable
            ? () => {
                if (!selected) return;
                const editQuery = `edit=${encodeURIComponent(selected.id)}`;
                const path = selected.productionTypeId
                  ? `/divisions/production/${encodeURIComponent(selected.productionTypeId)}/reports`
                  : `/reports/${encodeURIComponent(selected.reportTypeSlug ?? "")}`;
                router.push(`${path}?${editQuery}`);
              }
            : undefined
        }
        onDelete={
          canDeleteReports &&
          selected &&
          ["draft", "revision_requested"].includes(selected.status)
            ? async () => {
                if (selected.id.startsWith("legacy-waste-")) {
                  await deleteWasteReport(selected.id);
                } else {
                  await deleteReport(selected.id);
                }
                setSelected(null);
              }
            : undefined
        }
      />
    </div>
  );
}
