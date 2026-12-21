"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock3,
  FilePlus2,
  Filter,
  History,
  Package,
  Plus,
  Recycle,
  Scale,
  Sparkles,
  UserCheck,
  Users,
  Warehouse,
} from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import ProductionLineIcon from "@/components/operations/ProductionLineIcon";
import {
  getNextUnfilledSwitcherTarget,
} from "@/components/operations/ProductionQuickSwitcherBar";
import type { DailyReportBadgeState } from "@/components/operations/ProductionTypeCard";
import { Badge, buttonClasses, Card, PageHeader, StatCard } from "@/components/ui";
import {
  getLocalDateString,
  isTapiocaProductionTypeId,
  productionCardTypes,
  type ProductionType,
} from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";

type ReportGroupFilter = "all" | "production" | "warehouse" | "operations" | "pending";

interface UnifiedReportRow {
  id: string;
  label: string;
  subtitle: string;
  group: "production" | "warehouse" | "operations";
  groupLabel: string;
  badgeTone: "brand" | "info" | "warning" | "violet";
  hasForm: boolean;
  historyHref: string;
  createHref?: string;
  todayStatus: DailyReportBadgeState;
  totalCount: number;
  attendanceCount?: number;
  productionType?: ProductionType;
  Icon?: typeof ClipboardList;
  iconBgClass?: string;
}

interface ExtraReportConfig {
  slug: string;
  label: string;
  subtitle: string;
  group: "production" | "warehouse" | "operations";
  groupLabel: string;
  badgeTone: "brand" | "info" | "warning" | "violet";
  hasForm: boolean;
  iconBgClass: string;
  Icon: typeof ClipboardList;
}

const extraReportConfigs: ExtraReportConfig[] = [
  {
    slug: "pemakaian-bahan-baku-produksi",
    label: "Catatan Pemakaian Bahan Baku",
    subtitle: "Stok awal, Palet 1–20, terpakai, dan sisa mesin M1–M12",
    group: "production",
    groupLabel: "Produksi",
    badgeTone: "brand",
    hasForm: true,
    iconBgClass: "border-blue-100 bg-blue-50 text-blue-700",
    Icon: FilePlus2,
  },
  {
    slug: "timbangan-hasil-produksi",
    label: "Timbangan Hasil Produksi",
    subtitle: "Jumlah zak per palet untuk setiap varian produk",
    group: "production",
    groupLabel: "Produksi",
    badgeTone: "brand",
    hasForm: true,
    iconBgClass: "border-violet-100 bg-violet-50 text-violet-700",
    Icon: Scale,
  },
  {
    slug: "laporan-ayakan",
    label: "Laporan Ayakan",
    subtitle: "Merek, kanji/zak, staf ayakan, dan hasil ayakan harian",
    group: "production",
    groupLabel: "Produksi",
    badgeTone: "brand",
    hasForm: true,
    iconBgClass: "border-emerald-100 bg-emerald-50 text-emerald-700",
    Icon: Filter,
  },
  {
    slug: "pemakaian-benang",
    label: "Pemakaian Benang",
    subtitle: "Stok & pemakaian benang per mesin (auto stok awal)",
    group: "warehouse",
    groupLabel: "Gudang",
    badgeTone: "info",
    hasForm: true,
    iconBgClass: "border-blue-100 bg-blue-50 text-blue-700",
    Icon: Warehouse,
  },
  {
    slug: "pemakaian-karung",
    label: "Pemakaian Karung",
    subtitle: "Stok & pemakaian karung per mesin (auto stok awal)",
    group: "warehouse",
    groupLabel: "Gudang",
    badgeTone: "info",
    hasForm: true,
    iconBgClass: "border-indigo-100 bg-indigo-50 text-indigo-700",
    Icon: Package,
  },
  {
    slug: "serah-terima-hasil-produksi",
    label: "Serah Terima Hasil Produksi",
    subtitle: "Serah terima hasil ke gudang (bisa tarik otomatis)",
    group: "warehouse",
    groupLabel: "Gudang",
    badgeTone: "info",
    hasForm: true,
    iconBgClass: "border-brand-100 bg-brand-50 text-brand-700",
    Icon: ClipboardList,
  },
  {
    slug: "perbaikan-kanji",
    label: "Serah Terima Kanji Perbaikan",
    subtitle: "Kanji perbaikan dari produksi ke gudang barang jadi",
    group: "warehouse",
    groupLabel: "Gudang",
    badgeTone: "info",
    hasForm: true,
    iconBgClass: "border-cyan-100 bg-cyan-50 text-cyan-700",
    Icon: Package,
  },
  {
    slug: "laporan-plastik-kardus-bekas",
    label: "Plastik / Kardus Bekas",
    subtitle: "Laporan material bekas operasional (karung, kardus, plastik)",
    group: "operations",
    groupLabel: "Operasional",
    badgeTone: "warning",
    hasForm: true,
    iconBgClass: "border-amber-100 bg-amber-50 text-amber-700",
    Icon: Recycle,
  },
  {
    slug: "laporan-petugas-kebersihan",
    label: "Laporan Petugas Kebersihan",
    subtitle: "Riwayat laporan petugas kebersihan",
    group: "operations",
    groupLabel: "Kebersihan",
    badgeTone: "violet",
    hasForm: false,
    iconBgClass: "border-violet-100 bg-violet-50 text-violet-700",
    Icon: Sparkles,
  },
];

