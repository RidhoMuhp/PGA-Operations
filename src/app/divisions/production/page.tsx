"use client";

import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  Clock3,
  FilePlus2,
  Filter,
  Package,
  Recycle,
  Scale,
  Sparkles,
  UserCheck,
  Users,
  Warehouse,
} from "lucide-react";
import ProductionTypeCard from "@/components/operations/ProductionTypeCard";
import { useOperations } from "@/components/operations/OperationsProvider";
import { buttonClasses, PageHeader, StatCard } from "@/components/ui";
import {
  getLocalDateString,
  isTapiocaProductionTypeId,
  productionCardTypes,
} from "@/data/mockOperations";

interface ReportCardConfig {
  slug: string;
  label: string;
  badge: string;
  description: string;
  accentClass: string;
  iconBgClass: string;
  titleHoverClass: string;
  ctaClass: string;
  Icon: typeof ClipboardList;
}

const warehouseReportCards: ReportCardConfig[] = [
  {
    slug: "pemakaian-benang",
    label: "Pemakaian Benang",
    badge: "Gudang",
    description: "Catatan pemakaian benang per mesin.",
    accentClass: "hover:border-blue-300 hover:bg-blue-50/15",
    iconBgClass: "border-blue-100 bg-blue-50 text-blue-700",
    titleHoverClass: "group-hover:text-blue-700",
    ctaClass: "text-blue-700",
    Icon: Warehouse,
  },
  {
    slug: "pemakaian-karung",
    label: "Pemakaian Karung",
    badge: "Gudang",
    description: "Riwayat pemakaian karung gudang.",
    accentClass: "hover:border-indigo-300 hover:bg-indigo-50/15",
    iconBgClass: "border-indigo-100 bg-indigo-50 text-indigo-700",
    titleHoverClass: "group-hover:text-indigo-700",
    ctaClass: "text-indigo-700",
    Icon: Package,
  },
  {
    slug: "serah-terima-hasil-produksi",
    label: "Serah Terima Hasil Produksi",
    badge: "Gudang",
    description: "Laporan serah terima hasil produksi ke gudang.",
    accentClass: "hover:border-brand-300 hover:bg-brand-50/15",
    iconBgClass: "border-brand-100 bg-brand-50 text-brand-700",
    titleHoverClass: "group-hover:text-brand-700",
    ctaClass: "text-brand-700",
    Icon: ClipboardList,
  },
  {
    slug: "perbaikan-kanji",
    label: "Serah Terima Kanji Perbaikan",
    badge: "Gudang",
    description: "Serah terima kanji perbaikan dari produksi ke gudang barang jadi.",
    accentClass: "hover:border-cyan-300 hover:bg-cyan-50/15",
    iconBgClass: "border-cyan-100 bg-cyan-50 text-cyan-700",
    titleHoverClass: "group-hover:text-cyan-700",
    ctaClass: "text-cyan-700",
    Icon: Package,
  },
];

