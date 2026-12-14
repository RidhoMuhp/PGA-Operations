"use client";

import Link from "next/link";
import {
  ArrowRight,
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
import ProductionTypeCard, {
  type DailyReportBadgeState,
} from "@/components/operations/ProductionTypeCard";
import { useOperations } from "@/components/operations/OperationsProvider";
import { Badge, buttonClasses, PageHeader, StatCard } from "@/components/ui";
import {
  getLocalDateString,
  isTapiocaProductionTypeId,
  productionCardTypes,
} from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";

interface ReportCardConfig {
  slug: string;
  label: string;
  badge: string;
  description: string;
  hasForm: boolean;
  iconBgClass: string;
  titleHoverClass: string;
  Icon: typeof ClipboardList;
}

const productionFormCards: ReportCardConfig[] = [
  {
    slug: "pemakaian-bahan-baku-produksi",
    label: "Catatan Pemakaian Bahan Baku",
    badge: "Form harian",
    description: "Catat stok awal, Palet 1–20, terpakai, dan sisa untuk mesin M1–M12.",
    hasForm: true,
    iconBgClass: "border-blue-100 bg-blue-50 text-blue-700",
    titleHoverClass: "hover:text-blue-700",
    Icon: FilePlus2,
  },
  {
    slug: "timbangan-hasil-produksi",
    label: "Timbangan Hasil Produksi",
    badge: "Form harian",
    description: "Catat jumlah zak per palet untuk setiap varian produk produksi.",
    hasForm: true,
    iconBgClass: "border-violet-100 bg-violet-50 text-violet-700",
    titleHoverClass: "hover:text-violet-700",
    Icon: Scale,
  },
  {
    slug: "laporan-ayakan",
    label: "Laporan Ayakan",
    badge: "Form harian",
    description: "Catat merek, kanji/zak, nama staff bagian ayakan, dan hasil ayakan harian.",
    hasForm: true,
    iconBgClass: "border-emerald-100 bg-emerald-50 text-emerald-700",
    titleHoverClass: "hover:text-emerald-700",
    Icon: Filter,
  },
];

const warehouseReportCards: ReportCardConfig[] = [
  {
    slug: "pemakaian-benang",
    label: "Pemakaian Benang",
    badge: "Gudang",
    description: "Catatan pemakaian benang per mesin.",
    hasForm: true,
    iconBgClass: "border-blue-100 bg-blue-50 text-blue-700",
    titleHoverClass: "hover:text-blue-700",
    Icon: Warehouse,
  },
  {
    slug: "pemakaian-karung",
    label: "Pemakaian Karung",
    badge: "Gudang",
    description: "Riwayat pemakaian karung gudang.",
    hasForm: true,
    iconBgClass: "border-indigo-100 bg-indigo-50 text-indigo-700",
    titleHoverClass: "hover:text-indigo-700",
    Icon: Package,
  },
  {
    slug: "serah-terima-hasil-produksi",
    label: "Serah Terima Hasil Produksi",
    badge: "Gudang",
    description: "Laporan serah terima hasil produksi ke gudang.",
    hasForm: true,
    iconBgClass: "border-brand-100 bg-brand-50 text-brand-700",
    titleHoverClass: "hover:text-brand-700",
    Icon: ClipboardList,
  },
  {
    slug: "perbaikan-kanji",
    label: "Serah Terima Kanji Perbaikan",
    badge: "Gudang",
    description: "Serah terima kanji perbaikan dari produksi ke gudang barang jadi.",
    hasForm: true,
    iconBgClass: "border-cyan-100 bg-cyan-50 text-cyan-700",
    titleHoverClass: "hover:text-cyan-700",
    Icon: Package,
  },
];

const operationalAndCleaningReportCards: ReportCardConfig[] = [
  {
    slug: "laporan-plastik-kardus-bekas",
    label: "Plastik / Kardus Bekas",
    badge: "Operasional",
    description: "Laporan material bekas operasional (karung, kardus, plastik).",
    hasForm: true,
    iconBgClass: "border-amber-100 bg-amber-50 text-amber-700",
    titleHoverClass: "hover:text-amber-700",
    Icon: Recycle,
  },
  {
    slug: "laporan-petugas-kebersihan",
    label: "Laporan Petugas Kebersihan",
    badge: "Kebersihan",
    description: "Riwayat laporan petugas kebersihan.",
    hasForm: false,
    iconBgClass: "border-violet-100 bg-violet-50 text-violet-700",
    titleHoverClass: "hover:text-violet-700",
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
  const today = getLocalDateString();
  const todayAttendance = data.attendance.filter(
    (record) => record.divisionId === "production" && record.workDate === today,
  );
  const submittedReports = data.reports.filter(
    (report) => report.status !== "draft",
  );
  const pending = submittedReports.filter(
    (report) =>
      report.status === "submitted" || report.status === "under_review",
  );

  const countBySlug = (slug: string) =>
    data.reports.filter((report) => report.reportTypeSlug === slug).length;

  const getSlugTodayStatus = (slug: string): DailyReportBadgeState =>
    resolveDailyBadgeState(
      data.reports.filter(
        (report) =>
          report.reportTypeSlug === slug && report.reportDate === today,
      ),
      ready,
    );

  const renderReportCard = (item: ReportCardConfig) => {
    const Icon = item.Icon;
    const count = countBySlug(item.slug);
    const todayStatus = getSlugTodayStatus(item.slug);

    return (
      <div
        key={item.slug}
        className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-brand-300"
      >
        <div className="flex items-start justify-between gap-2">
          <span
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg border ${item.iconBgClass}`}
          >
            <Icon size={19} />
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {todayStatus === "submitted" && (
              <Badge tone="success" dot>
                Sudah diisi
              </Badge>
            )}
            {todayStatus === "draft" && (
              <Badge tone="warning" dot>
                Draft hari ini
              </Badge>
            )}
            {todayStatus === "none" && (
              <Badge tone="neutral">Belum diisi</Badge>
            )}
          </div>
        </div>

        <Link
          href={`/reports/${item.slug}`}
          className={`mt-4 block text-[15px] font-semibold text-slate-900 transition-colors ${item.titleHoverClass}`}
        >
          {item.label}
        </Link>
        <p className="mt-1 flex-1 text-sm leading-5 text-slate-500">
          {item.description}
        </p>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs">
          <span className="tabular text-slate-500">
            {ready ? count : "—"} laporan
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
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace Produksi & Laporan"
        title="Produksi"
        description="Pusat seluruh laporan harian Produksi, Gudang, Operasional, dan Kebersihan. Klik + Buat untuk langsung mengisi form."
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
          value={ready ? pending.length : "—"}
          icon={<Clock3 size={18} />}
          tone="warning"
          href="/approvals"
          note="Lihat antrean review"
        />
      </div>

      {/* 1. Lini & Formulir Produksi */}
      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Lini & Formulir Produksi
          </h3>
          <p className="text-xs text-slate-500">
            Status hijau menandakan laporan hari ini sudah diisi. Klik tombol Buat untuk langsung masuk form.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {productionCardTypes.map((type) => {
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

            return (
              <ProductionTypeCard
                key={type.id}
                type={type}
                todayStatus={resolveDailyBadgeState(todayLineReports, ready)}
                attendanceCount={
                  ready
                    ? new Set(
                        todayAttendance
                          .filter((record) =>
                            matchesProductionType(record.productionTypeId),
                          )
                          .map((record) => record.employeeId),
                      ).size
                    : "—"
                }
                reportCount={
                  ready
                    ? data.reports.filter((report) =>
                        matchesProductionType(report.productionTypeId),
                      ).length
                    : "—"
                }
              />
            );
          })}

          {productionFormCards.map(renderReportCard)}
        </div>
      </section>

      {/* 2. Laporan Gudang */}
      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Laporan Gudang
          </h3>
          <p className="text-xs text-slate-500">
            Pemakaian benang, pemakaian karung, serah terima hasil produksi, dan kanji perbaikan.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {warehouseReportCards.map(renderReportCard)}
        </div>
      </section>

      {/* 3. Laporan Operasional & Kebersihan */}
      <section className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Laporan Operasional & Kebersihan
          </h3>
          <p className="text-xs text-slate-500">
            Laporan plastik/kardus bekas dan laporan petugas kebersihan.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {operationalAndCleaningReportCards.map(renderReportCard)}
        </div>
      </section>
    </div>
  );
}
