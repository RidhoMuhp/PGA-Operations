"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Factory,
  FilePlus2,
  Filter,
  History,
  Package,
  Scale,
  UserCheck,
  Warehouse,
} from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDraftKeysForProductionTarget } from "@/components/operations/ProductionQuickSwitcherBar";
import type { DailyReportBadgeState } from "@/components/operations/ProductionTypeCard";
import { buttonClasses, PageHeader } from "@/components/ui";
import {
  getLocalDateString,
  isTapiocaProductionTypeId,
  productionCardTypes,
} from "@/data/mockOperations";
import { useLocalFormDraftKeys } from "@/lib/useFormDraftAutoSave";
import type { OperationsReport } from "@/types/operations";

interface SimpleReportCard {
  slug: string;
  /** Optional extra slugs checked together when one page hosts multiple independent forms. */
  pairedSlugs?: readonly string[];
  label: string;
  hasForm: boolean;
  iconClass: string;
  Icon: typeof ClipboardList;
}

const simpleReportCards: SimpleReportCard[] = [
  {
    slug: "pemakaian-bahan-baku-produksi",
    label: "Pemakaian Bahan Baku",
    hasForm: true,
    iconClass: "bg-blue-50 text-blue-700",
    Icon: FilePlus2,
  },
  {
    slug: "timbangan-hasil-produksi",
    label: "Timbangan Hasil Produksi",
    hasForm: true,
    iconClass: "bg-violet-50 text-violet-700",
    Icon: Scale,
  },
  {
    slug: "laporan-ayakan",
    pairedSlugs: ["laporan-ayakan", "laporan-plastik-kardus-bekas"],
    label: "Waste",
    hasForm: true,
    iconClass: "bg-emerald-50 text-emerald-700",
    Icon: Filter,
  },
  {
    slug: "pemakaian-benang",
    label: "Pemakaian Benang",
    hasForm: true,
    iconClass: "bg-sky-50 text-sky-700",
    Icon: Warehouse,
  },
  {
    slug: "pemakaian-karung",
    label: "Pemakaian Karung",
    hasForm: true,
    iconClass: "bg-indigo-50 text-indigo-700",
    Icon: Package,
  },
  {
    slug: "serah-terima-hasil-produksi",
    label: "Serah Terima Hasil Produksi",
    hasForm: true,
    iconClass: "bg-brand-50 text-brand-700",
    Icon: ClipboardList,
  },
];

function resolveDailyStatus(
  matchingTodayReports: OperationsReport[],
  ready: boolean,
): DailyReportBadgeState {
  if (!ready) return "loading";
  if (matchingTodayReports.length === 0) return "none";
  if (
    matchingTodayReports.some(
      (r) => r.status !== "draft" && r.status !== "revision_requested",
    )
  ) {
    return "submitted";
  }
  return "draft";
}