function resolveDailyBadgeState(
  matchingTodayReports: OperationsReport[],
  ready: boolean,
): DailyReportBadgeState {
  if (!ready) return "loading";
  if (matchingTodayReports.length === 0) return "none";
  if (matchingTodayReports.some((r) => r.status !== "draft")) {
    return "submitted";
  }
  return "draft";
}

export default function ProductionWorkspacePage() {
  const { data, ready } = useOperations();
  const [groupFilter, setGroupFilter] = useState<ReportGroupFilter>("all");
  const today = getLocalDateString();

  const todayAttendance = useMemo(
    () =>
      data.attendance.filter(
        (record) => record.divisionId === "production" && record.workDate === today,
      ),
    [data.attendance, today],
  );

  const submittedReports = useMemo(
    () => data.reports.filter((report) => report.status !== "draft"),
    [data.reports],
  );

  const pendingApprovals = useMemo(
    () =>
      submittedReports.filter(
        (report) =>
          report.status === "submitted" || report.status === "under_review",
      ),
    [submittedReports],
  );

  const allReportRows = useMemo<UnifiedReportRow[]>(() => {
    const lineRows: UnifiedReportRow[] = productionCardTypes.map((type) => {
      const isTapioca = isTapiocaProductionTypeId(type.id);
      const matchesProductionType = (productionTypeId?: string) =>
        isTapioca
          ? isTapiocaProductionTypeId(productionTypeId)
          : productionTypeId === type.id;

      const todayLineReports = data.reports.filter(
        (report) =>
          report.reportDate === today &&
          matchesProductionType(report.productionTypeId),
      );
      const totalCount = data.reports.filter((report) =>
        matchesProductionType(report.productionTypeId),
      ).length;
      const attendanceCount = new Set(
        todayAttendance
          .filter((record) => matchesProductionType(record.productionTypeId))
          .map((record) => record.employeeId),
      ).size;

      return {
        id: `line-${type.id}`,
        label: isTapioca ? "Produksi Tepung Tapioka" : type.name,
        subtitle: isTapioca
          ? "Gabungan varian 1 kg, 500 gr, 200 gr, 2 kg · Auto-fill dari absensi"
          : `${type.product} · Auto-fill tim dari absensi`,
        group: "production",
        groupLabel: "Lini Produksi",
        badgeTone: "brand",
        hasForm: true,
        historyHref: `/divisions/production/${type.id}/reports`,
        createHref: `/divisions/production/${type.id}/reports/new`,
        todayStatus: resolveDailyBadgeState(todayLineReports, ready),
        totalCount,
        attendanceCount,
        productionType: type,
      };
    });

    const extraRows: UnifiedReportRow[] = extraReportConfigs.map((item) => {
      const matchingAll = data.reports.filter(
        (report) => report.reportTypeSlug === item.slug,
      );
      const matchingToday = matchingAll.filter(
        (report) => report.reportDate === today,
      );

      return {
        id: item.slug,
        label: item.label,
        subtitle: item.subtitle,
        group: item.group,
        groupLabel: item.groupLabel,
        badgeTone: item.badgeTone,
        hasForm: item.hasForm,
        historyHref: `/reports/${item.slug}`,
        createHref: item.hasForm ? `/reports/${item.slug}?new=1` : undefined,
        todayStatus: resolveDailyBadgeState(matchingToday, ready),
        totalCount: matchingAll.length,
        Icon: item.Icon,
        iconBgClass: item.iconBgClass,
      };
    });

    return [...lineRows, ...extraRows];
  }, [data.reports, ready, today, todayAttendance]);

  const formCapableRows = allReportRows.filter((row) => row.hasForm);
  const completedTodayCount = formCapableRows.filter(
    (row) => row.todayStatus === "submitted",
  ).length;
  const draftTodayCount = formCapableRows.filter(
    (row) => row.todayStatus === "draft",
  ).length;
  const unfilledTodayCount = formCapableRows.filter(
    (row) => row.todayStatus === "none",
  ).length;
  const progressPercent =
    formCapableRows.length > 0
      ? Math.round((completedTodayCount / formCapableRows.length) * 100)
      : 0;

  const nextTarget = useMemo(
    () =>
      ready ? getNextUnfilledSwitcherTarget(data.reports, today, null) : null,
    [data.reports, ready, today],
  );

  const visibleRows = useMemo(() => {
    if (groupFilter === "all") return allReportRows;
    if (groupFilter === "pending") {
      return allReportRows.filter(
        (row) => row.hasForm && row.todayStatus !== "submitted",
      );
    }
    return allReportRows.filter((row) => row.group === groupFilter);
  }, [allReportRows, groupFilter]);

  const filterTabs: { id: ReportGroupFilter; label: string; count: number }[] = [
    { id: "all", label: "Semua", count: allReportRows.length },
    {
      id: "production",
      label: "Produksi",
      count: allReportRows.filter((r) => r.group === "production").length,
    },
    {
      id: "warehouse",
      label: "Gudang",
      count: allReportRows.filter((r) => r.group === "warehouse").length,
    },
    {
      id: "operations",
      label: "Operasional & Kebersihan",
      count: allReportRows.filter((r) => r.group === "operations").length,
    },
    {
      id: "pending",
      label: "Belum Selesai",
      count: ready ? unfilledTodayCount + draftTodayCount : 0,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace Produksi & Laporan"
        title="Produksi"
        description="Seluruh laporan harian Produksi, Gudang, Operasional, dan Kebersihan terpusat dalam 1 kartu ringkas."
        backHref="/dashboard"
        backLabel="Kembali ke dashboard"
        actions={
          <Link
            href="/attendance"
            className={buttonClasses({ variant: "secondary", size: "md" })}
          >
            <UserCheck size={16} /> Buka Absensi Center
          </Link>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-3">
        <StatCard
          label="Absensi produksi hari ini"
          value={ready ? todayAttendance.length : "—"}
          icon={<Users size={18} />}
          tone="success"
          href="/attendance"
          note="Kelola di Absensi Center"
        />
        <StatCard
          label="Laporan dikirim"
          value={ready ? submittedReports.length : "—"}
          icon={<ClipboardList size={18} />}
          tone="info"
          href="/reports"
          note="Seluruh kategori laporan"
        />
        <StatCard
          label="Menunggu approval"
          value={ready ? pendingApprovals.length : "—"}
          icon={<Clock3 size={18} />}
          tone="warning"
          href="/approvals"
          note="Lihat antrean review"
        />
      </div>

      {/* 1 Unified Compact Card for All Daily Reports */}
      <Card className="overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900">
                  Semua Laporan Harian
                </h2>
                <Badge tone={completedTodayCount === formCapableRows.length ? "success" : "brand"}>
                  {ready
                    ? `${completedTodayCount}/${formCapableRows.length} selesai hari ini`
                    : "Memuat..."}
                </Badge>
                {ready && draftTodayCount > 0 && (
                  <Badge tone="warning">{draftTodayCount} draft</Badge>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Tanggal <span className="tabular font-medium text-slate-700">{today}</span> · Klik <strong>+ Buat</strong> untuk langsung mengisi form atau <strong>Riwayat</strong> untuk melihat arsip.
              </p>
            </div>

            {nextTarget && (
              <Link
                href={nextTarget.href}
                className={buttonClasses({ variant: "primary", size: "sm" })}
              >
                Lanjut: {nextTarget.shortLabel}
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}
          </div>

          {/* Slim daily completion bar */}
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${ready ? progressPercent : 0}%` }}
            />
          </div>

          {/* Compact category filter pills */}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {filterTabs.map((tab) => {
              const active = groupFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGroupFilter(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "border-navy-900 bg-navy-900 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`tabular rounded-full px-1.5 py-0.2 text-[10px] font-semibold ${
                      active
                        ? "bg-white/20 text-white"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact unified list */}
        <div className="divide-y divide-slate-100">
          {visibleRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-5 py-10 text-center">
              <CheckCircle2 size={26} className="text-emerald-500" />
              <p className="mt-2 text-sm font-semibold text-slate-800">
                Semua laporan harian sudah selesai diisi!
              </p>
              <p className="mt-0.5 text-xs text-slate-500">
                Pilih tab &ldquo;Semua&rdquo; untuk melihat seluruh riwayat atau membuat laporan tambahan.
              </p>
            </div>
          ) : (
            visibleRows.map((row) => {
              const Icon = row.Icon;
              return (
                <div
                  key={row.id}
                  className="flex flex-col gap-3 px-5 py-3.5 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {row.productionType ? (
                      <ProductionLineIcon
                        productionTypeId={row.productionType.id}
                        size="sm"
                      />
                    ) : Icon ? (
                      <span
                        className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border ${row.iconBgClass}`}
                      >
                        <Icon size={17} />
                      </span>
                    ) : null}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={row.createHref ?? row.historyHref}
                          className="truncate text-sm font-semibold text-slate-900 transition-colors hover:text-brand-700"
                        >
                          {row.label}
                        </Link>
                        <Badge tone={row.badgeTone}>{row.groupLabel}</Badge>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {row.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 sm:shrink-0 sm:justify-end">
                    <div className="flex items-center gap-2 text-xs">
                      {row.attendanceCount !== undefined && (
                        <span className="tabular hidden rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 md:inline-block">
                          {ready ? row.attendanceCount : "—"} hadir
                        </span>
                      )}
                      <span className="tabular text-[11px] text-slate-400">
                        {ready ? `${row.totalCount} arsip` : "—"}
                      </span>
                      {row.todayStatus === "submitted" && (
                        <Badge tone="success" dot>
                          Sudah diisi
                        </Badge>
                      )}
                      {row.todayStatus === "draft" && (
                        <Badge tone="warning" dot>
                          Draft
                        </Badge>
                      )}
                      {row.todayStatus === "none" && (
                        <Badge tone="neutral">Belum diisi</Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Link
                        href={row.historyHref}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <History size={13} aria-hidden="true" />
                        Riwayat
                      </Link>
                      {row.createHref && (
                        <Link
                          href={row.createHref}
                          className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
                        >
                          <Plus size={13} aria-hidden="true" />
                          Buat
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}