const operationalAndCleaningReportCards: ReportCardConfig[] = [
  {
    slug: "laporan-plastik-kardus-bekas",
    label: "Plastik / Kardus Bekas",
    badge: "Operasional",
    description: "Laporan material bekas operasional (karung, kardus, plastik).",
    accentClass: "hover:border-amber-300 hover:bg-amber-50/15",
    iconBgClass: "border-amber-100 bg-amber-50 text-amber-700",
    titleHoverClass: "group-hover:text-amber-700",
    ctaClass: "text-amber-700",
    Icon: Recycle,
  },
  {
    slug: "laporan-petugas-kebersihan",
    label: "Laporan Petugas Kebersihan",
    badge: "Kebersihan",
    description: "Riwayat laporan petugas kebersihan.",
    accentClass: "hover:border-violet-300 hover:bg-violet-50/15",
    iconBgClass: "border-violet-100 bg-violet-50 text-violet-700",
    titleHoverClass: "group-hover:text-violet-700",
    ctaClass: "text-violet-700",
    Icon: Sparkles,
  },
];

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

  const renderReportCard = (item: ReportCardConfig) => {
    const Icon = item.Icon;
    const count = countBySlug(item.slug);
    return (
      <Link
        key={item.slug}
        href={`/reports/${item.slug}`}
        className={`group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors ${item.accentClass}`}
      >
        <div className="flex items-start justify-between gap-3">
          <span
            className={`grid h-10 w-10 place-items-center rounded-lg border ${item.iconBgClass}`}
          >
            <Icon size={19} />
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
            {item.badge}
          </span>
        </div>
        <h3
          className={`mt-4 text-[15px] font-semibold text-slate-900 ${item.titleHoverClass}`}
        >
          {item.label}
        </h3>
        <p className="mt-1 flex-1 text-sm leading-5 text-slate-500">
          {item.description}
        </p>
        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs">
          <span className="tabular text-slate-500">
            {ready ? count : "—"} laporan
          </span>
          <span className={`inline-flex items-center gap-1 font-semibold ${item.ctaClass}`}>
            Buka laporan{" "}
            <ArrowRight
              size={14}
              className="transition-transform group-hover:translate-x-0.5"
            />
          </span>
        </div>
      </Link>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Workspace Produksi & Laporan"
        title="Produksi"
        description="Pusat seluruh laporan harian Produksi, Gudang, Operasional, dan Kebersihan."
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
            Varian Tapioka dikelola melalui satu workspace dan satu form laporan gabungan.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {productionCardTypes.map((type) => {
            const isTapioca = isTapiocaProductionTypeId(type.id);
            const matchesProductionType = (productionTypeId?: string) =>
              isTapioca
                ? isTapiocaProductionTypeId(productionTypeId)
                : productionTypeId === type.id;

            return (
              <ProductionTypeCard
                key={type.id}
                type={type}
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

          <Link
            href="/reports/pemakaian-bahan-baku-produksi"
            className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50/15"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-lg border border-blue-100 bg-blue-50 text-blue-700">
                <FilePlus2 size={19} />
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                Form harian
              </span>
            </div>
            <h3 className="mt-4 text-[15px] font-semibold text-slate-900 group-hover:text-blue-700">
              Catatan Pemakaian Bahan Baku
            </h3>
            <p className="mt-1 flex-1 text-sm leading-5 text-slate-500">
              Catat stok awal, Palet 1–20, terpakai, dan sisa untuk mesin M1–M12.
            </p>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs">
              <span className="tabular text-slate-500">
                {ready ? countBySlug("pemakaian-bahan-baku-produksi") : "—"} laporan
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                Buka form{" "}
                <ArrowRight
                  size={14}
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </div>
          </Link>

          <Link
            href="/reports/timbangan-hasil-produksi"
            className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-violet-300 hover:bg-violet-50/15"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-lg border border-violet-100 bg-violet-50 text-violet-700">
                <Scale size={19} />
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                Form harian
              </span>
            </div>
            <h3 className="mt-4 text-[15px] font-semibold text-slate-900 group-hover:text-violet-700">
              Timbangan Hasil Produksi
            </h3>
            <p className="mt-1 flex-1 text-sm leading-5 text-slate-500">
              Catat jumlah zak per palet untuk setiap varian produk produksi.
            </p>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs">
              <span className="tabular text-slate-500">
                {ready ? countBySlug("timbangan-hasil-produksi") : "—"} laporan
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-violet-700">
                Buka form{" "}
                <ArrowRight
                  size={14}
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </div>
          </Link>

          <Link
            href="/reports/laporan-ayakan"
            className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-emerald-300 hover:bg-emerald-50/15"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-lg border border-emerald-100 bg-emerald-50 text-emerald-700">
                <Filter size={19} />
              </span>
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                Form harian
              </span>
            </div>
            <h3 className="mt-4 text-[15px] font-semibold text-slate-900 group-hover:text-emerald-700">
              Laporan Ayakan
            </h3>
            <p className="mt-1 flex-1 text-sm leading-5 text-slate-500">
              Catat merek, kanji/zak, nama staff bagian ayakan, dan hasil ayakan harian.
            </p>
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5 text-xs">
              <span className="tabular text-slate-500">
                {ready ? countBySlug("laporan-ayakan") : "—"} laporan
              </span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                Buka form{" "}
                <ArrowRight
                  size={14}
                  className="transition-transform group-hover:translate-x-0.5"
                />
              </span>
            </div>
          </Link>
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