export default function ProductionWorkspacePage() {
  const { data, ready } = useOperations();
  const localDraftKeys = useLocalFormDraftKeys();
  const today = getLocalDateString();

  const productionLines = useMemo(() => {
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
      const draftKeys = getLocalDraftKeysForProductionTarget(type.id);
      const hasLocalDraft = draftKeys.some((key) => localDraftKeys.has(key));

      return {
        id: type.id,
        label: isTapioca ? "Tapioka" : type.product,
        href: `/divisions/production/${type.id}/reports/new`,
        status: resolveDailyStatus(todayReports, ready),
        hasLocalDraft,
      };
    });
  }, [data.reports, localDraftKeys, ready, today]);

  const completedLinesCount = productionLines.filter(
    (line) => line.status === "submitted",
  ).length;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader
        eyebrow="Produksi"
        title="Laporan Harian"
        description="Pilih kartu laporan untuk langsung mengisi form."
        backHref="/dashboard"
        backLabel="Dashboard"
        actions={
          <Link
            href="/attendance"
            className={buttonClasses({ variant: "secondary", size: "sm" })}
          >
            <UserCheck size={15} /> Absensi
          </Link>
        }
      />

      {/* Simple 1-by-1 Compact Card Grid */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {/* Card 1: Laporan Produksi (Tapioka, Sagu, Maizena RK, Kayu Manis) */}
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-brand-200 bg-white p-4 shadow-2xs sm:col-span-2 lg:col-span-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-600 text-white">
                <Factory size={18} />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Laporan Produksi
                </h2>
                <p className="text-[11px] text-slate-500">
                  {ready
                    ? `${completedLinesCount}/${productionLines.length} lini selesai hari ini`
                    : "Memuat..."}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {productionLines.map((line) => (
                <Link
                  key={line.id}
                  href={line.href}
                  title={
                    line.hasLocalDraft
                      ? `${line.label} · Ada draft lokal tersimpan di browser`
                      : line.label
                  }
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                    line.hasLocalDraft && line.status !== "submitted"
                      ? "border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
                      : line.status === "submitted"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        : line.status === "draft"
                          ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                          : "border-slate-200 bg-slate-50 text-slate-800 hover:border-brand-400 hover:bg-brand-50 hover:text-brand-800"
                  }`}
                >
                  {line.status === "submitted" ? (
                    <CheckCircle2
                      size={13}
                      className="text-emerald-600"
                      aria-hidden="true"
                    />
                  ) : line.hasLocalDraft ? (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full bg-sky-500"
                      aria-hidden="true"
                    />
                  ) : null}
                  <span>{line.label}</span>
                  {line.hasLocalDraft && (
                    <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-sky-800">
                      Draft lokal
                    </span>
                  )}
                  <ArrowRight size={12} className="opacity-60" aria-hidden="true" />
                </Link>
              ))}
              <Link
                href="/reports"
                title="Riwayat Laporan Produksi"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800"
              >
                <History size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        {/* Cards 2–7: Ultra-Simple 1-Click Report Cards */}
        {simpleReportCards.map((item) => {
          const Icon = item.Icon;
          const slugsToCheck = item.pairedSlugs ?? [item.slug];
          const perSlugStatuses = slugsToCheck.map((targetSlug) =>
            resolveDailyStatus(
              data.reports.filter(
                (r) => r.reportTypeSlug === targetSlug && r.reportDate === today,
              ),
              ready,
            ),
          );
          const submittedCount = perSlugStatuses.filter(
            (s) => s === "submitted",
          ).length;
          const hasAnyDraftOrPartial =
            submittedCount > 0 || perSlugStatuses.some((s) => s === "draft");
          const status: DailyReportBadgeState = !ready
            ? "loading"
            : submittedCount === slugsToCheck.length
              ? "submitted"
              : hasAnyDraftOrPartial
                ? "draft"
                : "none";
          const primaryHref = item.hasForm
            ? `/divisions/production/forms/${item.slug}`
            : `/reports/${item.slug}`;
          const itemDraftKeys = getLocalDraftKeysForProductionTarget(item.slug);
          const activeItemDraftKeys = itemDraftKeys.filter((key) =>
            localDraftKeys.has(key),
          );
          const hasLocalDraft = activeItemDraftKeys.length > 0;
          const localDraftLabel =
            item.slug === "laporan-ayakan" && activeItemDraftKeys.length > 0
              ? activeItemDraftKeys.length === 2
                ? "Draft lokal (2 form)"
                : activeItemDraftKeys[0] === "sifting:new"
                  ? "Draft lokal (Ayakan)"
                  : "Draft lokal (Plastik/Kardus)"
              : "Draft lokal";

          return (
            <div
              key={item.slug}
              className={`group flex items-center justify-between gap-2 rounded-xl border bg-white p-3.5 shadow-2xs transition-colors hover:bg-slate-50/40 ${
                hasLocalDraft
                  ? "border-sky-300 ring-1 ring-sky-100 hover:border-sky-400"
                  : "border-slate-200 hover:border-brand-300"
              }`}
            >
              <Link
                href={primaryHref}
                className="flex min-w-0 flex-1 items-center gap-3"
              >
                <span
                  className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${item.iconClass}`}
                >
                  <Icon size={17} />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-brand-700">
                    {item.label}
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    {status === "submitted" ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        <span className="font-medium text-emerald-700">
                          {slugsToCheck.length > 1
                            ? `${submittedCount}/${slugsToCheck.length} selesai`
                            : "Sudah diisi"}
                        </span>
                      </span>
                    ) : status === "draft" ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        <span className="font-medium text-amber-700">
                          {slugsToCheck.length > 1 && submittedCount > 0
                            ? `${submittedCount}/${slugsToCheck.length} selesai`
                            : "Draft"}
                        </span>
                      </span>
                    ) : !hasLocalDraft ? (
                      <span>{item.hasForm ? "Klik untuk isi" : "Lihat riwayat"}</span>
                    ) : null}
                    {hasLocalDraft && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-sky-800">
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-sky-500"
                          aria-hidden="true"
                        />
                        {localDraftLabel}
                      </span>
                    )}
                  </div>
                </div>
              </Link>

              <Link
                href={`/reports/${item.slug}`}
                title={`Riwayat ${item.label}`}
                aria-label={`Riwayat ${item.label}`}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <History size={15} aria-hidden="true" />
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}
