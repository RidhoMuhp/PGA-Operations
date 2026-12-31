"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Clock3,
  Eye,
  FileText,
  Lock,
  LogIn,
  QrCode,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import DashboardAttendanceOverview from "@/components/operations/DashboardAttendanceOverview";
import DivisionCard from "@/components/operations/DivisionCard";
import ProductionLineIcon from "@/components/operations/ProductionLineIcon";
import ReportDetail from "@/components/reports/ReportDetail";
import ReportStatusBadge from "@/components/reports/ReportStatusBadge";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  Alert,
  Card,
  CardContent,
  CardHeader,
  PageHeader,
  StatCard,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import {
  canRoleAccessPath,
  OPERATIONAL_ROLES,
} from "@/lib/authRoles";
import {
  divisions,
  getLocalDateString,
  isTapiocaProductionTypeId,
  productionTypes,
} from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";

function formatTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatDate(value: string) {
  const dateOnly = value.slice(0, 10);
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(`${dateOnly}T00:00:00`));
}

function sumNullable(values: Array<number | null | undefined>) {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}

function formatQuantity(value: number) {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 2,
  }).format(value);
}

function ForbiddenNotice() {
  const searchParams = useSearchParams();
  if (searchParams.get("forbidden") !== "1") return null;

  return (
    <Alert tone="warning" title="Akses dibatasi">
      Level akun Anda saat ini tidak memiliki izin untuk membuka halaman tersebut.
    </Alert>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { authenticated, role } = useAuthSession();
  const activeRole = authenticated ? role : null;
  const canAccessApprovals = canRoleAccessPath(activeRole, "/approvals");
  const canAccessAttendance = canRoleAccessPath(activeRole, "/attendance");
  const canAccessAbsensiAwal = canRoleAccessPath(
    activeRole,
    "/terminals/TERM-GENERAL-01",
  );
  const canAccessProduction = canRoleAccessPath(
    activeRole,
    "/divisions/production",
  );
  const canAccessReports = canRoleAccessPath(activeRole, "/reports");
  const canEditReports = Boolean(
    activeRole && OPERATIONAL_ROLES.includes(activeRole),
  );
  const canDeleteReports = Boolean(activeRole);
  const { data, ready, deleteReport, deleteWasteReport } = useOperations();
  const [selectedReport, setSelectedReport] = useState<OperationsReport | null>(null);
  const today = getLocalDateString();

  const submittedReports = data.reports.filter((report) => report.status !== "draft");
  const pendingReports = data.reports.filter(
    (report) => report.status === "submitted" || report.status === "under_review",
  );
  const revisionReports = data.reports.filter(
    (report) => report.status === "revision_requested",
  );
  const todayAttendance = data.attendance.filter((record) => record.workDate === today);

  const productionReportStatuses = new Set([
    "submitted",
    "under_review",
    "approved",
    "collected",
  ]);
  const todayProductionReports = data.reports.filter(
    (report) =>
      report.reportDate === today &&
      productionReportStatuses.has(report.status),
  );

  const saguOutput = todayProductionReports
    .filter((report) => report.productionTypeId === "sagu")
    .flatMap((report) => report.saguProduction?.products ?? []);
  const tapiocaOutput = todayProductionReports
    .filter((report) => isTapiocaProductionTypeId(report.productionTypeId))
    .flatMap((report) => report.tapiocaProduction?.products ?? []);
  const maizenaOutput = todayProductionReports
    .filter(
      (report) =>
        report.productionTypeId === "maizena" ||
        report.productionTypeId === "maizena-rk",
    )
    .flatMap((report) => report.maizenaProduction?.products ?? []);
  const cinnamonOutput = todayProductionReports
    .filter((report) => report.productionTypeId === "kayu-manis")
    .flatMap((report) => report.cinnamonProduction?.products ?? []);

  const productionSummary = [
    {
      id: "sagu",
      name: "Produksi Sagu",
      value: sumNullable(saguOutput.map((item) => item.dus)),
      unit: "dus",
      href: "/divisions/production/sagu",
      detail: saguOutput.length
        ? `${formatQuantity(sumNullable(saguOutput.map((item) => (item.dus === null ? 0 : item.dus))))} dus hasil produksi tercatat`
        : "Belum ada hasil produksi tercatat",
    },
    {
      id: "tapioka",
      name: "Produksi Tapioka",
      value: sumNullable(tapiocaOutput.map((item) => item.sacks)),
      unit: "karung",
      href: "/divisions/production/tapioka-1kg",
      detail: tapiocaOutput.length
        ? `${tapiocaOutput.filter((item) => item.sacks !== null).length} varian kemasan tercatat`
        : "Belum ada hasil produksi tercatat",
    },
    {
      id: "maizena",
      name: "Produksi Maizena",
      value: sumNullable(maizenaOutput.map((item) => item.kilograms)),
      unit: "kg",
      href: "/divisions/production/maizena-rk",
      detail: maizenaOutput.length
        ? `${formatQuantity(sumNullable(maizenaOutput.map((item) => item.dus)))} dus tercatat`
        : "Belum ada hasil produksi tercatat",
    },
    {
      id: "kayu-manis",
      name: "Produksi Kayu Manis",
      value: sumNullable(cinnamonOutput.map((item) => item.dus)),
      unit: "dus",
      href: "/divisions/production/kayu-manis",
      detail: cinnamonOutput.length
        ? `${formatQuantity(sumNullable(cinnamonOutput.map((item) => (item.dus === null ? 0 : item.dus))))} dus hasil produksi tercatat`
        : "Belum ada hasil produksi tercatat",
    },
  ];

  const metricsByDivision = useMemo(
    () =>
      Object.fromEntries(
        divisions.map((division) => {
          const reports = data.reports.filter((report) => report.divisionId === division.id);
          return [
            division.id,
            {
              attendanceToday: todayAttendance.filter(
                (record) => record.divisionId === division.id,
              ).length,
              submittedReports: reports.filter((report) => report.status !== "draft").length,
              pendingApprovals: reports.filter(
                (report) =>
                  report.status === "submitted" || report.status === "under_review",
              ).length,
            },
          ];
        }),
      ),
    [data.reports, todayAttendance],
  );

  const recentReports = [...data.reports]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);

  const recentActivities = useMemo(() => {
    const reportActivities = data.reports.map((report) => ({
      id: `report-${report.id}`,
      title: report.reportName,
      detail: `${report.submittedBy} · ${
        report.status === "submitted"
          ? "Mengirim laporan"
          : report.status === "approved"
            ? "Laporan disetujui"
            : report.status === "revision_requested"
              ? "Diminta revisi"
              : "Memperbarui laporan"
      }`,
      timestamp: report.createdAt,
      icon: FileText,
      color: "bg-blue-50 text-blue-700 border-blue-100",
    }));
    const attendanceActivities = data.attendance.map((record) => {
      const employee = data.employees.find((item) => item.id === record.employeeId);
      const type = productionTypes.find((item) => item.id === record.productionTypeId);
      const terminal = data.terminals.find((item) => item.id === record.terminalId);
      return {
        id: `attendance-${record.id}`,
        title: `${employee?.name ?? "Pegawai"} tercatat hadir`,
        detail: type
          ? `${type.name}${terminal ? ` · ${terminal.id}` : ""}`
          : terminal?.location ??
            divisions.find((division) => division.id === record.divisionId)?.name ??
            "Divisi",
        timestamp: record.scannedAt,
        icon: Users,
        color: "bg-emerald-50 text-emerald-700 border-emerald-100",
      };
    });
    return [...reportActivities, ...attendanceActivities]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 6);
  }, [data.attendance, data.employees, data.reports, data.terminals]);

  return (
    <div className="space-y-6">
      <Suspense fallback={null}>
        <ForbiddenNotice />
      </Suspense>

      <PageHeader
        eyebrow="Ringkasan Operasional"
        title="Pusat Pemantauan Harian"
        description="Pantau capaian produksi hari ini, kehadiran tim, antrean approval, dan akses cepat workspace setiap divisi."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canAccessAbsensiAwal && (
              <Link
                href="/terminals/TERM-GENERAL-01"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-sky-700"
              >
                <QrCode size={14} aria-hidden="true" />
                Absensi Awal
              </Link>
            )}
            {canAccessApprovals ? (
              <Link
                href="/approvals"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-50"
              >
                Antrean Approval
                {ready && pendingReports.length > 0 && (
                  <span className="tabular rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                    {pendingReports.length}
                  </span>
                )}
              </Link>
            ) : (
              <span
                aria-disabled="true"
                title="Fitur Antrean Approval terkunci untuk level akses Anda"
                className="inline-flex min-h-9 cursor-not-allowed select-none items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-400 line-through decoration-slate-400 transition-colors hover:bg-slate-100"
              >
                <Lock size={12} aria-hidden="true" />
                Antrean Approval
              </span>
            )}
            {canAccessProduction ? (
              <Link
                href="/divisions/production"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700"
              >
                Workspace Produksi <ArrowUpRight size={14} />
              </Link>
            ) : (
              <span
                aria-disabled="true"
                title="Fitur Workspace Produksi terkunci untuk level akses Anda"
                className="inline-flex min-h-9 cursor-not-allowed select-none items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-400 line-through decoration-slate-400 transition-colors hover:bg-slate-100"
              >
                <Lock size={12} aria-hidden="true" />
                Workspace Produksi
              </span>
            )}
            {!authenticated && (
              <Link
                href="/login"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700"
              >
                <LogIn size={14} /> Masuk untuk Kelola
              </Link>
            )}
          </div>
        }
      />

      {/* Executive KPI Strip */}
      <section aria-label="Indikator utama operasional">
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Absensi hari ini"
            value={ready ? todayAttendance.length : "—"}
            note={
              canAccessAttendance
                ? "Catatan kehadiran seluruh divisi"
                : canAccessAbsensiAwal
                  ? "Buka terminal Absensi Awal"
                  : "Ringkasan kehadiran seluruh divisi"
            }
            icon={<Users size={18} />}
            tone="success"
            href={
              canAccessAttendance
                ? "/attendance"
                : canAccessAbsensiAwal
                  ? "/terminals/TERM-GENERAL-01"
                  : undefined
            }
          />
          <StatCard
            label="Total laporan dikirim"
            value={ready ? submittedReports.length : "—"}
            note="Tidak termasuk draft"
            icon={<FileText size={18} />}
            tone="info"
            href={canAccessReports ? "/reports" : undefined}
          />
          <StatCard
            label="Menunggu approval"
            value={ready ? pendingReports.length : "—"}
            note={canAccessApprovals ? "Buka antrean peninjauan" : "Ringkasan status approval"}
            icon={<Clock3 size={18} />}
            tone="warning"
            href={canAccessApprovals ? "/approvals" : undefined}
          />
          <StatCard
            label="Perlu revisi"
            value={ready ? revisionReports.length : "—"}
            note="Menunggu perbaikan pelapor"
            icon={<AlertCircle size={18} />}
            tone="brand"
            href={canAccessApprovals ? "/approvals" : undefined}
          />
        </div>
      </section>

      {/* Today's Production Output */}
      <Card>
        <CardHeader
          title="Total Produksi Hari Ini"
          description="Akumulasi hasil laporan produksi hari ini yang telah disubmit atau masuk tahap approval."
          action={
            canAccessProduction ? (
              <Link
                href="/divisions/production"
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
              >
                Buka Produksi <ArrowUpRight size={14} />
              </Link>
            ) : (
              <span
                aria-disabled="true"
                title="Terkunci untuk level akses Anda"
                className="inline-flex cursor-not-allowed select-none items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-slate-400 line-through decoration-slate-400 transition-colors hover:bg-slate-100"
              >
                <Lock size={12} aria-hidden="true" />
                Buka Produksi
              </span>
            )
          }
        />
        <div className="grid divide-y divide-slate-100 md:grid-cols-3 md:divide-x md:divide-y-0">
          {productionSummary.map(({ id, name, value, unit, href, detail }) => {
            const inner = (
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p
                    className={`text-xs font-semibold uppercase tracking-wide ${
                      canAccessProduction
                        ? "text-slate-500 group-hover:text-brand-700"
                        : "text-slate-400"
                    }`}
                  >
                    {name}
                  </p>
                  <p className="tabular mt-2 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                    {ready ? formatQuantity(value) : "—"}
                    {ready && (
                      <span className="ml-1.5 text-sm font-medium text-slate-500">
                        {unit}
                      </span>
                    )}
                  </p>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {ready ? detail : "Memuat data..."}
                  </p>
                </div>
                <ProductionLineIcon
                  productionTypeId={id}
                  size="lg"
                  className={
                    canAccessProduction
                      ? "transition-transform duration-200 group-hover:scale-105"
                      : "opacity-85"
                  }
                />
              </div>
            );

            return canAccessProduction ? (
              <Link
                key={id}
                href={href}
                className="group block p-5 transition-colors hover:bg-slate-50/70"
              >
                {inner}
              </Link>
            ) : (
              <div
                key={id}
                className="block p-5 transition-colors hover:bg-slate-100/70"
              >
                {inner}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Division Workspaces */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900">Workspace Divisi</h3>
            <p className="text-xs text-slate-500">
              Pilih divisi untuk membuka pencatatan absensi dan laporan operasional harian.
            </p>
          </div>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {divisions.map((division) => (
            <DivisionCard
              key={division.id}
              division={division}
              locked={!canRoleAccessPath(activeRole, division.href)}
              metrics={
                !ready
                  ? {
                      attendanceToday: "—",
                      submittedReports: "—",
                      pendingApprovals: "—",
                    }
                  : metricsByDivision[division.id] ?? {
                      attendanceToday: 0,
                      submittedReports: 0,
                      pendingApprovals: 0,
                    }
              }
            />
          ))}
        </div>
      </section>

      {/* Recent Reports & Operational Activity */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(310px,0.85fr)]">
        <Card>
          <CardHeader
            title="Laporan Terbaru"
            description="Laporan operasional terkini dari seluruh divisi"
            action={
              canAccessReports ? (
                <Link
                  href="/reports"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
                >
                  Semua laporan <ArrowUpRight size={14} />
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  title="Terkunci untuk level akses Anda"
                  className="inline-flex cursor-not-allowed select-none items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-slate-400 line-through decoration-slate-400 transition-colors hover:bg-slate-100"
                >
                  <Lock size={12} aria-hidden="true" />
                  Semua laporan
                </span>
              )
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Laporan</th>
                  <th className="px-4 py-3">Divisi</th>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!ready ? (
                  <TableLoadingRow colSpan={5} />
                ) : recentReports.length ? (
                  recentReports.map((report) => (
                    <tr
                      key={report.id}
                      className="transition-colors hover:bg-slate-50/80"
                    >
                      <td className="px-5 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedReport(report)}
                          className="text-left font-medium text-slate-900 transition-colors hover:text-brand-700"
                        >
                          {report.reportName}
                        </button>
                        <p className="mt-0.5 text-xs text-slate-500">
                          <span className="font-mono text-[11px]">{report.reportNumber}</span> ·{" "}
                          {report.submittedBy}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{report.department}</td>
                      <td className="tabular px-4 py-3 text-slate-600">
                        {formatDate(report.reportDate)}
                      </td>
                      <td className="px-4 py-3">
                        <ReportStatusBadge
                          status={report.status}
                          approvals={report.approvals}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedReport(report)}
                          aria-label={`Lihat detail ${report.reportName}`}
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
                    title="Belum ada laporan"
                    description="Laporan yang dibuat oleh setiap divisi akan muncul di sini."
                  />
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Aktivitas Terkini"
            description="Pembaruan absensi dan pelaporan terbaru"
            icon={
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
                <Activity size={16} />
              </span>
            }
          />
          <CardContent className="p-4">
            {recentActivities.length ? (
              <div className="space-y-3.5">
                {recentActivities.map((activity) => {
                  const Icon = activity.icon;
                  return (
                    <div key={activity.id} className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${activity.color}`}
                      >
                        <Icon size={15} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-slate-900">
                          {activity.title}
                        </p>
                        <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="truncate">{activity.detail}</span>
                          <time className="tabular shrink-0 text-[11px] text-slate-400">
                            {formatTime(activity.timestamp)}
                          </time>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-slate-500">
                {ready ? "Belum ada aktivitas tercatat." : "Memuat aktivitas..."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Division Attendance Distribution */}
      <Card>
        <CardHeader
          title="Distribusi Absensi Hari Ini"
          description="Sebaran catatan kehadiran harian per divisi"
          action={
            <span className="tabular text-xs font-medium text-slate-500">
              Total: <strong className="text-slate-900">{ready ? todayAttendance.length : "—"}</strong>
            </span>
          }
        />
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {divisions.map((division) => {
              const count = todayAttendance.filter(
                (record) => record.divisionId === division.id,
              ).length;
              const percent = todayAttendance.length
                ? Math.round((count / todayAttendance.length) * 100)
                : 0;
              return (
                <div key={division.id} className="space-y-2">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="font-medium text-slate-700">{division.name}</span>
                    <span className="tabular text-slate-500">
                      <strong className="font-semibold text-slate-900">
                        {ready ? count : "—"}
                      </strong>
                      {ready && todayAttendance.length > 0 && ` (${percent}%)`}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-brand-600 transition-all duration-300"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Attendance History Overview Table */}
      <DashboardAttendanceOverview
        attendance={data.attendance}
        employees={data.employees}
        today={today}
        ready={ready}
      />

      <ReportDetail
        report={selectedReport}
        onClose={() => setSelectedReport(null)}
        onEdit={
          canEditReports &&
          selectedReport &&
          ["draft", "revision_requested"].includes(selectedReport.status) &&
          (selectedReport.productionTypeId !== undefined ||
            [
              "pemakaian-benang",
              "pemakaian-karung",
              "pemakaian-bahan-baku-produksi",
              "timbangan-hasil-produksi",
              "laporan-ayakan",
              "serah-terima-hasil-produksi",
              "perbaikan-kanji",
              "laporan-plastik-kardus-bekas",
            ].includes(selectedReport.reportTypeSlug ?? ""))
            ? () => {
                if (!selectedReport) return;
                const editQuery = `edit=${encodeURIComponent(selectedReport.id)}`;
                const path = selectedReport.productionTypeId
                  ? `/divisions/production/${encodeURIComponent(selectedReport.productionTypeId)}/reports`
                  : `/reports/${encodeURIComponent(selectedReport.reportTypeSlug ?? "")}`;
                router.push(`${path}?${editQuery}`);
              }
            : undefined
        }
        onDelete={
          canDeleteReports &&
          selectedReport &&
          ["draft", "revision_requested"].includes(selectedReport.status)
            ? async () => {
                if (selectedReport.id.startsWith("legacy-waste-")) {
                  await deleteWasteReport(selectedReport.id);
                } else {
                  await deleteReport(selectedReport.id);
                }
                setSelectedReport(null);
              }
            : undefined
        }
      />
    </div>
  );
}
