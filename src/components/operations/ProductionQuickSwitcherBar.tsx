"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, Circle, Clock3 } from "lucide-react";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  getLocalDateString,
  isTapiocaProductionTypeId,
} from "@/data/mockOperations";
import { useLocalFormDraftKeys } from "@/lib/useFormDraftAutoSave";
import type { OperationsReport } from "@/types/operations";

export type SwitcherItemKey =
  | "tapioka"
  | "sagu"
  | "maizena-rk"
  | "kayu-manis"
  | "timbangan-hasil-produksi"
  | "pemakaian-bahan-baku-produksi"
  | "laporan-ayakan"
  | "pemakaian-benang"
  | "pemakaian-karung"
  | "serah-terima-hasil-produksi";

export interface SwitcherNavItem {
  key: SwitcherItemKey;
  label: string;
  shortLabel: string;
  group: "production" | "daily";
  href: string;
  workspaceHref?: string;
  /** Local auto-save storage keys associated with this form page (new report mode). */
  draftKeys: readonly string[];
}

export const PRODUCTION_SWITCHER_ITEMS: readonly SwitcherNavItem[] = [
  {
    key: "tapioka",
    label: "Tepung Tapioka",
    shortLabel: "Tapioka",
    group: "production",
    href: "/divisions/production/tapioka-1kg/reports/new",
    workspaceHref: "/divisions/production/tapioka-1kg",
    draftKeys: ["production:tapioka:new"],
  },
  {
    key: "sagu",
    label: "Sagu Mutiara",
    shortLabel: "Sagu",
    group: "production",
    href: "/divisions/production/sagu/reports/new",
    workspaceHref: "/divisions/production/sagu",
    draftKeys: ["production:sagu:new"],
  },
  {
    key: "maizena-rk",
    label: "Maizena RK",
    shortLabel: "Maizena RK",
    group: "production",
    href: "/divisions/production/maizena-rk/reports/new",
    workspaceHref: "/divisions/production/maizena-rk",
    draftKeys: ["production:maizena-rk:new"],
  },
  {
    key: "kayu-manis",
    label: "Kayu Manis",
    shortLabel: "Kayu Manis",
    group: "production",
    href: "/divisions/production/kayu-manis/reports/new",
    workspaceHref: "/divisions/production/kayu-manis",
    draftKeys: ["production:kayu-manis:new"],
  },
  {
    key: "timbangan-hasil-produksi",
    label: "Timbangan Hasil",
    shortLabel: "Timbangan",
    group: "daily",
    href: "/divisions/production/forms/timbangan-hasil-produksi",
    draftKeys: ["weighing:new"],
  },
  {
    key: "pemakaian-bahan-baku-produksi",
    label: "Bahan Baku",
    shortLabel: "Bahan Baku",
    group: "daily",
    href: "/divisions/production/forms/pemakaian-bahan-baku-produksi",
    draftKeys: ["material-usage:new"],
  },
  {
    key: "laporan-ayakan",
    label: "Waste",
    shortLabel: "Waste",
    group: "daily",
    href: "/divisions/production/forms/laporan-ayakan",
    draftKeys: ["sifting:new", "waste-material:new"],
  },
  {
    key: "pemakaian-benang",
    label: "Pemakaian Benang",
    shortLabel: "Benang",
    group: "daily",
    href: "/divisions/production/forms/pemakaian-benang",
    draftKeys: ["machine-usage:benang:new"],
  },
  {
    key: "pemakaian-karung",
    label: "Pemakaian Karung",
    shortLabel: "Karung",
    group: "daily",
    href: "/divisions/production/forms/pemakaian-karung",
    draftKeys: ["machine-usage:karung:new"],
  },
  {
    key: "serah-terima-hasil-produksi",
    label: "Serah Terima",
    shortLabel: "Serah Terima",
    group: "daily",
    href: "/divisions/production/forms/serah-terima-hasil-produksi",
    draftKeys: ["production-handover:new"],
  },
];

