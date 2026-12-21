"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock3,
  Factory,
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
import type { DailyReportBadgeState } from "@/components/operations/ProductionTypeCard";
import { Badge, buttonClasses, PageHeader, StatCard } from "@/components/ui";
import {
  getLocalDateString,
  isTapiocaProductionTypeId,
  productionCardTypes,
} from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";

type ReportCategoryFilter = "all" | "production" | "warehouse" | "operations";

interface SingleReportCardConfig {
  slug: string;
  label: string;
  description: string;
  category: "production" | "warehouse" | "operations";
  categoryLabel: string;
  hasForm: boolean;
  iconBgClass: string;
  Icon: typeof ClipboardList;
}

const individualReportCards: SingleReportCardConfig[] = [
  {
    slug: "pemakaian-bahan-baku-produksi",
    label: "Pemakaian Bahan Baku",
    description: "Stok awal, Palet 1–20, terpakai, dan sisa mesin M1–M12.",
    category: "production",
    categoryLabel: "Produksi",
    hasForm: true,
    iconBgClass: "border-blue-100 bg-blue-50 text-blue-700",
    Icon: FilePlus2,
  },
  {
    slug: "timbangan-hasil-produksi",
    label: "Timbangan Hasil Produksi",
    description: "Jumlah zak per palet untuk setiap varian produk.",
    category: "production",
    categoryLabel: "Produksi",
    hasForm: true,
    iconBgClass: "border-violet-100 bg-violet-50 text-violet-700",
    Icon: Scale,
  },
  {
    slug: "laporan-ayakan",
    label: "Laporan Ayakan",
    description: "Merek, kanji/zak, staf ayakan, dan hasil ayakan harian.",
    category: "production",
    categoryLabel: "Produksi",
    hasForm: true,
    iconBgClass: "border-emerald-100 bg-emerald-50 text-emerald-700",
    Icon: Filter,
  },
  {
    slug: "pemakaian-benang",
    label: "Pemakaian Benang",
    description: "Stok & pemakaian benang per mesin (stok awal otomatis).",
    category: "warehouse",
    categoryLabel: "Gudang",
    hasForm: true,
    iconBgClass: "border-blue-100 bg-blue-50 text-blue-700",
    Icon: Warehouse,
  },
  {
    slug: "pemakaian-karung",
    label: "Pemakaian Karung",
    description: "Stok & pemakaian karung per mesin (stok awal otomatis).",
    category: "warehouse",
    categoryLabel: "Gudang",
    hasForm: true,
    iconBgClass: "border-indigo-100 bg-indigo-50 text-indigo-700",
    Icon: Package,
  },
  {
    slug: "serah-terima-hasil-produksi",
    label: "Serah Terima Hasil Produksi",
    description: "Serah terima hasil ke gudang (bisa tarik otomatis).",
    category: "warehouse",
    categoryLabel: "Gudang",
    hasForm: true,
    iconBgClass: "border-brand-100 bg-brand-50 text-brand-700",
    Icon: ClipboardList,
  },
  {
    slug: "perbaikan-kanji",
    label: "Kanji Perbaikan",
    description: "Serah terima kanji perbaikan ke gudang barang jadi.",
    category: "warehouse",
    categoryLabel: "Gudang",
    hasForm: true,
    iconBgClass: "border-cyan-100 bg-cyan-50 text-cyan-700",
    Icon: Package,
  },
  {
    slug: "laporan-plastik-kardus-bekas",
    label: "Plastik / Kardus Bekas",
    description: "Laporan harian karung, kardus, dan plastik bekas.",
    category: "operations",
    categoryLabel: "Operasional",
    hasForm: true,
    iconBgClass: "border-amber-100 bg-amber-50 text-amber-700",
    Icon: Recycle,
  },
  {
    slug: "laporan-petugas-kebersihan",
    label: "Laporan Petugas Kebersihan",
    description: "Riwayat laporan petugas kebersihan.",
    category: "operations",
    categoryLabel: "Kebersihan",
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

function renderStatusBadge(status: DailyReportBadgeState) {
  if (status === "submitted") {
    return (
      <Badge tone="success" dot>
        Sudah diisi
      </Badge>
    );
  }
  if (status === "draft") {
    return (
      <Badge tone="warning" dot>
        Draft
      </Badge>
    );
  }
  if (status === "none") {
    return <Badge tone="neutral">Belum diisi</Badge>;
  }
  return <Badge tone="neutral">...</Badge>;
}

export default function ProductionWorkspacePage() {
  const { data, ready } = useOperations();
  const [filter, setFilter] = useState<ReportCategoryFilter>("all");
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

  // Unified data for Card 1: Laporan Produksi (Tapioka, Sagu, Maizena RK)
  const productionLinesSummary = useMemo(() => {
    return productionCardTypes.map((type) => {
      const isTapioca = isTapiocaProductionTypeId(type.id);
      const matchesLine = (productionTypeId?: string) =>
        isTapioca
          ? isTapiocaProductionTypeId(productionTypeId)
          : productionTypeId === type.id;

      const todayReports = data.reports.filter(
        (report) =>
          report.reportDate === today && matchesLine(report.productionTypeId),
      );
      const totalReports = data.reports.filter((report) =>
        matchesLine(report.productionTypeId),
      ).length;

      return {
        id: type.id,
        shortLabel: isTapioca
          ? "Tapioka"
          : type.id === "sagu"
            ? "Sagu"
            : "Maizena RK",
        createHref: `/divisions/production/${type.id}/reports/new`,
        historyHref: `/divisions/production/${type.id}/reports`,
        todayStatus: resolveDailyBadgeState(todayReports, ready),
        totalReports,
      };
    });
  }, [data.reports, ready, today]);

  const productionLinesCompletedCount = productionLinesSummary.filter(
    (line) => line.todayStatus === "submitted",
  ).length;
  const productionLinesTotalReports = productionLinesSummary.reduce(
    (sum, line) => sum + line.totalReports,
    0,
  );
  const nextUnfilledProductionLine =
    productionLinesSummary.find((line) => line.todayStatus !== "submitted") ??
    productionLinesSummary[0];

  const productionCardStatus: DailyReportBadgeState = !ready
    ? "loading"
    : productionLinesCompletedCount === productionLinesSummary.length
      ? "submitted"
      : productionLinesCompletedCount > 0 ||
          productionLinesSummary.some((l) => l.todayStatus === "draft")
        ? "draft"
        : "none";

  const showProductionCard = filter === "all" || filter === "production";
  const visibleExtraCards =
    filter === "all"
      ? individualReportCards
      : individualReportCards.filter((card) => card.category === filter);

  const filterOptions: { id: ReportCategoryFilter; label: string }[] = [
    { id: "all", label: "Semua (10)" },
    { id: "production", label: "Produksi (4)" },
    { id: "warehouse", label: "Gudang (4)" },
    { id: "operations", label: "Operasional & Kebersihan (2)" },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace Produksi & Laporan"
        title="Produksi"
        description="1 card untuk tiap jenis laporan harian. Klik + Buat untuk langsung mengisi form."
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

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterOptions.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-navy-900 bg-navy-900 text-white"
                    : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
        <span className="tabular text-xs text-slate-500">
          Tanggal: <strong className="text-slate-700">{today}</strong>
        </span>
      </div>

      {/* Uniform 1-by-1 Compact Card Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Card 1: Laporan Produksi (Tapioka, Sagu, Maizena RK diringkas dalam 1 card) */}
        {showProductionCard && (
          <div className="flex flex-col rounded-xl border border-brand-200 bg-white p-4 shadow-xs transition-colors hover:border-brand-400">
            <div className="flex items-start justify-between gap-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-brand-100 bg-brand-50 text-brand-700">
                <Factory size={18} />
              </span>
              <div className="flex items-center gap-1.5">
                {ready && (
                  <Badge
                    tone={
                      productionLinesCompletedCount ===
                      productionLinesSummary.length
                        ? "success"
                        : productionLinesCompletedCount > 0
                          ? "brand"
                          : "neutral"
                    }
                    dot
                  >
                    {productionLinesCompletedCount}/
                    {productionLinesSummary.length} lini
                  </Badge>
                )}
                {!ready && renderStatusBadge(productionCardStatus)}
              </div>
            </div>

            <div className="mt-3">
              <div className="flex items-center gap-1.5">
                <h3 className="text-[15px] font-semibold text-slate-900">
                  Laporan Produksi
                </h3>
                <Badge tone="brand">Produksi</Badge>
              </div>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                Pilih lini untuk langsung input laporan harian (auto-fill dari absensi):
              </p>

              {/* Quick 1-click line pills inside the single Production card */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {productionLinesSummary.map((line) => (
                  <Link
                    key={line.id}
                    href={line.createHref}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                      line.todayStatus === "submitted"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        : line.todayStatus === "draft"
                          ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800"
                    }`}
                  >
                    {line.todayStatus === "submitted" && (
                      <CheckCircle2
                        size={12}
                        className="text-emerald-600"
                        aria-hidden="true"
                      />
                    )}
                    <span>{line.shortLabel}</span>
                  </Link>
                ))}
              </div>
            </div>

            <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
              <span className="tabular text-slate-500">
                {ready ? productionLinesTotalReports : "—"} laporan
              </span>
              <div className="flex items-center gap-1.5">
                <Link
                  href="/reports"
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <History size={13} aria-hidden="true" />
                  Riwayat
                </Link>
                {nextUnfilledProductionLine && (
                  <Link
                    href={nextUnfilledProductionLine.createHref}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
                  >
                    <Plus size={13} aria-hidden="true" />
                    Buat
                  </Link>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Cards 2–10: 1 Compact Card per Report Type */}
        {visibleExtraCards.map((item) => {
          const Icon = item.Icon;
          const matchingAll = data.reports.filter(
            (report) => report.reportTypeSlug === item.slug,
          );
          const matchingToday = matchingAll.filter(
            (report) => report.reportDate === today,
          );
          const todayStatus = resolveDailyBadgeState(matchingToday, ready);

          return (
            <div
              key={item.slug}
              className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-brand-300"
            >
              <div className="flex items-start justify-between gap-2">
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border ${item.iconBgClass}`}
                >
                  <Icon size={18} />
                </span>
                {renderStatusBadge(todayStatus)}
              </div>

              <div className="mt-3 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Link
                    href={
                      item.hasForm
                        ? `/reports/${item.slug}?new=1`
                        : `/reports/${item.slug}`
                    }
                    className="text-[15px] font-semibold text-slate-900 transition-colors hover:text-brand-700"
                  >
                    {item.label}
                  </Link>
                  <Badge
                    tone={
                      item.category === "production"
                        ? "brand"
                        : item.category === "warehouse"
                          ? "info"
                          : "warning"
                    }
                  >
                    {item.categoryLabel}
                  </Badge>
                </div>
                <p className="mt-1 text-xs leading-5 text-slate-500">
                  {item.description}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                <span className="tabular text-slate-500">
                  {ready ? matchingAll.length : "—"} laporan
                </span>
                <div className="flex items-center gap-1.5">
                  {item.hasForm ? (
                    <>
                      <Link
                        href={`/reports/${item.slug}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                      >
                        <History size={13} aria-hidden="true" />
                        Riwayat
                      </Link>
                      <Link
                        href={`/reports/${item.slug}?new=1`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
                      >
                        <Plus size={13} aria-hidden="true" />
                        Buat
                      </Link>
                    </>
                  ) : (
                    <Link
                      href={`/reports/${item.slug}`}
                      className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50"
                    >
                      Buka riwayat <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
