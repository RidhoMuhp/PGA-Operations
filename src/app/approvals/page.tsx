"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock3,
  Eye,
  Inbox,
  RotateCcw,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import ExportActionBar from "@/components/operations/ExportActionBar";
import ReportDetail from "@/components/reports/ReportDetail";
import ReportStatusBadge from "@/components/reports/ReportStatusBadge";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  controlBaseClass,
  FieldLabel,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  StatCard,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { divisions } from "@/data/mockOperations";
import {
  getApprovalSlotForRole,
  hasRoleApprovedReport,
} from "@/lib/reportApprovals";
import type { OperationsReport } from "@/types/operations";

type ApprovalFilter = "all" | "pending" | "approved" | "revision_requested";

const PAGE_SIZE = 12;

export default function ApprovalsPage() {
  const { role } = useAuthSession();
  const { data, ready, updateReportStatus } = useOperations();
  const currentApprovalSlot = getApprovalSlotForRole(role);
  const [selected, setSelected] = useState<OperationsReport | null>(null);
  const [revisionFor, setRevisionFor] = useState<OperationsReport | null>(null);
  const [revisionNotes, setRevisionNotes] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [savingReportId, setSavingReportId] = useState<string | null>(null);

  const [tab, setTab] = useState<ApprovalFilter>("all");
  const [search, setSearch] = useState("");
  const [division, setDivision] = useState("all");
  const [page, setPage] = useState(1);

  const eligible = useMemo(
    () =>
      data.reports
        .filter((report) =>
          ["submitted", "under_review", "approved", "revision_requested"].includes(
            report.status,
          ),
        )
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.reports],
  );

  const counts = useMemo(
    () => ({
      all: eligible.length,
      pending: eligible.filter(
        (r) => r.status === "submitted" || r.status === "under_review",
      ).length,
      pendingMyApproval: currentApprovalSlot
        ? eligible.filter(
            (r) =>
              (r.status === "submitted" || r.status === "under_review") &&
              !hasRoleApprovedReport(r.approvals, role),
          ).length
        : 0,
      approved: eligible.filter((r) => r.status === "approved").length,
      revision_requested: eligible.filter((r) => r.status === "revision_requested")
        .length,
    }),
    [currentApprovalSlot, eligible, role],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return eligible.filter((report) => {
      if (
        tab === "pending" &&
        report.status !== "submitted" &&
        report.status !== "under_review"
      ) {
        return false;
      }
      if (tab === "approved" && report.status !== "approved") return false;
      if (tab === "revision_requested" && report.status !== "revision_requested") {
        return false;
      }
      if (division !== "all" && report.divisionId !== division) return false;
      if (
        query &&
        !report.reportName.toLocaleLowerCase().includes(query) &&
        !report.reportNumber.toLocaleLowerCase().includes(query) &&
        !report.submittedBy.toLocaleLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [division, eligible, search, tab]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = filtered.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const hasActiveFilters = search.trim() !== "" || division !== "all" || tab !== "all";

  const resetFilters = () => {
    setSearch("");
    setDivision("all");
    setTab("all");
    setPage(1);
  };

  const handleAction = async (
    report: OperationsReport,
    action: "approve" | "request-revision" | "collect",
    notes?: string,
  ) => {
    if (savingReportId) return;
    setSavingReportId(report.id);
    setNotice("");
    try {
      const result = await updateReportStatus(report.id, action, notes);
      if (!result.success) {
        setError(result.message);
        return;
      }
      setError("");
      setNotice(
        result.message ||
          (action === "approve"
            ? `Laporan ${report.reportNumber} telah disetujui.`
            : action === "collect"
              ? `Laporan ${report.reportNumber} telah ditandai diterima.`
              : `Permintaan revisi untuk ${report.reportNumber} telah dikirim.`),
      );
      setRevisionFor(null);
      setRevisionNotes("");
      if (selected?.id === report.id) {
        setSelected(null);
      }
    } finally {
      setSavingReportId(null);
    }
  };

  const tabs: { id: ApprovalFilter; label: string; count: number }[] = [
    { id: "all", label: "Semua", count: counts.all },
    { id: "pending", label: "Menunggu Review", count: counts.pending },
    { id: "approved", label: "Disetujui", count: counts.approved },
    { id: "revision_requested", label: "Perlu Revisi", count: counts.revision_requested },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pemeriksaan Penanggung Jawab"
        title="Approval Laporan"
        description="Tinjau detail laporan yang masuk, berikan persetujuan, minta revisi dengan catatan, atau tandai laporan diterima."
        actions={
          <ExportActionBar
            module="approvals"
            filters={{
              division,
              approvalTab: tab,
              search,
            }}
          />
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-3">
        <StatCard
          label="Menunggu tinjauan"
          value={ready ? counts.pending : "—"}
          note={
            currentApprovalSlot
              ? `${ready ? counts.pendingMyApproval : "—"} menunggu persetujuan Anda`
              : "Status disubmit / menunggu persetujuan Admin & Manajer"
          }
          icon={<Clock3 size={18} />}
          tone="warning"
        />
        <StatCard
          label="Siap diterima"
          value={ready ? counts.approved : "—"}
          note="Sudah disetujui Staff Admin & Manajer"
          icon={<CheckCircle2 size={18} />}
          tone="success"
        />
        <StatCard
          label="Perlu revisi"
          value={ready ? counts.revision_requested : "—"}
          note="Dikembalikan ke pelapor"
          icon={<AlertCircle size={18} />}
          tone="brand"
        />
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {/* Filter & Status Tabs */}
      <Card>
        <div className="space-y-3 border-b border-slate-100 p-4">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter status approval">
            {tabs.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setTab(item.id);
                    setPage(1);
                  }}
                  className={`inline-flex min-h-9 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-navy-900 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200/80 hover:text-slate-900"
                  }`}
                >
                  <span>{item.label}</span>
                  <span
                    className={`tabular rounded-full px-1.5 py-0.5 text-[11px] leading-none ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-white text-slate-700"
                    }`}
                  >
                    {ready ? item.count : "—"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid gap-3 md:grid-cols-[minmax(220px,1fr)_200px_auto]">
            <SearchInput
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Cari nama laporan, nomor, atau pelapor..."
              aria-label="Cari laporan approval"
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
            {hasActiveFilters && (
              <Button variant="ghost" size="md" onClick={resetFilters}>
                <RotateCcw size={14} /> Reset
              </Button>
            )}
          </div>
        </div>

        <CardHeader
          title="Antrean Review Laporan"
          description={
            ready
              ? `${filtered.length} laporan ditampilkan · Klik judul atau ikon detail untuk memeriksa isi sebelum menyetujui`
              : "Memuat data..."
          }
          className="border-b border-slate-100 py-3.5"
        />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[840px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Laporan</th>
                <th className="px-4 py-3">Divisi</th>
                <th className="px-4 py-3">Pelapor</th>
                <th className="px-4 py-3">Tanggal</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow colSpan={6} />
              ) : paginatedRows.length ? (
                paginatedRows.map((report) => {
                  const isSaving = savingReportId === report.id;
                  return (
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
                      <td className="px-4 py-3.5 text-slate-600">{report.department}</td>
                      <td className="px-4 py-3.5 text-slate-600">{report.submittedBy}</td>
                      <td className="tabular px-4 py-3.5 text-slate-600">
                        {report.reportDate}
                      </td>
                      <td className="px-4 py-3.5">
                        <ReportStatusBadge
                          status={report.status}
                          approvals={report.approvals}
                        />
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => setSelected(report)}
                            aria-label={`Lihat detail ${report.reportName}`}
                          >
                            <Eye size={14} /> Detail
                          </Button>
                          {report.status === "approved" ? (
                            <Button
                              variant="secondary"
                              size="xs"
                              disabled={isSaving}
                              onClick={() => void handleAction(report, "collect")}
                              className="border-violet-200 text-violet-700 hover:bg-violet-50 hover:text-violet-800"
                            >
                              <Inbox size={14} />
                              {isSaving ? "Menyimpan..." : "Tandai diterima"}
                            </Button>
                          ) : report.status === "revision_requested" ? null : currentApprovalSlot ? (
                            hasRoleApprovedReport(report.approvals, role) ? (
                              <Badge tone="success">
                                <CheckCircle2 size={12} aria-hidden="true" />
                                Sudah Anda approve
                              </Badge>
                            ) : (
                              <>
                                <Button
                                  variant="success"
                                  size="xs"
                                  disabled={isSaving}
                                  onClick={() => void handleAction(report, "approve")}
                                >
                                  <Check size={14} />
                                  {isSaving ? "Menyimpan..." : "Approve"}
                                </Button>
                                <Button
                                  variant="danger-outline"
                                  size="xs"
                                  disabled={isSaving}
                                  onClick={() => {
                                    setRevisionFor(report);
                                    setRevisionNotes("");
                                  }}
                                >
                                  Minta revisi
                                </Button>
                              </>
                            )
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <TableEmptyRow
                  colSpan={6}
                  title="Tidak ada laporan dalam antrean"
                  description={
                    hasActiveFilters
                      ? "Ubah atau reset filter untuk melihat laporan lainnya."
                      : "Semua laporan operasional telah ditinjau."
                  }
                />
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={safePage}
          pageSize={PAGE_SIZE}
          totalItems={filtered.length}
          onPageChange={setPage}
        />
      </Card>

      <ReportDetail report={selected} onClose={() => setSelected(null)} />

      <Modal
        open={Boolean(revisionFor)}
        onClose={() => setRevisionFor(null)}
        title="Minta Revisi Laporan"
        subtitle={
          revisionFor
            ? `${revisionFor.reportNumber} · ${revisionFor.reportName}`
            : undefined
        }
        size="md"
        closeLabel="Tutup dialog revisi"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="md" onClick={() => setRevisionFor(null)}>
              Batal
            </Button>
            <Button
              variant="danger"
              size="md"
              disabled={
                !revisionFor ||
                revisionNotes.trim().length < 3 ||
                savingReportId === revisionFor.id
              }
              onClick={() => {
                if (revisionFor) {
                  void handleAction(revisionFor, "request-revision", revisionNotes);
                }
              }}
            >
              {revisionFor && savingReportId === revisionFor.id
                ? "Mengirim..."
                : "Kirim Catatan Revisi"}
            </Button>
          </div>
        }
      >
        <FieldLabel
          label="Catatan perbaikan untuk pelapor"
          required
          hint="Minimal 3 karakter. Jelaskan data atau bagian yang perlu diperbaiki."
        >
          <textarea
            value={revisionNotes}
            onChange={(event) => setRevisionNotes(event.target.value)}
            rows={5}
            className={controlBaseClass}
            placeholder="Contoh: Mohon lengkapi jumlah pemakaian bahan baku dan counter mesin M4..."
          />
        </FieldLabel>
      </Modal>
    </div>
  );
}