export function getLocalDraftKeysForProductionTarget(
  keyOrTypeOrSlug: string,
): readonly string[] {
  const normalized =
    normalizeSwitcherKeyFromProductionType(keyOrTypeOrSlug) ??
    normalizeSwitcherKeyFromSlug(keyOrTypeOrSlug);
  if (!normalized) return [];
  const item = PRODUCTION_SWITCHER_ITEMS.find((entry) => entry.key === normalized);
  return item?.draftKeys ?? [];
}

export function normalizeSwitcherKeyFromProductionType(
  typeId: string,
): SwitcherItemKey | null {
  if (isTapiocaProductionTypeId(typeId)) return "tapioka";
  if (typeId === "sagu") return "sagu";
  if (typeId === "maizena-rk") return "maizena-rk";
  if (typeId === "kayu-manis") return "kayu-manis";
  return null;
}

export function normalizeSwitcherKeyFromSlug(
  slug: string,
): SwitcherItemKey | null {
  if (slug === "laporan-plastik-kardus-bekas") return "laporan-ayakan";
  const match = PRODUCTION_SWITCHER_ITEMS.find((item) => item.key === slug);
  return match ? match.key : null;
}

type DailyStatus = "submitted" | "draft" | "none";

function getDailyStatusForKey(
  reports: OperationsReport[],
  key: SwitcherItemKey,
  date: string,
): DailyStatus {
  if (key === "laporan-ayakan") {
    const siftingReports = reports.filter(
      (r) => r.reportDate === date && r.reportTypeSlug === "laporan-ayakan",
    );
    const wasteReports = reports.filter(
      (r) =>
        r.reportDate === date &&
        r.reportTypeSlug === "laporan-plastik-kardus-bekas",
    );
    const siftingDone = siftingReports.some(
      (r) => r.status !== "draft" && r.status !== "revision_requested",
    );
    const wasteDone = wasteReports.some(
      (r) => r.status !== "draft" && r.status !== "revision_requested",
    );
    if (siftingDone && wasteDone) return "submitted";
    if (siftingReports.length > 0 || wasteReports.length > 0) return "draft";
    return "none";
  }

  const matching = reports.filter((report) => {
    if (report.reportDate !== date) return false;
    if (key === "tapioka") {
      return Boolean(
        report.productionTypeId &&
          isTapiocaProductionTypeId(report.productionTypeId),
      );
    }
    if (key === "sagu" || key === "maizena-rk" || key === "kayu-manis") {
      return report.productionTypeId === key;
    }
    return report.reportTypeSlug === key;
  });

  if (matching.length === 0) return "none";
  if (
    matching.some(
      (r) => r.status !== "draft" && r.status !== "revision_requested",
    )
  ) {
    return "submitted";
  }
  return "draft";
}

export function getNextUnfilledSwitcherTarget(
  reports: OperationsReport[],
  date: string,
  currentKey: SwitcherItemKey | null,
): SwitcherNavItem | null {
  const startIdx = currentKey
    ? PRODUCTION_SWITCHER_ITEMS.findIndex((item) => item.key === currentKey)
    : -1;
  const ordered =
    startIdx >= 0
      ? [
          ...PRODUCTION_SWITCHER_ITEMS.slice(startIdx + 1),
          ...PRODUCTION_SWITCHER_ITEMS.slice(0, startIdx),
        ]
      : [...PRODUCTION_SWITCHER_ITEMS];

  const unfilled = ordered.find(
    (item) => getDailyStatusForKey(reports, item.key, date) === "none",
  );
  if (unfilled) return unfilled;

  const draftItem = ordered.find(
    (item) => getDailyStatusForKey(reports, item.key, date) === "draft",
  );
  if (draftItem) return draftItem;

  return ordered[0] ?? null;
}

