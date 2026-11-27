"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, FilePlus2, Search } from "lucide-react";
import ReportDetail from "@/components/reports/ReportDetail";
import ReportStatusBadge from "@/components/reports/ReportStatusBadge";
import ProductionReportForm from "@/components/operations/ProductionReportForm";
import { useOperations } from "@/components/operations/OperationsProvider";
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

export default function ProductionReportList({ type }: { type: ProductionType }) {
  const router = useRouter();
  const { data, ready, deleteReport } = useOperations();
  const [search, setSearch] = useState("");
  const [date, setDate] = useState("");
  const [status, setStatus] = useState("all");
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
    if (report) setEditing(report);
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-emerald-800">Riwayat Produksi</p>
          <h2 className="mt-1 text-2xl font-bold text-slate-950">
            {isTapiocaProductionTypeId(type.id)
              ? "Laporan Produksi Tepung Tapioka"
              : type.name}
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {isTapiocaProductionTypeId(type.id)
              ? "Riwayat gabungan seluruh varian Tapioka."
              : "Riwayat laporan terpisah untuk lini ini."}
          </p>
        </div>
        <Link
          href={`/divisions/production/${type.id}/reports/new`}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800"
        >
          <FilePlus2 size={17} /> Buat laporan harian
        </Link>
      </div>

      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-[minmax(220px,1fr)_180px_190px]">
        <div className="relative">
          <Search size={17} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari laporan, nomor, atau pegawai"
            className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-emerald-500"
          />
        </div>
        <input
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          aria-label="Filter tanggal laporan"
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        />
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          aria-label="Filter status laporan"
          className="rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
        >
          <option value="all">Semua status</option>
          <option value="draft">Draft</option>
          <option value="submitted">Submitted</option>
          <option value="under_review">Under Review</option>
          <option value="revision_requested">Perlu Revisi</option>
          <option value="approved">Approved</option>
          <option value="collected">Collected</option>
        </select>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="font-bold text-slate-900">Laporan {type.product}</h3>
          <p className="mt-1 text-xs text-slate-500">{ready ? `${reports.length} laporan sesuai filter` : "Memuat data..."}</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Nomor / laporan</th>
                <th className="px-5 py-3">Tanggal</th>
                <th className="px-5 py-3">Pelapor</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reports.map((report) => (
                <tr key={report.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-slate-800">{report.reportName}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{report.reportNumber}</p>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">{report.reportDate}</td>
                  <td className="px-5 py-3.5 text-slate-600">{report.submittedBy}</td>
                  <td className="px-5 py-3.5"><ReportStatusBadge status={report.status} /></td>
                  <td className="px-5 py-3.5">
                    <button
                      type="button"
                      onClick={() => setSelected(report)}
                      aria-label={`Lihat ${report.reportName}`}
                      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Eye size={17} />
                    </button>
                  </td>
                </tr>
              ))}
              {ready && !reports.length && (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-sm text-slate-500">
                    Tidak ada laporan untuk filter ini.
                  </td>
                </tr>
              )}
              {!ready && <tr><td colSpan={5} className="px-5 py-12 text-center text-sm text-slate-500">Memuat data...</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <ReportDetail
        report={selected}
        onClose={() => setSelected(null)}
        onEdit={
          selected?.productionTypeId === type.id &&
          ["draft", "revision_requested"].includes(selected.status)
            ? () => {
                setEditing(selected);
                setSelected(null);
              }
            : undefined
        }
        onDelete={
          selected?.productionTypeId === type.id &&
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