export default function ProductionQuickSwitcherBar({
  activeKey,
  reportDate,
  mode = "form",
}: {
  activeKey: SwitcherItemKey | null;
  reportDate?: string;
  mode?: "form" | "workspace";
}) {
  const { data, ready } = useOperations();
  const localDraftKeys = useLocalFormDraftKeys();
  const targetDate = reportDate || getLocalDateString();

  const statusByKey = new Map<SwitcherItemKey, DailyStatus>();
  const localDraftByKey = new Map<SwitcherItemKey, boolean>();
  let completedCount = 0;
  let localDraftCount = 0;
  for (const item of PRODUCTION_SWITCHER_ITEMS) {
    const st = ready
      ? getDailyStatusForKey(data.reports, item.key, targetDate)
      : "none";
    const hasLocalDraft = item.draftKeys.some((draftKey) =>
      localDraftKeys.has(draftKey),
    );
    statusByKey.set(item.key, st);
    localDraftByKey.set(item.key, hasLocalDraft);
    if (st === "submitted") completedCount += 1;
    if (hasLocalDraft) localDraftCount += 1;
  }

  const nextTarget = ready
    ? getNextUnfilledSwitcherTarget(data.reports, targetDate, activeKey)
    : null;

  const productionItems = PRODUCTION_SWITCHER_ITEMS.filter(
    (i) => i.group === "production",
  );
  const dailyItems = PRODUCTION_SWITCHER_ITEMS.filter(
    (i) => i.group === "daily",
  );

  const renderPill = (item: SwitcherNavItem) => {
    const isActive = activeKey === item.key;
    const st = statusByKey.get(item.key) ?? "none";
    const hasLocalDraft = localDraftByKey.get(item.key) ?? false;
    const href =
      mode === "workspace" && item.workspaceHref
        ? item.workspaceHref
        : item.href;

    return (
      <Link
        key={item.key}
        href={href}
        title={
          hasLocalDraft
            ? `${item.label} · Ada draft lokal tersimpan di browser`
            : item.label
        }
        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
          isActive
            ? "border-navy-900 bg-navy-900 text-white shadow-2xs"
            : hasLocalDraft && st !== "submitted"
              ? "border-sky-300 bg-sky-50/90 text-sky-950 hover:border-sky-400 hover:bg-sky-100/80"
              : st === "submitted"
                ? "border-emerald-200 bg-emerald-50/80 text-emerald-900 hover:border-emerald-300 hover:bg-emerald-100/70"
                : st === "draft"
                  ? "border-amber-200 bg-amber-50/80 text-amber-900 hover:border-amber-300 hover:bg-amber-100/70"
                  : "border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/50 hover:text-brand-800"
        }`}
      >
        {st === "submitted" ? (
          <CheckCircle2
            size={13}
            className={isActive ? "text-emerald-300" : "text-emerald-600"}
            aria-hidden="true"
          />
        ) : hasLocalDraft ? (
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              isActive ? "bg-sky-300" : "bg-sky-500"
            }`}
            aria-hidden="true"
          />
        ) : st === "draft" ? (
          <Clock3
            size={13}
            className={isActive ? "text-amber-300" : "text-amber-600"}
            aria-hidden="true"
          />
        ) : (
          <Circle
            size={11}
            className={isActive ? "text-slate-300" : "text-slate-300"}
            aria-hidden="true"
          />
        )}
        <span>{item.shortLabel}</span>
        {hasLocalDraft && (
          <span
            className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${
              isActive
                ? "bg-sky-400/25 text-sky-100"
                : "bg-sky-100 text-sky-800"
            }`}
          >
            Draft lokal
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/85 p-3 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Pindah Cepat Produksi:
          </span>
          {productionItems.map(renderPill)}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {localDraftCount > 0 && (
            <span className="tabular inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
              <span className="h-1.5 w-1.5 rounded-full bg-sky-500" aria-hidden="true" />
              {localDraftCount} draft lokal
            </span>
          )}
          <span className="tabular rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
            {ready ? `${completedCount}/${PRODUCTION_SWITCHER_ITEMS.length} selesai (${targetDate})` : "Memuat..."}
          </span>
          {nextTarget && nextTarget.key !== activeKey && (
            <Link
              href={nextTarget.href}
              className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-brand-700"
            >
              Lanjut: {nextTarget.shortLabel}
              <ArrowRight size={12} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2">
        <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
          Form Lainnya:
        </span>
        {dailyItems.map(renderPill)}
      </div>
    </div>
  );
}
