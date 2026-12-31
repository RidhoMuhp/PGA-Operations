"use client";

import { useState } from "react";
import {
  CheckCircle2,
  Clock3,
  FileSpreadsheet,
  Loader2,
  Pencil,
  Trash2,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { Report } from "@/types/report";
import { ThreadUsageReport } from "@/types/threadUsage";
import type { MachineStockUsage } from "@/types/threadUsage";
import { WasteMaterialReport } from "@/types/wasteMaterial";
import type { ProductionHandover } from "@/types/productionHandover";
import type { KanjiReworkHandover } from "@/types/kanjiReworkHandover";
import type { SiftingReport } from "@/types/siftingReport";
import type { OperationsReport } from "@/types/operations";
import { tapiocaStaffTaskOptions } from "@/types/tapiocaProduction";
import {
  productionMaterialTypes,
  productionMaterialVariantOptions,
  type ProductionMaterialMachineUsage,
  type ProductionMaterialType,
  type ProductionMaterialUsage,
  type ProductionMaterialVariant,
} from "@/types/productionMaterialUsage";
import {
  parseKanjiReworkHandover,
  parseProductionHandover,
  parseSiftingReport,
} from "@/lib/operationsValidation";
import { Alert, Button, Modal, type ModalSize } from "@/components/ui";
import ReportStatusBadge from "./ReportStatusBadge";

type BagUsageReport = Report & { bagUsage: MachineStockUsage[] };
type ProductionHandoverRecord = Report & {
  productionHandover: ProductionHandover;
};
type KanjiReworkHandoverRecord = Report & {
  kanjiReworkHandover: KanjiReworkHandover;
};
type SiftingReportRecord = Report & {
  siftingReport: SiftingReport;
};
type ReportDetailData =
  | Report
  | ThreadUsageReport
  | WasteMaterialReport
  | OperationsReport;

function hasBagUsage(report: ReportDetailData): report is BagUsageReport {
  return "bagUsage" in report && Array.isArray(report.bagUsage);
}

function hasProductionHandover(
  report: ReportDetailData,
): report is ProductionHandoverRecord {
  return (
    "productionHandover" in report &&
    parseProductionHandover(report.productionHandover) !== null
  );
}

function hasKanjiReworkHandover(
  report: ReportDetailData,
): report is KanjiReworkHandoverRecord {
  return (
    "kanjiReworkHandover" in report &&
    parseKanjiReworkHandover(report.kanjiReworkHandover) !== null
  );
}

function hasSiftingReport(
  report: ReportDetailData,
): report is SiftingReportRecord {
  return (
    "siftingReport" in report &&
    parseSiftingReport(report.siftingReport) !== null
  );
}

function formatIdNumber(
  value: number | null | undefined,
  maxFractionDigits = 2,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

interface NormalizedRollRow {
  rollType?: string | null;
  variant?: string | null;
  rollCount: number | null;
  kilograms: number | null;
}

function RollEntriesTable({
  title,
  rows,
  fallbackTotalRolls,
  fallbackTotalKg,
  emptyLabel = "Belum ada pencatatan roll.",
}: {
  title: string;
  rows: NormalizedRollRow[];
  fallbackTotalRolls?: number | null;
  fallbackTotalKg?: number | null;
  emptyLabel?: string;
}) {
  const hasRollType = rows.some((row) => Boolean(row.rollType?.trim()));
  const hasVariant = rows.some((row) => Boolean(row.variant?.trim()));
  const hasRowWeights = rows.some(
    (row) => row.kilograms !== null && row.kilograms !== undefined,
  );
  const hasAnyWeight =
    hasRowWeights ||
    (fallbackTotalKg !== null && fallbackTotalKg !== undefined);

  const totalRolls =
    rows.length > 0
      ? rows.reduce((sum, row) => sum + (row.rollCount ?? 1), 0)
      : (fallbackTotalRolls ?? 0);
  const totalKg = hasRowWeights
    ? rows.reduce((sum, row) => sum + (row.kilograms ?? 0), 0)
    : (fallbackTotalKg ?? null);

  const hasLegacySummaryOnly =
    rows.length === 0 &&
    ((fallbackTotalRolls !== null && fallbackTotalRolls !== undefined) ||
      (fallbackTotalKg !== null && fallbackTotalKg !== undefined));

  const groupedSummaries =
    rows.length > 0 && (hasRollType || hasVariant)
      ? Array.from(
          rows
            .reduce(
              (map, row) => {
                const rollType = row.rollType?.trim() || "";
                const variant = row.variant?.trim() || "";
                const key = `${rollType}||${variant}`;
                const existing = map.get(key) ?? {
                  key,
                  rollType,
                  variant,
                  rollCount: 0,
                  kilograms: 0,
                  hasWeight: false,
                };
                existing.rollCount += row.rollCount ?? 1;
                if (row.kilograms !== null && row.kilograms !== undefined) {
                  existing.kilograms += row.kilograms;
                  existing.hasWeight = true;
                }
                map.set(key, existing);
                return map;
              },
              new Map<
                string,
                {
                  key: string;
                  rollType: string;
                  variant: string;
                  rollCount: number;
                  kilograms: number;
                  hasWeight: boolean;
                }
              >(),
            )
            .values(),
        )
      : [];

  const variantCombinedSummaries =
    hasRollType && hasVariant && groupedSummaries.length > 1
      ? (() => {
          const byVariant = new Map<
            string,
            {
              variant: string;
              rollTypes: Set<string>;
              rollCount: number;
              kilograms: number;
              hasWeight: boolean;
            }
          >();
          for (const group of groupedSummaries) {
            const variant = group.variant || "Tanpa varian";
            const existing = byVariant.get(variant) ?? {
              variant,
              rollTypes: new Set<string>(),
              rollCount: 0,
              kilograms: 0,
              hasWeight: false,
            };
            if (group.rollType) existing.rollTypes.add(group.rollType);
            existing.rollCount += group.rollCount;
            if (group.hasWeight) {
              existing.kilograms += group.kilograms;
              existing.hasWeight = true;
            }
            byVariant.set(variant, existing);
          }
          const list = Array.from(byVariant.values());
          return list.some((item) => item.rollTypes.size > 1) ? list : [];
        })()
      : [];

  const labelColSpan = 1 + (hasRollType ? 1 : 0) + (hasVariant ? 1 : 0);
  const summaryLabelColSpan = (hasRollType ? 1 : 0) + (hasVariant ? 1 : 0);

  return (
    <section className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {(rows.length > 0 || hasLegacySummaryOnly) && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="tabular rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
              Total: {formatIdNumber(totalRolls, 0)} roll
              {hasAnyWeight && totalKg !== null
                ? ` · ${formatIdNumber(totalKg)} kg`
                : ""}
            </span>
          </div>
        )}
      </div>

      <div
        className={`overflow-x-auto rounded-xl border border-slate-200 ${
          rows.length > 10 ? "max-h-72 overflow-y-auto" : ""
        }`}
      >
        <table className="w-full min-w-[400px] text-sm">
          <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="w-12 px-3 py-2.5 text-center font-semibold">No</th>
              {hasRollType && (
                <th className="px-3.5 py-2.5 text-left font-semibold">
                  Jenis Roll
                </th>
              )}
              {hasVariant && (
                <th className="px-3.5 py-2.5 text-left font-semibold">
                  Varian
                </th>
              )}
              {hasLegacySummaryOnly && (
                <th className="px-3.5 py-2.5 text-left font-semibold">
                  Keterangan
                </th>
              )}
              <th className="px-3.5 py-2.5 text-right font-semibold">
                Qty (roll)
              </th>
              {hasAnyWeight && (
                <th className="px-3.5 py-2.5 text-right font-semibold">
                  Berat (kg)
                </th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {rows.length > 0 ? (
              rows.map((row, index) => {
                const rollType = row.rollType?.trim();
                const isMulti = rollType?.toLowerCase() === "multi";
                return (
                  <tr
                    key={`${row.rollType ?? ""}-${row.variant ?? ""}-${index}`}
                    className="hover:bg-slate-50/70"
                  >
                    <td className="tabular px-3 py-2 text-center text-xs text-slate-500">
                      {index + 1}
                    </td>
                    {hasRollType && (
                      <td className="px-3.5 py-2">
                        {rollType ? (
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${
                              isMulti
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-brand-200 bg-brand-50 text-brand-800"
                            }`}
                          >
                            {rollType}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    )}
                    {hasVariant && (
                      <td className="px-3.5 py-2 font-medium text-slate-800">
                        {row.variant?.trim() || "—"}
                      </td>
                    )}
                    <td className="tabular px-3.5 py-2 text-right text-slate-700">
                      {formatIdNumber(row.rollCount ?? 1, 0)}
                    </td>
                    {hasAnyWeight && (
                      <td className="tabular px-3.5 py-2 text-right font-medium text-slate-900">
                        {formatIdNumber(row.kilograms)}
                      </td>
                    )}
                  </tr>
                );
              })
            ) : hasLegacySummaryOnly ? (
              <tr className="hover:bg-slate-50/70">
                <td className="tabular px-3 py-2 text-center text-xs text-slate-500">
                  1
                </td>
                <td className="px-3.5 py-2 font-medium text-slate-800">
                  Total Pemakaian Roll
                </td>
                <td className="tabular px-3.5 py-2 text-right text-slate-700">
                  {formatIdNumber(fallbackTotalRolls, 0)}
                </td>
                {hasAnyWeight && (
                  <td className="tabular px-3.5 py-2 text-right font-medium text-slate-900">
                    {formatIdNumber(fallbackTotalKg)}
                  </td>
                )}
              </tr>
            ) : (
              <tr>
                <td
                  colSpan={labelColSpan + 1 + (hasAnyWeight ? 1 : 0)}
                  className="px-3.5 py-4 text-center text-xs text-slate-400"
                >
                  {emptyLabel}
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && groupedSummaries.length === 0 && (
            <tfoot className="sticky bottom-0 border-t border-slate-200 bg-emerald-50/95 font-semibold text-emerald-900">
              <tr>
                <td colSpan={labelColSpan} className="px-3.5 py-2.5 text-left">
                  Total Keseluruhan ({rows.length} baris)
                </td>
                <td className="tabular px-3.5 py-2.5 text-right">
                  {formatIdNumber(totalRolls, 0)} roll
                </td>
                {hasAnyWeight && (
                  <td className="tabular px-3.5 py-2.5 text-right">
                    {formatIdNumber(totalKg)} kg
                  </td>
                )}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {groupedSummaries.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/60">
          <table className="w-full min-w-[400px] text-sm">
            <thead className="border-b border-slate-200 bg-slate-100/80 text-xs text-slate-600">
              <tr>
                {hasRollType && (
                  <th className="px-3.5 py-2 text-left font-semibold">
                    Jenis Roll
                  </th>
                )}
                {hasVariant && (
                  <th className="px-3.5 py-2 text-left font-semibold">
                    Total per Varian
                  </th>
                )}
                <th className="px-3.5 py-2 text-right font-semibold">
                  Total Roll
                </th>
                {hasAnyWeight && (
                  <th className="px-3.5 py-2 text-right font-semibold">
                    Total Berat (kg)
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {groupedSummaries.map((group) => {
                const isMulti = group.rollType.toLowerCase() === "multi";
                return (
                  <tr key={group.key} className="hover:bg-slate-50/70">
                    {hasRollType && (
                      <td className="px-3.5 py-2">
                        {group.rollType ? (
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${
                              isMulti
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-brand-200 bg-brand-50 text-brand-800"
                            }`}
                          >
                            {group.rollType}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    )}
                    {hasVariant && (
                      <td className="px-3.5 py-2 font-medium text-slate-800">
                        {group.variant || "—"}
                      </td>
                    )}
                    <td className="tabular px-3.5 py-2 text-right font-semibold text-slate-900">
                      {formatIdNumber(group.rollCount, 0)} roll
                    </td>
                    {hasAnyWeight && (
                      <td className="tabular px-3.5 py-2 text-right font-semibold text-slate-900">
                        {group.hasWeight
                          ? `${formatIdNumber(group.kilograms)} kg`
                          : "—"}
                      </td>
                    )}
                  </tr>
                );
              })}
              {variantCombinedSummaries.length > 0 &&
                variantCombinedSummaries.map((item) => (
                  <tr
                    key={`combined-${item.variant}`}
                    className="bg-slate-50/80 font-medium text-slate-800"
                  >
                    <td className="px-3.5 py-2 text-xs text-slate-500">
                      Gabungan
                    </td>
                    <td className="px-3.5 py-2 font-semibold text-slate-900">
                      {item.variant}
                    </td>
                    <td className="tabular px-3.5 py-2 text-right font-semibold text-slate-900">
                      {formatIdNumber(item.rollCount, 0)} roll
                    </td>
                    {hasAnyWeight && (
                      <td className="tabular px-3.5 py-2 text-right font-semibold text-slate-900">
                        {item.hasWeight
                          ? `${formatIdNumber(item.kilograms)} kg`
                          : "—"}
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
            <tfoot className="border-t border-slate-200 bg-emerald-50/95 font-semibold text-emerald-900">
              <tr>
                <td
                  colSpan={summaryLabelColSpan}
                  className="px-3.5 py-2.5 text-left"
                >
                  Total Keseluruhan ({rows.length} baris)
                </td>
                <td className="tabular px-3.5 py-2.5 text-right">
                  {formatIdNumber(totalRolls, 0)} roll
                </td>
                {hasAnyWeight && (
                  <td className="tabular px-3.5 py-2.5 text-right">
                    {formatIdNumber(totalKg)} kg
                  </td>
                )}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}

interface NormalizedMachineCounterRow {
  variant?: string | null;
  machineNumber: number | null;
  counter: number | null;
  isError?: boolean;
}

function MachineCountersTable({
  title,
  rows,
  showVariant = false,
}: {
  title: string;
  rows: NormalizedMachineCounterRow[];
  showVariant?: boolean;
}) {
  const errorCount = rows.filter((row) => row.isError).length;
  const totalCounter = rows.reduce((sum, row) => sum + (row.counter ?? 0), 0);
  const hasAnyCounter = rows.some(
    (row) => row.counter !== null && row.counter !== undefined,
  );
  const labelColSpan = 2 + (showVariant ? 1 : 0);

  const variantSummaries =
    showVariant && rows.length > 0
      ? Array.from(
          rows
            .reduce(
              (map, row) => {
                const variant = row.variant?.trim() || "Tanpa varian";
                const existing = map.get(variant) ?? {
                  variant,
                  machineCount: 0,
                  errorCount: 0,
                  totalCounter: 0,
                  hasCounter: false,
                };
                existing.machineCount += 1;
                if (row.isError) existing.errorCount += 1;
                if (row.counter !== null && row.counter !== undefined) {
                  existing.totalCounter += row.counter;
                  existing.hasCounter = true;
                }
                map.set(variant, existing);
                return map;
              },
              new Map<
                string,
                {
                  variant: string;
                  machineCount: number;
                  errorCount: number;
                  totalCounter: number;
                  hasCounter: boolean;
                }
              >(),
            )
            .values(),
        )
      : [];

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {rows.length > 0 && (
          <div className="flex items-center gap-1.5 text-xs">
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-600">
              {rows.length} mesin
            </span>
            {errorCount > 0 && (
              <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 font-semibold text-red-700">
                {errorCount} error
              </span>
            )}
          </div>
        )}
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <tr>
              <th className="w-12 px-3 py-2.5 text-center font-semibold">No</th>
              {showVariant && (
                <th className="px-3.5 py-2.5 text-left font-semibold">
                  Varian
                </th>
              )}
              <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
              <th className="px-3.5 py-2.5 text-right font-semibold">
                Counter
              </th>
              <th className="px-3.5 py-2.5 text-right font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {rows.length > 0 ? (
              rows.map((row, index) => (
                <tr
                  key={`${row.variant ?? ""}-${row.machineNumber ?? "x"}-${index}`}
                  className={
                    row.isError ? "bg-red-50/60" : "hover:bg-slate-50/70"
                  }
                >
                  <td className="tabular px-3 py-2 text-center text-xs text-slate-500">
                    {index + 1}
                  </td>
                  {showVariant && (
                    <td className="px-3.5 py-2 text-slate-800">
                      {row.variant || "—"}
                    </td>
                  )}
                  <td className="px-3.5 py-2 font-medium text-slate-800">
                    {row.machineNumber === null
                      ? "Belum dipilih"
                      : `M${row.machineNumber}`}
                  </td>
                  <td className="tabular px-3.5 py-2 text-right font-medium text-slate-900">
                    {row.counter !== null && row.counter !== undefined
                      ? row.counter.toLocaleString("id-ID")
                      : "—"}
                  </td>
                  <td className="px-3.5 py-2 text-right">
                    {row.isError ? (
                      <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                        Error
                      </span>
                    ) : (
                      <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        Normal
                      </span>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td
                  colSpan={labelColSpan + 2}
                  className="px-3.5 py-4 text-center text-xs text-slate-400"
                >
                  Belum ada data counter mesin.
                </td>
              </tr>
            )}
          </tbody>
          {rows.length > 0 && hasAnyCounter && variantSummaries.length === 0 && (
            <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
              <tr>
                <td colSpan={labelColSpan} className="px-3.5 py-2.5 text-left">
                  Total Keseluruhan
                </td>
                <td className="tabular px-3.5 py-2.5 text-right text-slate-900">
                  {totalCounter.toLocaleString("id-ID")}
                </td>
                <td className="px-3.5 py-2.5" />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {variantSummaries.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/60">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 bg-slate-100/80 text-xs text-slate-600">
              <tr>
                <th className="px-3.5 py-2 text-left font-semibold">
                  Ringkasan per Varian
                </th>
                <th className="px-3.5 py-2 text-right font-semibold">Mesin</th>
                <th className="px-3.5 py-2 text-right font-semibold">
                  Total Counter
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {variantSummaries.map((item) => (
                <tr key={item.variant} className="hover:bg-slate-50/70">
                  <td className="px-3.5 py-2 font-medium text-slate-800">
                    {item.variant}
                    {item.errorCount > 0 && (
                      <span className="ml-1.5 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                        {item.errorCount} error
                      </span>
                    )}
                  </td>
                  <td className="tabular px-3.5 py-2 text-right text-slate-700">
                    {item.machineCount} mesin
                  </td>
                  <td className="tabular px-3.5 py-2 text-right font-semibold text-slate-900">
                    {item.hasCounter
                      ? item.totalCounter.toLocaleString("id-ID")
                      : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-slate-200 bg-emerald-50/95 font-semibold text-emerald-900">
              <tr>
                <td className="px-3.5 py-2.5 text-left">Total Keseluruhan</td>
                <td className="tabular px-3.5 py-2.5 text-right">
                  {rows.length} mesin
                </td>
                <td className="tabular px-3.5 py-2.5 text-right">
                  {hasAnyCounter ? totalCounter.toLocaleString("id-ID") : "—"}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function StockUsageVariantSummaryTable({
  machines,
  remainingLabel,
}: {
  machines: MachineStockUsage[];
  remainingLabel: string;
}) {
  const hasVariant = machines.some((m) => Boolean(m.variant?.trim()));
  if (!hasVariant || machines.length === 0) return null;

  const grouped = Array.from(
    machines
      .reduce(
        (map, machine) => {
          const variant = machine.variant?.trim() || "Tanpa varian";
          const existing = map.get(variant) ?? {
            variant,
            machineCount: 0,
            openingStock: 0,
            added: 0,
            shortage: 0,
            surplus: 0,
            remaining: 0,
            used: 0,
          };
          existing.machineCount += 1;
          existing.openingStock += machine.openingStock;
          existing.added += machine.added;
          existing.shortage += machine.shortage ?? 0;
          existing.surplus += machine.surplus ?? 0;
          existing.remaining += machine.remaining;
          existing.used += machine.used;
          map.set(variant, existing);
          return map;
        },
        new Map<
          string,
          {
            variant: string;
            machineCount: number;
            openingStock: number;
            added: number;
            shortage: number;
            surplus: number;
            remaining: number;
            used: number;
          }
        >(),
      )
      .values(),
  );

  const grand = grouped.reduce(
    (acc, row) => ({
      machineCount: acc.machineCount + row.machineCount,
      openingStock: acc.openingStock + row.openingStock,
      added: acc.added + row.added,
      shortage: acc.shortage + row.shortage,
      surplus: acc.surplus + row.surplus,
      remaining: acc.remaining + row.remaining,
      used: acc.used + row.used,
    }),
    {
      machineCount: 0,
      openingStock: 0,
      added: 0,
      shortage: 0,
      surplus: 0,
      remaining: 0,
      used: 0,
    },
  );

  return (
    <div className="space-y-1.5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
        Ringkasan Total per Varian
      </h4>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/60">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b border-slate-200 bg-slate-100/80 text-xs text-slate-600">
            <tr>
              <th className="px-3.5 py-2 text-left font-semibold">Varian</th>
              <th className="px-3.5 py-2 text-right font-semibold">Mesin</th>
              <th className="px-3.5 py-2 text-right font-semibold">
                Stok awal
              </th>
              <th className="px-3.5 py-2 text-right font-semibold">Tambahan</th>
              <th className="px-3.5 py-2 text-right font-semibold">Kurang</th>
              <th className="px-3.5 py-2 text-right font-semibold">Lebih</th>
              <th className="px-3.5 py-2 text-right font-semibold">
                {remainingLabel}
              </th>
              <th className="px-3.5 py-2 text-right font-semibold">Terpakai</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {grouped.map((row) => (
              <tr key={row.variant} className="hover:bg-slate-50/70">
                <td className="px-3.5 py-2 font-semibold text-slate-800">
                  {row.variant}
                </td>
                <td className="tabular px-3.5 py-2 text-right text-slate-600">
                  {row.machineCount}
                </td>
                <td className="tabular px-3.5 py-2 text-right">
                  {row.openingStock.toLocaleString("id-ID")}
                </td>
                <td className="tabular px-3.5 py-2 text-right">
                  {row.added.toLocaleString("id-ID")}
                </td>
                <td className="tabular px-3.5 py-2 text-right">
                  {row.shortage.toLocaleString("id-ID")}
                </td>
                <td className="tabular px-3.5 py-2 text-right">
                  {row.surplus.toLocaleString("id-ID")}
                </td>
                <td className="tabular px-3.5 py-2 text-right">
                  {row.remaining.toLocaleString("id-ID")}
                </td>
                <td className="tabular px-3.5 py-2 text-right font-semibold text-emerald-700">
                  {row.used.toLocaleString("id-ID")}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="border-t border-slate-200 bg-emerald-50/95 font-semibold text-emerald-900">
            <tr>
              <td className="px-3.5 py-2.5 text-left">Total Keseluruhan</td>
              <td className="tabular px-3.5 py-2.5 text-right">
                {grand.machineCount}
              </td>
              <td className="tabular px-3.5 py-2.5 text-right">
                {grand.openingStock.toLocaleString("id-ID")}
              </td>
              <td className="tabular px-3.5 py-2.5 text-right">
                {grand.added.toLocaleString("id-ID")}
              </td>
              <td className="tabular px-3.5 py-2.5 text-right">
                {grand.shortage.toLocaleString("id-ID")}
              </td>
              <td className="tabular px-3.5 py-2.5 text-right">
                {grand.surplus.toLocaleString("id-ID")}
              </td>
              <td className="tabular px-3.5 py-2.5 text-right">
                {grand.remaining.toLocaleString("id-ID")}
              </td>
              <td className="tabular px-3.5 py-2.5 text-right">
                {grand.used.toLocaleString("id-ID")}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function isProductionMaterialMachineActive(
  machine: ProductionMaterialMachineUsage,
): boolean {
  return (
    machine.openingStock > 0 ||
    machine.used > 0 ||
    machine.remaining > 0 ||
    machine.palletQuantities.some((qty) => qty > 0)
  );
}

function ProductionMaterialUsagePreview({
  usage,
}: {
  usage: ProductionMaterialUsage;
}) {
  const variantEntries = usage.variantEntries ?? [];

  const getMachinesForMaterial = (
    materialType: ProductionMaterialType,
    variantFilter: "all" | ProductionMaterialVariant,
  ): ProductionMaterialMachineUsage[] => {
    if (variantFilter !== "all" && variantEntries.length > 0) {
      const entry = variantEntries.find((item) => item.variant === variantFilter);
      const mat = entry?.materials.find(
        (item) => item.materialType === materialType,
      );
      return mat?.machines ?? [];
    }
    const mat = usage.materials.find(
      (item) => item.materialType === materialType,
    );
    return mat?.machines ?? [];
  };

  const materialSummaries = usage.materials.map((material) => {
    const activeMachines = material.machines.filter(
      isProductionMaterialMachineActive,
    );
    const totalUsed = activeMachines.reduce((sum, m) => sum + m.used, 0);
    const totalRemaining = activeMachines.reduce(
      (sum, m) => sum + m.remaining,
      0,
    );
    return {
      materialType: material.materialType,
      activeMachineCount: activeMachines.length,
      totalUsed,
      totalRemaining,
      hasActivity: activeMachines.length > 0,
    };
  });

  const defaultMaterial =
    materialSummaries.find((item) => item.hasActivity)?.materialType ??
    usage.materials[0]?.materialType ??
    productionMaterialTypes[0];

  const [selectedMaterial, setSelectedMaterial] =
    useState<ProductionMaterialType>(defaultMaterial);
  const [selectedVariant, setSelectedVariant] = useState<
    "all" | ProductionMaterialVariant
  >("all");

  const activeVariantOptionsForMaterial =
    variantEntries.length > 0
      ? productionMaterialVariantOptions.filter((opt) => {
          const entry = variantEntries.find((e) => e.variant === opt.value);
          const mat = entry?.materials.find(
            (m) => m.materialType === selectedMaterial,
          );
          return Boolean(
            mat?.machines.some(isProductionMaterialMachineActive),
          );
        })
      : [];

  const effectiveVariant: "all" | ProductionMaterialVariant =
    selectedVariant !== "all" &&
    activeVariantOptionsForMaterial.some((opt) => opt.value === selectedVariant)
      ? selectedVariant
      : "all";

  const allMachinesForSelection = getMachinesForMaterial(
    selectedMaterial,
    effectiveVariant,
  );
  const activeMachines = allMachinesForSelection.filter(
    isProductionMaterialMachineActive,
  );

  const activePalletIndices = Array.from({ length: 20 }, (_, i) => i).filter(
    (palletIdx) =>
      activeMachines.some(
        (machine) => (machine.palletQuantities[palletIdx] ?? 0) > 0,
      ),
  );

  const sumOpening = activeMachines.reduce((sum, m) => sum + m.openingStock, 0);
  const sumUsed = activeMachines.reduce((sum, m) => sum + m.used, 0);
  const sumRemaining = activeMachines.reduce((sum, m) => sum + m.remaining, 0);
  const showVariantRow =
    effectiveVariant === "all" &&
    activeMachines.some((machine) => Boolean(machine.productVariant));

  // Build compact variant summary table data
  const hasVariantSummary =
    variantEntries.length > 0 ||
    usage.materials.some((material) =>
      material.machines.some((m) => Boolean(m.productVariant)),
    );

  const variantSummaryRows = hasVariantSummary
    ? (() => {
        if (variantEntries.length > 0) {
          return productionMaterialVariantOptions.map((opt) => {
            const entry = variantEntries.find((e) => e.variant === opt.value);
            const byMat: Record<ProductionMaterialType, number> = {
              SPM: 0,
              CAM: 0,
              "Mekar Mas": 0,
              Sagu: 0,
              Tereos: 0,
              Terong: 0,
              Mayora: 0,
              BMN: 0,
            };
            let total = 0;
            if (entry) {
              for (const mat of entry.materials) {
                const usedSum = mat.machines.reduce((s, m) => s + m.used, 0);
                byMat[mat.materialType] = usedSum;
                total += usedSum;
              }
            }
            return { key: opt.value, label: opt.label, byMat, total };
          });
        }

        return [
          ...productionMaterialVariantOptions.map((opt) => ({
            key: opt.value,
            label: opt.label,
          })),
          { key: "__unassigned__", label: "Belum pilih varian" },
        ]
          .map((item) => {
            const byMat: Record<ProductionMaterialType, number> = {
              SPM: 0,
              CAM: 0,
              "Mekar Mas": 0,
              Sagu: 0,
              Tereos: 0,
              Terong: 0,
              Mayora: 0,
              BMN: 0,
            };
            let total = 0;
            for (const mat of usage.materials) {
              for (const m of mat.machines) {
                const key = m.productVariant || "__unassigned__";
                if (key === item.key && m.used > 0) {
                  byMat[mat.materialType] += m.used;
                  total += m.used;
                }
              }
            }
            return { ...item, byMat, total };
          })
          .filter((row) => row.key !== "__unassigned__" || row.total > 0);
      })()
    : [];

  const visibleVariantSummaryRows = (() => {
    const nonEmpty = variantSummaryRows.filter((row) => row.total > 0);
    return nonEmpty.length > 0 ? nonEmpty : variantSummaryRows;
  })();

  const variantColTotals: Record<ProductionMaterialType, number> = {
    SPM: 0,
    CAM: 0,
    "Mekar Mas": 0,
    Sagu: 0,
    Tereos: 0,
    Terong: 0,
    Mayora: 0,
    BMN: 0,
  };
  let variantGrandTotal = 0;
  for (const row of variantSummaryRows) {
    for (const mt of productionMaterialTypes) {
      variantColTotals[mt] += row.byMat[mt];
    }
    variantGrandTotal += row.total;
  }

  const visibleSummaryMaterialTypes = (() => {
    const active = productionMaterialTypes.filter(
      (mt) => variantColTotals[mt] > 0,
    );
    return active.length > 0 ? active : [...productionMaterialTypes];
  })();

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          Catatan Pemakaian Bahan Baku Produksi (zak)
        </h3>
        <span className="text-xs text-slate-500">
          Menampilkan mesin yang beroperasi / bernilai
        </span>
      </div>

      {/* Selector Jenis Bahan Baku */}
      <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            Pilih Jenis Bahan Baku
          </span>
          <span className="text-xs text-slate-500">
            {materialSummaries.filter((m) => m.hasActivity).length} dari{" "}
            {materialSummaries.length} bahan aktif
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {materialSummaries.map((item) => {
            const isSelected = item.materialType === selectedMaterial;
            return (
              <button
                key={item.materialType}
                type="button"
                onClick={() => {
                  setSelectedMaterial(item.materialType);
                  setSelectedVariant("all");
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isSelected
                    ? "border-brand-600 bg-brand-600 text-white shadow-2xs"
                    : item.hasActivity
                      ? "border-emerald-200 bg-emerald-50/90 text-emerald-900 hover:bg-emerald-100"
                      : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-700"
                }`}
              >
                <span>{item.materialType}</span>
                {item.hasActivity && (
                  <span
                    className={`tabular rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      isSelected
                        ? "bg-white/20 text-white"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {item.activeMachineCount}M ·{" "}
                    {item.totalUsed.toLocaleString("id-ID")}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeVariantOptionsForMaterial.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/80 pt-2">
            <span className="mr-1 text-[11px] font-medium text-slate-500">
              Varian:
            </span>
            <button
              type="button"
              onClick={() => setSelectedVariant("all")}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                effectiveVariant === "all"
                  ? "border-slate-800 bg-slate-800 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              Semua Varian
            </button>
            {activeVariantOptionsForMaterial.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSelectedVariant(opt.value)}
                className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectiveVariant === opt.value
                    ? "border-brand-600 bg-brand-600 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tabel untuk Bahan Baku Terpilih (hanya mesin beroperasi & palet terisi) */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
            {selectedMaterial}
            {effectiveVariant !== "all" && (
              <span className="ml-1.5 font-normal normal-case text-brand-700">
                · Varian{" "}
                {productionMaterialVariantOptions.find(
                  (o) => o.value === effectiveVariant,
                )?.label ?? effectiveVariant}
              </span>
            )}
          </h4>
          {activeMachines.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-medium text-slate-600">
                {activeMachines.length} mesin beroperasi
              </span>
              <span className="tabular rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
                Terpakai: {sumUsed.toLocaleString("id-ID")} zak · Sisa:{" "}
                {sumRemaining.toLocaleString("id-ID")} zak
              </span>
            </div>
          )}
        </div>

        {activeMachines.length > 0 ? (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="sticky left-0 z-10 min-w-32 bg-slate-50 px-3.5 py-2.5 text-left font-semibold">
                    Keterangan
                  </th>
                  {activeMachines.map((machine) => (
                    <th
                      key={machine.machineNumber}
                      className="min-w-20 px-3 py-2.5 text-right font-semibold"
                    >
                      M{machine.machineNumber}
                    </th>
                  ))}
                  <th className="min-w-24 border-l border-slate-200 bg-slate-100/80 px-3.5 py-2.5 text-right font-semibold text-slate-800">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {showVariantRow && (
                  <tr className="bg-brand-50/30">
                    <th className="sticky left-0 z-10 bg-brand-50/60 px-3.5 py-2 text-left font-medium text-brand-900">
                      Varian
                    </th>
                    {activeMachines.map((machine) => (
                      <td
                        key={machine.machineNumber}
                        className="px-3 py-2 text-right text-xs font-medium text-brand-800"
                      >
                        {machine.productVariant || "—"}
                      </td>
                    ))}
                    <td className="border-l border-slate-200 bg-slate-50/70 px-3.5 py-2 text-right text-xs text-slate-400">
                      —
                    </td>
                  </tr>
                )}
                <tr>
                  <th className="sticky left-0 z-10 bg-white px-3.5 py-2 text-left font-medium text-slate-700">
                    Stok awal
                  </th>
                  {activeMachines.map((machine) => (
                    <td
                      key={machine.machineNumber}
                      className="tabular px-3 py-2 text-right text-slate-800"
                    >
                      {machine.openingStock.toLocaleString("id-ID")}
                    </td>
                  ))}
                  <td className="tabular border-l border-slate-200 bg-slate-50/70 px-3.5 py-2 text-right font-semibold text-slate-900">
                    {sumOpening.toLocaleString("id-ID")}
                  </td>
                </tr>
                {activePalletIndices.map((palletIndex) => {
                  const rowSum = activeMachines.reduce(
                    (sum, machine) =>
                      sum + (machine.palletQuantities[palletIndex] ?? 0),
                    0,
                  );
                  return (
                    <tr
                      key={`pallet-${palletIndex + 1}`}
                      className="hover:bg-slate-50/60"
                    >
                      <th className="sticky left-0 z-10 bg-white px-3.5 py-1.5 text-left font-normal text-slate-600">
                        Palet {palletIndex + 1}
                      </th>
                      {activeMachines.map((machine) => {
                        const qty = machine.palletQuantities[palletIndex] ?? 0;
                        return (
                          <td
                            key={machine.machineNumber}
                            className={`tabular px-3 py-1.5 text-right ${
                              qty > 0
                                ? "font-medium text-slate-800"
                                : "text-slate-300"
                            }`}
                          >
                            {qty > 0 ? qty.toLocaleString("id-ID") : "—"}
                          </td>
                        );
                      })}
                      <td className="tabular border-l border-slate-200 bg-slate-50/70 px-3.5 py-1.5 text-right font-medium text-slate-800">
                        {rowSum.toLocaleString("id-ID")}
                      </td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-50/50">
                  <th className="sticky left-0 z-10 bg-slate-50 px-3.5 py-2 text-left font-semibold text-slate-800">
                    Terpakai
                  </th>
                  {activeMachines.map((machine) => (
                    <td
                      key={machine.machineNumber}
                      className="tabular px-3 py-2 text-right font-semibold text-slate-900"
                    >
                      {machine.used.toLocaleString("id-ID")}
                    </td>
                  ))}
                  <td className="tabular border-l border-slate-200 bg-slate-100/80 px-3.5 py-2 text-right font-semibold text-slate-900">
                    {sumUsed.toLocaleString("id-ID")}
                  </td>
                </tr>
                <tr className="bg-emerald-50/80">
                  <th className="sticky left-0 z-10 bg-emerald-50 px-3.5 py-2.5 text-left font-semibold text-emerald-900">
                    Sisa
                  </th>
                  {activeMachines.map((machine) => (
                    <td
                      key={machine.machineNumber}
                      className="tabular px-3 py-2.5 text-right font-semibold text-emerald-800"
                    >
                      {machine.remaining.toLocaleString("id-ID")}
                    </td>
                  ))}
                  <td className="tabular border-l border-emerald-200 bg-emerald-100/70 px-3.5 py-2.5 text-right font-bold text-emerald-900">
                    {sumRemaining.toLocaleString("id-ID")}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center text-xs text-slate-500">
            Tidak ada mesin yang beroperasi atau memiliki nilai untuk bahan baku{" "}
            <strong className="text-slate-700">{selectedMaterial}</strong>.
          </div>
        )}
      </div>

      {hasVariantSummary && (
        <div className="space-y-2 pt-1">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-700">
            Ringkasan Total Bahan Baku Terpakai per Varian (zak)
          </h4>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <th className="px-3.5 py-2.5 text-left font-semibold">
                    Varian
                  </th>
                  {visibleSummaryMaterialTypes.map((mt) => (
                    <th
                      key={mt}
                      className="px-2.5 py-2.5 text-right font-semibold"
                    >
                      {mt}
                    </th>
                  ))}
                  <th className="px-3.5 py-2.5 text-right font-semibold text-emerald-800">
                    Total (zak)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {visibleVariantSummaryRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50/70">
                    <td className="px-3.5 py-2 font-medium text-slate-800">
                      {row.label}
                    </td>
                    {visibleSummaryMaterialTypes.map((mt) => (
                      <td
                        key={mt}
                        className="tabular px-2.5 py-2 text-right text-slate-700"
                      >
                        {row.byMat[mt] > 0
                          ? row.byMat[mt].toLocaleString("id-ID")
                          : "—"}
                      </td>
                    ))}
                    <td className="tabular px-3.5 py-2 text-right font-semibold text-emerald-800">
                      {row.total > 0 ? row.total.toLocaleString("id-ID") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-emerald-50/95 font-semibold text-emerald-900">
                <tr>
                  <td className="px-3.5 py-2.5 text-left">Total Keseluruhan</td>
                  {visibleSummaryMaterialTypes.map((mt) => (
                    <td
                      key={`grand-${mt}`}
                      className="tabular px-2.5 py-2.5 text-right"
                    >
                      {variantColTotals[mt] > 0
                        ? variantColTotals[mt].toLocaleString("id-ID")
                        : "—"}
                    </td>
                  ))}
                  <td className="tabular px-3.5 py-2.5 text-right">
                    {variantGrandTotal > 0
                      ? variantGrandTotal.toLocaleString("id-ID")
                      : "—"}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

export default function ReportDetail({
  report,
  onClose,
  onEdit,
  onDelete,
}: {
  report: ReportDetailData | null;
  onClose: () => void;
  onEdit?: () => void;
  onDelete?: () => Promise<void>;
}) {
  const { authenticated, role } = useAuthSession();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  if (!report) return null;

  const canExportDetail = Boolean(authenticated && role);

  const exportDetailExcel = async () => {
    if (!canExportDetail || exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const url = `/api/operations/export?module=all-reports&format=xlsx&reportId=${encodeURIComponent(report.id)}`;
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) {
        let message = "Gagal mengekspor detail laporan ke Excel.";
        try {
          const data: unknown = await response.json();
          if (
            typeof data === "object" &&
            data !== null &&
            "error" in data &&
            typeof data.error === "string"
          ) {
            message = data.error;
          }
        } catch {
          // ignore JSON parse error
        }
        throw new Error(message);
      }

      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition");
      const filenameMatch = disposition
        ? /filename="?([^";]+)"?/i.exec(disposition)
        : null;
      const safeReportNumber = report.reportNumber.replace(/[^a-zA-Z0-9-_]/g, "-");
      const filename =
        filenameMatch?.[1] || `pga-detail-${safeReportNumber}.xlsx`;

      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : "Gagal mengekspor detail laporan ke Excel.",
      );
    } finally {
      setExporting(false);
    }
  };

  const productionTypeId =
    "productionTypeId" in report && typeof report.productionTypeId === "string"
      ? report.productionTypeId
      : undefined;
  const machineUsage = "machineUsage" in report ? report.machineUsage : undefined;
  const bagUsage = hasBagUsage(report) ? report.bagUsage : undefined;
  const maizenaProduction =
    "maizenaProduction" in report ? report.maizenaProduction : undefined;
  const saguProduction =
    "saguProduction" in report ? report.saguProduction : undefined;
  const cinnamonProduction =
    "cinnamonProduction" in report ? report.cinnamonProduction : undefined;
  const tapiocaProduction =
    "tapiocaProduction" in report ? report.tapiocaProduction : undefined;
  const productionMaterialUsage =
    "productionMaterialUsage" in report
      ? report.productionMaterialUsage
      : undefined;
  const productionWeighing =
    "productionWeighing" in report ? report.productionWeighing : undefined;
  const productionHandover = hasProductionHandover(report)
    ? report.productionHandover
    : undefined;
  const kanjiReworkHandover = hasKanjiReworkHandover(report)
    ? report.kanjiReworkHandover
    : undefined;
  const siftingReport = hasSiftingReport(report)
    ? report.siftingReport
    : undefined;

  const modalSize: ModalSize =
    productionMaterialUsage || productionHandover
      ? "2xl"
      : machineUsage ||
          bagUsage ||
          maizenaProduction ||
          saguProduction ||
          cinnamonProduction ||
          tapiocaProduction ||
          kanjiReworkHandover ||
          productionWeighing ||
          siftingReport
        ? "xl"
        : "lg";

  const threadTotals = machineUsage?.reduce(
    (totals, machine) => ({
      openingStock: totals.openingStock + machine.openingStock,
      added: totals.added + machine.added,
      used: totals.used + machine.used,
      remaining: totals.remaining + machine.remaining,
      shortage: totals.shortage + (machine.shortage ?? 0),
      surplus: totals.surplus + (machine.surplus ?? 0),
    }),
    { openingStock: 0, added: 0, used: 0, remaining: 0, shortage: 0, surplus: 0 },
  );

  const bagTotals = bagUsage?.reduce(
    (totals, machine) => ({
      openingStock: totals.openingStock + machine.openingStock,
      added: totals.added + machine.added,
      used: totals.used + machine.used,
      remaining: totals.remaining + machine.remaining,
      shortage: totals.shortage + (machine.shortage ?? 0),
      surplus: totals.surplus + (machine.surplus ?? 0),
    }),
    { openingStock: 0, added: 0, used: 0, remaining: 0, shortage: 0, surplus: 0 },
  );

  const deleteReport = async () => {
    if (
      !onDelete ||
      deleting ||
      !window.confirm(
        "Pindahkan laporan ini ke Vault? Laporan dapat dipulihkan selama 30 hari.",
      )
    ) {
      return;
    }

    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete();
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Laporan gagal dihapus. Silakan coba kembali.",
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={Boolean(report)}
      onClose={onClose}
      title={report.reportName}
      subtitle={`${report.reportNumber} · ${report.department}`}
      size={modalSize}
      headerExtra={
        <ReportStatusBadge status={report.status} approvals={report.approvals} />
      }
      closeLabel="Tutup detail laporan"
      footer={
        <div className="space-y-3">
          {deleteError && <Alert tone="danger">{deleteError}</Alert>}
          {exportError && <Alert tone="danger">{exportError}</Alert>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {canExportDetail && (
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => void exportDetailExcel()}
                  disabled={exporting || deleting}
                >
                  {exporting ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <FileSpreadsheet size={15} className="text-emerald-700" />
                  )}
                  {exporting ? "Mengekspor Excel..." : "Export Excel"}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="secondary" size="md" onClick={onClose} disabled={deleting}>
                Tutup
              </Button>
              {onDelete && (
                <Button
                  variant="danger-outline"
                  size="md"
                  onClick={() => void deleteReport()}
                  disabled={deleting}
                >
                  <Trash2 size={15} />
                  {deleting ? "Menghapus..." : "Hapus Laporan"}
                </Button>
              )}
              {onEdit && (
                <Button variant="primary" size="md" onClick={onEdit} disabled={deleting}>
                  <Pencil size={15} />
                  Edit Laporan
                </Button>
              )}
            </div>
          </div>
        </div>
      }
    >
      <div className="space-y-5">
        {/* Report Metadata */}
        <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs font-medium text-slate-500">Nomor Laporan</dt>
            <dd className="mt-1 font-mono text-xs font-semibold text-slate-900">
              {report.reportNumber}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Departemen</dt>
            <dd className="mt-1 font-medium text-slate-900">{report.department}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Dibuat oleh</dt>
            <dd className="mt-1 font-medium text-slate-900">{report.submittedBy}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-slate-500">Tanggal Laporan</dt>
            <dd className="tabular mt-1 font-medium text-slate-900">
              {report.reportDate}
            </dd>
          </div>
          {productionTypeId && (
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-xs font-medium text-slate-500">Lini Produksi</dt>
              <dd className="mt-1 font-medium capitalize text-brand-700">
                {tapiocaProduction
                  ? "Tepung Tapioka"
                  : productionTypeId.replaceAll("-", " ")}
              </dd>
            </div>
          )}
        </dl>

        {(report.approvals?.admin || report.approvals?.manager) && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {(
              [
                {
                  key: "admin",
                  label: "Approval Staff Admin",
                  record: report.approvals.admin,
                },
                {
                  key: "manager",
                  label: "Approval Owner / Manajer",
                  record: report.approvals.manager,
                },
              ] as const
            ).map((slot) => (
              <div
                key={slot.key}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${
                  slot.record
                    ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
                    : "border-amber-200 bg-amber-50/60 text-amber-950"
                }`}
              >
                <div className="flex items-center gap-2">
                  {slot.record ? (
                    <CheckCircle2
                      size={15}
                      className="shrink-0 text-emerald-600"
                    />
                  ) : (
                    <Clock3 size={15} className="shrink-0 text-amber-600" />
                  )}
                  <div>
                    <p className="font-semibold">{slot.label}</p>
                    <p className="text-[11px] opacity-80">
                      {slot.record
                        ? `Disetujui · ${new Date(slot.record.approvedAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}`
                        : "Menunggu persetujuan"}
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    slot.record
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {slot.record ? "Disetujui" : "Menunggu"}
                </span>
              </div>
            ))}
          </div>
        )}

        {report.notes && (
          <Alert
            tone={report.status === "revision_requested" ? "danger" : "warning"}
            title={
              report.status === "revision_requested"
                ? "Catatan Revisi Penanggung Jawab"
                : "Catatan Laporan"
            }
          >
            {report.notes}
          </Alert>
        )}

        {/* Production Handover */}
        {productionHandover && (
          <section className="space-y-3">
            {!productionHandover.recordings && (
              <dl className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Nama pemberi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {productionHandover.giver}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Nama penerima</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {productionHandover.receiver}
                  </dd>
                </div>
              </dl>
            )}
            <h3 className="text-sm font-semibold text-slate-900">
              Rincian Hasil Produksi
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Jenis produk
                    </th>
                    {Array.from(
                      { length: productionHandover.quantityColumnCount },
                      (_, index) => {
                        const recording = productionHandover.recordings?.[index];
                        return (
                          <th
                            key={index}
                            className="min-w-36 px-3.5 py-2.5 text-left align-top"
                          >
                            <div className="space-y-0.5">
                              <p className="tabular text-right font-semibold text-slate-800">
                                {recording?.time
                                  ? `Jam ${recording.time}`
                                  : `Pencatatan ${index + 1}`}
                              </p>
                              <p className="font-normal text-slate-500">
                                Pemberi:{" "}
                                {recording?.giver ||
                                  (productionHandover.recordings
                                    ? "—"
                                    : productionHandover.giver)}
                              </p>
                              <p className="font-normal text-slate-500">
                                Penerima:{" "}
                                {recording?.receiver ||
                                  (productionHandover.recordings
                                    ? "—"
                                    : productionHandover.receiver)}
                              </p>
                              <p className="text-right text-[11px] font-medium uppercase tracking-wide text-slate-500">
                                Qty
                              </p>
                            </div>
                          </th>
                        );
                      },
                    )}
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Total
                    </th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Keterangan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {productionHandover.items.map((item) => {
                    const rowTotal = item.quantities.reduce<number>(
                      (sum, quantity) => sum + (quantity ?? 0),
                      0,
                    );
                    const hasRowQty = item.quantities.some(
                      (quantity) => quantity !== null && quantity !== undefined,
                    );
                    return (
                      <tr key={item.productType} className="hover:bg-slate-50/70">
                        <td className="px-3.5 py-2.5 font-medium text-slate-800">
                          {item.productType}
                        </td>
                        {item.quantities.map((quantity, index) => (
                          <td
                            key={index}
                            className="tabular px-3.5 py-2.5 text-right text-slate-700"
                          >
                            {quantity?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        ))}
                        <td className="tabular px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                          {hasRowQty ? rowTotal.toLocaleString("id-ID") : "—"}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-600">
                          {item.notes || "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {productionHandover.items.length > 0 && (
                  <tfoot className="border-t border-slate-200 bg-emerald-50/95 font-semibold text-emerald-900">
                    <tr>
                      <td className="px-3.5 py-2.5 text-left">
                        Total Keseluruhan
                      </td>
                      {Array.from(
                        { length: productionHandover.quantityColumnCount },
                        (_, colIdx) => {
                          const colTotal = productionHandover.items.reduce(
                            (sum, item) => sum + (item.quantities[colIdx] ?? 0),
                            0,
                          );
                          return (
                            <td
                              key={`tot-col-${colIdx}`}
                              className="tabular px-3.5 py-2.5 text-right"
                            >
                              {colTotal.toLocaleString("id-ID")}
                            </td>
                          );
                        },
                      )}
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {productionHandover.items
                          .reduce(
                            (grand, item) =>
                              grand +
                              item.quantities.reduce<number>(
                                (s, q) => s + (q ?? 0),
                                0,
                              ),
                            0,
                          )
                          .toLocaleString("id-ID")}
                      </td>
                      <td className="px-3.5 py-2.5" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>
        )}

        {/* Kanji Rework Handover */}
        {kanjiReworkHandover && (
          <section className="space-y-3">
            <dl className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs text-slate-500">Diserahkan oleh Produksi</dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {kanjiReworkHandover.giver}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">
                  Diterima oleh Gudang Barang Jadi
                </dt>
                <dd className="mt-1 font-medium text-slate-900">
                  {kanjiReworkHandover.receiver}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Konfirmasi penerimaan</dt>
                <dd
                  className={`mt-1 font-semibold ${
                    kanjiReworkHandover.receiverConfirmed
                      ? "text-emerald-700"
                      : "text-amber-700"
                  }`}
                >
                  {kanjiReworkHandover.receiverConfirmed
                    ? "Sudah dikonfirmasi"
                    : "Belum dikonfirmasi"}
                </dd>
              </div>
            </dl>
            <h3 className="text-sm font-semibold text-slate-900">
              Rincian Kanji Perbaikan
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[600px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Nama barang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Quantity
                    </th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Satuan
                    </th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Keterangan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kanjiReworkHandover.items.map((item, index) => (
                    <tr
                      key={`${item.itemName}-${index}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-3.5 py-2.5 font-medium text-slate-800">
                        {item.itemName}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right text-slate-700">
                        {item.quantity.toLocaleString("id-ID")}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {item.quantityUnit}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {item.notes || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {kanjiReworkHandover.notes && (
              <Alert tone="info" title="Keterangan serah terima">
                {kanjiReworkHandover.notes}
              </Alert>
            )}
          </section>
        )}

        {/* Laporan Ayakan */}
        {siftingReport && (
          <section className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-sm">
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Nama staff di bagian ayakan ({siftingReport.staffNames.length})
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {siftingReport.staffNames.map((name) => (
                  <span
                    key={name}
                    className="inline-flex rounded-full border border-brand-200 bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-900"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200">
              {(() => {
                const hasLegacyBrandOrKanji = siftingReport.items.some(
                  (item) => item.brand.trim() !== "" || item.kanjiSacks > 0,
                );
                return (
                  <table className="w-full min-w-[540px] text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="w-12 px-3 py-2.5 text-center font-semibold">
                          No
                        </th>
                        {hasLegacyBrandOrKanji && (
                          <>
                            <th className="px-3.5 py-2.5 text-left font-semibold">
                              Merek
                            </th>
                            <th className="px-3.5 py-2.5 text-right font-semibold">
                              Kanji / Zak
                            </th>
                          </>
                        )}
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Jenis
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Hasil
                        </th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Keterangan
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {siftingReport.items.map((item, index) => (
                        <tr
                          key={`${item.brand}-${item.outputBrand}-${index}`}
                          className="hover:bg-slate-50/70"
                        >
                          <td className="tabular px-3 py-2.5 text-center text-slate-500">
                            {index + 1}
                          </td>
                          {hasLegacyBrandOrKanji && (
                            <>
                              <td className="px-3.5 py-2.5 font-medium text-slate-800">
                                {item.brand || "—"}
                              </td>
                              <td className="tabular px-3.5 py-2.5 text-right text-slate-700">
                                {item.kanjiSacks > 0
                                  ? `${item.kanjiSacks.toLocaleString("id-ID")} zak`
                                  : "—"}
                              </td>
                            </>
                          )}
                          <td className="px-3.5 py-2.5 font-medium text-slate-800">
                            {item.outputBrand}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                            {item.siftedOutput.toLocaleString("id-ID")}{" "}
                            {item.outputUnit}
                          </td>
                          <td className="px-3.5 py-2.5 text-slate-600">
                            {item.notes || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="border-t border-slate-200 bg-slate-50/80 font-semibold text-slate-800">
                      <tr>
                        <td
                          className="px-3.5 py-2.5"
                          colSpan={hasLegacyBrandOrKanji ? 2 : 2}
                        >
                          Total
                        </td>
                        {hasLegacyBrandOrKanji && (
                          <>
                            <td className="tabular px-3.5 py-2.5 text-right">
                              {siftingReport.items
                                .reduce((sum, item) => sum + item.kanjiSacks, 0)
                                .toLocaleString("id-ID")}{" "}
                              zak
                            </td>
                            <td className="px-3.5 py-2.5" />
                          </>
                        )}
                        <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                          {(() => {
                            const zak = siftingReport.items
                              .filter((i) => i.outputUnit === "zak")
                              .reduce((s, i) => s + i.siftedOutput, 0);
                            const dus = siftingReport.items
                              .filter((i) => i.outputUnit === "dus")
                              .reduce((s, i) => s + i.siftedOutput, 0);
                            const parts: string[] = [];
                            if (zak > 0 || dus === 0)
                              parts.push(`${zak.toLocaleString("id-ID")} zak`);
                            if (dus > 0)
                              parts.push(`${dus.toLocaleString("id-ID")} dus`);
                            return parts.join(" · ");
                          })()}
                        </td>
                        <td className="px-3.5 py-2.5" />
                      </tr>
                    </tfoot>
                  </table>
                );
              })()}
            </div>
            {siftingReport.items.length > 1 && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/60">
                {(() => {
                  const byJenis = Array.from(
                    siftingReport.items
                      .reduce(
                        (map, item) => {
                          const jenis = item.outputBrand || "Lainnya";
                          const existing = map.get(jenis) ?? {
                            jenis,
                            count: 0,
                            zak: 0,
                            dus: 0,
                          };
                          existing.count += 1;
                          if (item.outputUnit === "dus") {
                            existing.dus += item.siftedOutput;
                          } else {
                            existing.zak += item.siftedOutput;
                          }
                          map.set(jenis, existing);
                          return map;
                        },
                        new Map<
                          string,
                          {
                            jenis: string;
                            count: number;
                            zak: number;
                            dus: number;
                          }
                        >(),
                      )
                      .values(),
                  );
                  const formatZakDus = (zak: number, dus: number) => {
                    const parts: string[] = [];
                    if (zak > 0 || dus === 0)
                      parts.push(`${zak.toLocaleString("id-ID")} zak`);
                    if (dus > 0)
                      parts.push(`${dus.toLocaleString("id-ID")} dus`);
                    return parts.join(" · ");
                  };
                  const grandZak = byJenis.reduce((s, r) => s + r.zak, 0);
                  const grandDus = byJenis.reduce((s, r) => s + r.dus, 0);
                  return (
                    <table className="w-full min-w-[400px] text-sm">
                      <thead className="border-b border-slate-200 bg-slate-100/80 text-xs text-slate-600">
                        <tr>
                          <th className="px-3.5 py-2 text-left font-semibold">
                            Ringkasan per Jenis
                          </th>
                          <th className="px-3.5 py-2 text-right font-semibold">
                            Baris
                          </th>
                          <th className="px-3.5 py-2 text-right font-semibold">
                            Total Hasil
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {byJenis.map((row) => (
                          <tr key={row.jenis} className="hover:bg-slate-50/70">
                            <td className="px-3.5 py-2 font-medium text-slate-800">
                              {row.jenis}
                            </td>
                            <td className="tabular px-3.5 py-2 text-right text-slate-600">
                              {row.count}
                            </td>
                            <td className="tabular px-3.5 py-2 text-right font-semibold text-slate-900">
                              {formatZakDus(row.zak, row.dus)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="border-t border-slate-200 bg-emerald-50/95 font-semibold text-emerald-900">
                        <tr>
                          <td className="px-3.5 py-2.5 text-left">
                            Total Keseluruhan
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {siftingReport.items.length}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {formatZakDus(grandZak, grandDus)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  );
                })()}
              </div>
            )}
            {siftingReport.notes && (
              <Alert tone="info" title="Catatan ayakan">
                {siftingReport.notes}
              </Alert>
            )}
          </section>
        )}

        {/* Thread Usage */}
        {machineUsage && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Catatan Pemakaian Benang (roll/cone)
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Warna benang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Stok awal
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Tambahan
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Kurang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Lebih
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Sisa benang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Terpakai
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {machineUsage.map((machine, idx) => (
                    <tr
                      key={`${machine.variant ?? "legacy"}-${machine.machine}-${idx}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-3.5 py-2.5 font-medium text-slate-800">
                        M{machine.machine}
                        {machine.variant && (
                          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                            {machine.variant}
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-slate-600">
                        {machine.color ?? "—"}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.openingStock.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.added.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {(machine.shortage ?? 0).toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {(machine.surplus ?? 0).toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.remaining.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                        {machine.used.toLocaleString("id-ID")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <StockUsageVariantSummaryTable
              machines={machineUsage}
              remainingLabel="Sisa benang"
            />
            {threadTotals && (
              <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total stok awal</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.openingStock.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total tambahan</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.added.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total kurang</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.shortage.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total lebih</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.surplus.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total sisa benang</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {threadTotals.remaining.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
                  <p className="text-emerald-700">Total terpakai</p>
                  <p className="tabular mt-1 text-base font-semibold text-emerald-900">
                    {threadTotals.used.toLocaleString("id-ID")}
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Bag Usage */}
        {bagUsage && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Catatan Pemakaian Karung (karung)
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[540px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Stok awal
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Tambahan
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Kurang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Lebih
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Sisa karung
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Terpakai
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bagUsage.map((machine, idx) => (
                    <tr
                      key={`${machine.variant ?? "legacy"}-${machine.machine}-${idx}`}
                      className="hover:bg-slate-50/70"
                    >
                      <td className="px-3.5 py-2.5 font-medium text-slate-800">
                        M{machine.machine}
                        {machine.variant && (
                          <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                            {machine.variant}
                          </span>
                        )}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.openingStock.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.added.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {(machine.shortage ?? 0).toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {(machine.surplus ?? 0).toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {machine.remaining.toLocaleString("id-ID")}
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right font-semibold text-emerald-700">
                        {machine.used.toLocaleString("id-ID")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <StockUsageVariantSummaryTable
              machines={bagUsage}
              remainingLabel="Sisa karung"
            />
            {bagTotals && (
              <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total stok awal</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.openingStock.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total tambahan</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.added.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total kurang</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.shortage.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total lebih</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.surplus.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <p className="text-slate-500">Total sisa karung</p>
                  <p className="tabular mt-1 text-base font-semibold text-slate-900">
                    {bagTotals.remaining.toLocaleString("id-ID")}
                  </p>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
                  <p className="text-emerald-700">Total terpakai</p>
                  <p className="tabular mt-1 text-base font-semibold text-emerald-900">
                    {bagTotals.used.toLocaleString("id-ID")}
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Maizena RK Production */}
        {maizenaProduction && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Data Produksi Maizena RK
              </h3>
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {maizenaProduction.selectedProductTypes?.length ? (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <dt className="text-xs text-slate-500">Varian produksi</dt>
                    <dd className="mt-1 flex flex-wrap gap-1.5">
                      {maizenaProduction.selectedProductTypes.map((variant) => (
                        <span
                          key={variant}
                          className="rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800"
                        >
                          {variant}
                        </span>
                      ))}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {maizenaProduction.operatorName || "—"}
                  </dd>
                </div>
                {maizenaProduction.technicianName && (
                  <div>
                    <dt className="text-xs text-slate-500">Teknisi</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {maizenaProduction.technicianName}
                    </dd>
                  </div>
                )}
                <div
                  className={
                    maizenaProduction.technicianName
                      ? "sm:col-span-2 lg:col-span-1"
                      : "sm:col-span-1 lg:col-span-2"
                  }
                >
                  <dt className="text-xs text-slate-500">Staf produksi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {maizenaProduction.productionStaffNames?.length
                      ? maizenaProduction.productionStaffNames.join(", ")
                      : maizenaProduction.productionStaffName || "—"}
                  </dd>
                </div>
              </dl>
            </section>

            <RollEntriesTable
              title="Pencatatan Roll Maizena"
              rows={(maizenaProduction.rollEntries ?? []).map((entry) => ({
                variant: entry.variant ?? null,
                rollCount: entry.rollCount ?? 1,
                kilograms: entry.kilograms ?? null,
              }))}
              fallbackTotalRolls={maizenaProduction.maizenaRoll}
              fallbackTotalKg={maizenaProduction.maizenaRollKilograms ?? null}
            />

            <MachineCountersTable
              title="Counter Mesin Terpakai"
              rows={
                maizenaProduction.machineCounters?.length
                  ? maizenaProduction.machineCounters.map((row) => ({
                      machineNumber: row.machineNumber,
                      counter: row.counter,
                      isError: row.isError,
                    }))
                  : maizenaProduction.machineCounter !== null &&
                      maizenaProduction.machineCounter !== undefined
                    ? [
                        {
                          machineNumber: null,
                          counter: maizenaProduction.machineCounter,
                        },
                      ]
                    : []
              }
            />

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Hasil Produksi</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  {(() => {
                    const visibleProducts = maizenaProduction.selectedProductTypes?.length
                      ? maizenaProduction.products.filter((product) =>
                          maizenaProduction.selectedProductTypes?.includes(
                            product.productType,
                          ),
                        )
                      : maizenaProduction.products;
                    const hasLegacyKg = visibleProducts.some(
                      (product) =>
                        product.kilograms !== null &&
                        product.kilograms !== undefined,
                    );
                    const totalKg = visibleProducts.reduce(
                      (sum, product) => sum + (product.kilograms ?? 0),
                      0,
                    );
                    const totalDus = visibleProducts.reduce(
                      (sum, product) => sum + (product.dus ?? 0),
                      0,
                    );
                    return (
                      <table className="w-full text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                          <tr>
                            <th className="px-3.5 py-2.5 text-left font-semibold">
                              Jenis produk
                            </th>
                            {hasLegacyKg && (
                              <th className="px-3.5 py-2.5 text-right font-semibold">
                                Qty (kg)
                              </th>
                            )}
                            <th className="px-3.5 py-2.5 text-right font-semibold">
                              Qty (dus)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {visibleProducts.map((product) => (
                            <tr key={product.productType}>
                              <td className="px-3.5 py-2.5 text-slate-800">
                                {product.productType}
                              </td>
                              {hasLegacyKg && (
                                <td className="tabular px-3.5 py-2.5 text-right">
                                  {product.kilograms?.toLocaleString("id-ID") ??
                                    "—"}
                                </td>
                              )}
                              <td className="tabular px-3.5 py-2.5 text-right">
                                {product.dus?.toLocaleString("id-ID") ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        {visibleProducts.length > 0 && (
                          <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                            <tr>
                              <td className="px-3.5 py-2.5">Total</td>
                              {hasLegacyKg && (
                                <td className="tabular px-3.5 py-2.5 text-right">
                                  {formatIdNumber(totalKg)}
                                </td>
                              )}
                              <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                                {totalDus.toLocaleString("id-ID")}
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    );
                  })()}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Bahan baku
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (kg)
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (karung)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {maizenaProduction.rawMaterials.map((material) => (
                        <tr key={material.materialType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {material.materialType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.kilograms?.toLocaleString("id-ID") ?? "—"}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.sacks?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {maizenaProduction.rawMaterials.length > 0 && (
                      <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                        <tr>
                          <td className="px-3.5 py-2.5">Total</td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {formatIdNumber(
                              maizenaProduction.rawMaterials.reduce(
                                (sum, material) =>
                                  sum + (material.kilograms ?? 0),
                                0,
                              ),
                            )}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                            {maizenaProduction.rawMaterials
                              .reduce(
                                (sum, material) => sum + (material.sacks ?? 0),
                                0,
                              )
                              .toLocaleString("id-ID")}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Sagu Production */}
        {saguProduction && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Data Produksi Tepung Sagu
              </h3>
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {saguProduction.operatorNames.join(", ") || "—"}
                  </dd>
                </div>
                {saguProduction.technicianNames.length > 0 && (
                  <div>
                    <dt className="text-xs text-slate-500">Teknisi</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {saguProduction.technicianNames.join(", ")}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-slate-500">Staf produksi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {saguProduction.productionStaffNames.join(", ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Penanggung jawab</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {saguProduction.responsibleName || "—"}
                  </dd>
                </div>
              </dl>
            </section>

            <RollEntriesTable
              title="Pencatatan Roll Tepung Sagu"
              rows={
                saguProduction.rollEntries?.length
                  ? saguProduction.rollEntries.map((entry) => ({
                      variant: entry.variant
                        ? entry.variant.replace(/^Sagu Merpati /, "")
                        : null,
                      rollCount: entry.rollCount ?? 1,
                      kilograms: entry.kilograms ?? null,
                    }))
                  : saguProduction.rollCounts.map((count, index) => ({
                      rollCount: count,
                      kilograms: saguProduction.rollWeightsKg?.[index] ?? null,
                    }))
              }
            />

            <MachineCountersTable
              title="Counter Mesin Terpakai"
              rows={saguProduction.machineCounters.map((row) => ({
                machineNumber: row.machineNumber,
                counter: row.counter,
                isError: row.isError,
              }))}
            />

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Hasil Produksi</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Jenis produk
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (dus)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {saguProduction.products.map((product) => (
                        <tr key={product.productType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {product.productType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {product.dus?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {saguProduction.products.length > 0 && (
                      <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                        <tr>
                          <td className="px-3.5 py-2.5">Total</td>
                          <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                            {saguProduction.products
                              .reduce(
                                (sum, product) => sum + (product.dus ?? 0),
                                0,
                              )
                              .toLocaleString("id-ID")}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Bahan baku
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (kg)
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (karung)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {saguProduction.rawMaterials.map((material) => (
                        <tr key={material.materialType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {material.materialType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.kilograms?.toLocaleString("id-ID") ?? "—"}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.sacks?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {saguProduction.rawMaterials.length > 0 && (
                      <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                        <tr>
                          <td className="px-3.5 py-2.5">Total</td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {formatIdNumber(
                              saguProduction.rawMaterials.reduce(
                                (sum, material) =>
                                  sum + (material.kilograms ?? 0),
                                0,
                              ),
                            )}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                            {saguProduction.rawMaterials
                              .reduce(
                                (sum, material) => sum + (material.sacks ?? 0),
                                0,
                              )
                              .toLocaleString("id-ID")}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Cinnamon Production */}
        {cinnamonProduction && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Data Produksi Kayu Manis
              </h3>
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {cinnamonProduction.operatorNames.join(", ") || "—"}
                  </dd>
                </div>
                {cinnamonProduction.technicianNames.length > 0 && (
                  <div>
                    <dt className="text-xs text-slate-500">Teknisi</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {cinnamonProduction.technicianNames.join(", ")}
                    </dd>
                  </div>
                )}
                <div>
                  <dt className="text-xs text-slate-500">Staf produksi</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {cinnamonProduction.productionStaffNames.join(", ") || "—"}
                  </dd>
                </div>
                {cinnamonProduction.responsibleName && (
                  <div>
                    <dt className="text-xs text-slate-500">Penanggung jawab</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {cinnamonProduction.responsibleName}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            <RollEntriesTable
              title="Pencatatan Roll Kayu Manis"
              rows={cinnamonProduction.rollCounts.map((count, index) => ({
                rollCount: count,
                kilograms: cinnamonProduction.rollWeightsKg?.[index] ?? null,
              }))}
            />

            <MachineCountersTable
              title="Counter Mesin Terpakai"
              rows={cinnamonProduction.machineCounters.map((row) => ({
                machineNumber: row.machineNumber,
                counter: row.counter,
                isError: row.isError,
              }))}
            />

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Hasil Produksi</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Merk / Jenis produk
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (dus)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cinnamonProduction.products.map((product) => (
                        <tr key={product.productType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {product.productType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {product.dus?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {cinnamonProduction.products.length > 0 && (
                      <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                        <tr>
                          <td className="px-3.5 py-2.5">Total</td>
                          <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                            {cinnamonProduction.products
                              .reduce(
                                (sum, product) => sum + (product.dus ?? 0),
                                0,
                              )
                              .toLocaleString("id-ID")}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Bahan baku
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (kg)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {cinnamonProduction.rawMaterials.map((material) => (
                        <tr key={material.materialType}>
                          <td className="px-3.5 py-2.5 text-slate-800">
                            {material.materialType}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {material.kilograms?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {cinnamonProduction.rawMaterials.length > 0 && (
                      <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                        <tr>
                          <td className="px-3.5 py-2.5">Total</td>
                          <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                            {formatIdNumber(
                              cinnamonProduction.rawMaterials.reduce(
                                (sum, material) =>
                                  sum + (material.kilograms ?? 0),
                                0,
                              ),
                            )}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tapioca Production */}
        {tapiocaProduction && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                Data Produksi Tepung Tapioka
              </h3>
              <dl className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                {tapiocaProduction.selectedProductTypes?.length ? (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <dt className="text-xs text-slate-500">Varian produksi</dt>
                    <dd className="mt-1 flex flex-wrap gap-1.5">
                      {tapiocaProduction.selectedProductTypes.map((variant) => (
                        <span
                          key={variant}
                          className="rounded-md border border-brand-200 bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-800"
                        >
                          {variant}
                        </span>
                      ))}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-xs text-slate-500">Operator mesin</dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {tapiocaProduction.operatorNames.join(", ") || "—"}
                  </dd>
                </div>
                {tapiocaProduction.technicianNames.length > 0 && (
                  <div>
                    <dt className="text-xs text-slate-500">Teknisi</dt>
                    <dd className="mt-1 font-medium text-slate-900">
                      {tapiocaProduction.technicianNames.join(", ")}
                    </dd>
                  </div>
                )}
                {tapiocaProduction.conveyorCounter !== null &&
                  tapiocaProduction.conveyorCounter !== undefined && (
                    <div>
                      <dt className="text-xs text-slate-500">Counter conveyor</dt>
                      <dd className="tabular mt-1 font-medium text-slate-900">
                        {tapiocaProduction.conveyorCounter.toLocaleString("id-ID")}
                        {tapiocaProduction.conveyorCounterEntries &&
                          tapiocaProduction.conveyorCounterEntries.length > 1 && (
                            <p className="mt-0.5 text-[11px] font-normal text-slate-500">
                              {tapiocaProduction.conveyorCounterEntries
                                .map(
                                  (entry, i) =>
                                    `#${i + 1}: ${entry.counter?.toLocaleString("id-ID") ?? "—"}`,
                                )
                                .join(" · ")}
                            </p>
                          )}
                      </dd>
                    </div>
                  )}
                {tapiocaProduction.counterDifference !== null &&
                  tapiocaProduction.counterDifference !== undefined && (
                    <div>
                      <dt className="text-xs text-slate-500">Selisih counter</dt>
                      <dd className="tabular mt-1 font-medium text-slate-900">
                        {tapiocaProduction.counterDifference.toLocaleString(
                          "id-ID",
                        )}
                      </dd>
                    </div>
                  )}
              </dl>
            </section>

            <RollEntriesTable
              title="Pencatatan Plastik Roll"
              rows={(tapiocaProduction.plasticRollEntries ?? []).map((entry) => ({
                rollType: entry.rollType ?? null,
                variant: entry.variant ?? null,
                rollCount: entry.rollCount ?? 1,
                kilograms: entry.kilograms ?? null,
              }))}
              fallbackTotalRolls={tapiocaProduction.plasticRollCount ?? null}
              fallbackTotalKg={tapiocaProduction.plasticRollKilograms ?? null}
            />

            <div className="grid gap-4 lg:grid-cols-2">
              <MachineCountersTable
                title="Counter Mesin per Varian"
                showVariant
                rows={tapiocaProduction.machineCounters.map((row) => ({
                  variant: row.productType,
                  machineNumber: row.machineNumber,
                  counter: row.counter,
                  isError: row.isError,
                }))}
              />

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Staf Produksi dan Tugas
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Nama</th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Tugas</th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Warna</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tapiocaProduction.staffAssignments.map((row, index) => (
                        <tr key={`${row.name}-${row.task}-${index}`}>
                          <td className="px-3.5 py-2">{row.name || "—"}</td>
                          <td className="px-3.5 py-2">
                            {tapiocaStaffTaskOptions.find(
                              (option) => option.value === row.task,
                            )?.label ?? row.task}
                          </td>
                          <td className="px-3.5 py-2">
                            {row.task === "packing"
                              ? row.sewingMachineNumber === null
                                ? "—"
                                : `MJ${row.sewingMachineNumber}`
                              : row.task === "tumpah" && row.machineNumber !== null
                                ? `M${row.machineNumber}`
                                : "—"}
                          </td>
                          <td className="px-3.5 py-2">{row.color || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Waste Daun Bekas dan PE per Mesin
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">Mesin</th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Daun bekas (kg)
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Waste PE (lbr)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tapiocaProduction.wasteRecords.map((row, index) => (
                        <tr key={`${row.machineNumber}-${index}`}>
                          <td className="px-3.5 py-2">
                            {row.machineNumber === null ? "—" : `M${row.machineNumber}`}
                          </td>
                          <td className="tabular px-3.5 py-2 text-right">
                            {row.usedLeavesKg?.toLocaleString("id-ID") ?? "—"}
                          </td>
                          <td className="tabular px-3.5 py-2 text-right">
                            {row.peSheets?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {tapiocaProduction.wasteRecords.length > 0 && (
                      <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                        <tr>
                          <td className="px-3.5 py-2.5">Total</td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {formatIdNumber(
                              tapiocaProduction.wasteRecords.reduce(
                                (sum, row) => sum + (row.usedLeavesKg ?? 0),
                                0,
                              ),
                            )}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right">
                            {tapiocaProduction.wasteRecords
                              .reduce((sum, row) => sum + (row.peSheets ?? 0), 0)
                              .toLocaleString("id-ID")}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Total Waste Laporan
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="w-12 px-3 py-2.5 text-center font-semibold">
                          No
                        </th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Jenis Waste
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Jumlah
                        </th>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Satuan
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {[
                        {
                          label: "Reject",
                          value: tapiocaProduction.wasteTotals.rejectSheets,
                          unit: "lembar",
                        },
                        {
                          label: "Waste PE",
                          value: tapiocaProduction.wasteTotals.wastePeKg,
                          unit: "kg",
                        },
                        {
                          label: "Waste cover roll",
                          value: tapiocaProduction.wasteTotals.wasteCoverRollKg,
                          unit: "kg",
                        },
                        {
                          label: "Waste kardus roll",
                          value:
                            tapiocaProduction.wasteTotals.wasteCardboardRollKg,
                          unit: "kg",
                        },
                        {
                          label: "Total daun bekas",
                          value: tapiocaProduction.wasteRecords.some(
                            (row) =>
                              row.usedLeavesKg !== null &&
                              row.usedLeavesKg !== undefined,
                          )
                            ? tapiocaProduction.wasteRecords.reduce(
                                (sum, row) => sum + (row.usedLeavesKg ?? 0),
                                0,
                              )
                            : null,
                          unit: "kg",
                        },
                      ].map((item, index) => (
                        <tr key={item.label} className="hover:bg-slate-50/70">
                          <td className="tabular px-3 py-2 text-center text-xs text-slate-500">
                            {index + 1}
                          </td>
                          <td className="px-3.5 py-2 font-medium text-slate-800">
                            {item.label}
                          </td>
                          <td className="tabular px-3.5 py-2 text-right font-semibold text-slate-900">
                            {formatIdNumber(item.value)}
                          </td>
                          <td className="px-3.5 py-2 text-slate-500">
                            {item.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Hasil Produksi</h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Varian produk
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (zak)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tapiocaProduction.products.map((row) => (
                        <tr key={row.productType}>
                          <td className="px-3.5 py-2">{row.productType}</td>
                          <td className="tabular px-3.5 py-2 text-right font-medium">
                            {row.sacks?.toLocaleString("id-ID") ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {tapiocaProduction.products.length > 0 && (
                      <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                        <tr>
                          <td className="px-3.5 py-2.5">Total</td>
                          <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                            {tapiocaProduction.products
                              .reduce((sum, row) => sum + (row.sacks ?? 0), 0)
                              .toLocaleString("id-ID")}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>

                {tapiocaProduction.kanjiReworkProducts?.some(
                  (row) => row.totalResult !== null && row.totalResult !== undefined,
                ) && (
                  <div className="space-y-2 pt-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Total Hasil Kanji Perbaikan
                    </h3>
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="w-full text-sm">
                        <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                          <tr>
                            <th className="px-3.5 py-2.5 text-left font-semibold">
                              Varian produk
                            </th>
                            <th className="px-3.5 py-2.5 text-right font-semibold">
                              Total hasil (zak)
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {tapiocaProduction.kanjiReworkProducts.map((row) => (
                            <tr key={row.productType}>
                              <td className="px-3.5 py-2">{row.productType}</td>
                              <td className="tabular px-3.5 py-2 text-right font-medium">
                                {row.totalResult?.toLocaleString("id-ID") ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                          <tr>
                            <td className="px-3.5 py-2.5">Total</td>
                            <td className="tabular px-3.5 py-2.5 text-right text-emerald-800">
                              {tapiocaProduction.kanjiReworkProducts
                                .reduce(
                                  (sum, row) => sum + (row.totalResult ?? 0),
                                  0,
                                )
                                .toLocaleString("id-ID")}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  Bahan Baku Terpakai
                </h3>
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                      <tr>
                        {tapiocaProduction.rawMaterialsByVariant?.length ? (
                          <th className="px-3.5 py-2.5 text-left font-semibold">
                            Varian
                          </th>
                        ) : null}
                        <th className="px-3.5 py-2.5 text-left font-semibold">
                          Bahan baku
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (kg)
                        </th>
                        <th className="px-3.5 py-2.5 text-right font-semibold">
                          Qty (karung)
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {tapiocaProduction.rawMaterialsByVariant?.length ? (
                        <>
                          {tapiocaProduction.rawMaterialsByVariant.flatMap(
                            (variantEntry) =>
                              variantEntry.materials
                                .filter(
                                  (m) => m.kilograms !== null || m.sacks !== null,
                                )
                                .map((row) => (
                                  <tr
                                    key={`${variantEntry.productType}-${row.materialType}`}
                                  >
                                    <td className="px-3.5 py-2 font-medium text-slate-700">
                                      {variantEntry.productType.replace(
                                        "Tepung Tapioka ",
                                        "Tapioka ",
                                      )}
                                    </td>
                                    <td className="px-3.5 py-2">
                                      {row.materialType}
                                    </td>
                                    <td className="tabular px-3.5 py-2 text-right">
                                      {row.kilograms?.toLocaleString("id-ID") ??
                                        "—"}
                                    </td>
                                    <td className="tabular px-3.5 py-2 text-right">
                                      {row.sacks?.toLocaleString("id-ID") ?? "—"}
                                    </td>
                                  </tr>
                                )),
                          )}
                          {tapiocaProduction.rawMaterials.map((row) => (
                            <tr
                              key={`total-${row.materialType}`}
                              className="bg-slate-50/80 font-semibold"
                            >
                              <td className="px-3.5 py-2 text-slate-700">
                                Total
                              </td>
                              <td className="px-3.5 py-2">{row.materialType}</td>
                              <td className="tabular px-3.5 py-2 text-right">
                                {row.kilograms?.toLocaleString("id-ID") ?? "—"}
                              </td>
                              <td className="tabular px-3.5 py-2 text-right">
                                {row.sacks?.toLocaleString("id-ID") ?? "—"}
                              </td>
                            </tr>
                          ))}
                        </>
                      ) : (
                        tapiocaProduction.rawMaterials.map((row) => (
                          <tr key={row.materialType}>
                            <td className="px-3.5 py-2">{row.materialType}</td>
                            <td className="tabular px-3.5 py-2 text-right">
                              {row.kilograms?.toLocaleString("id-ID") ?? "—"}
                            </td>
                            <td className="tabular px-3.5 py-2 text-right">
                              {row.sacks?.toLocaleString("id-ID") ?? "—"}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Production Material Usage */}
        {productionMaterialUsage && (
          <ProductionMaterialUsagePreview
            key={report.id}
            usage={productionMaterialUsage}
          />
        )}

        {/* Production Weighing */}
        {productionWeighing && (
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Timbangan Hasil Produksi (zak per palet)
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-600">
                  <tr>
                    <th className="px-3.5 py-2.5 font-semibold">Nama produk</th>
                    <th className="px-3.5 py-2.5 font-semibold">Palet</th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Timbangan (zak)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {productionWeighing.products.map((product) =>
                    product.palletRecords.length ? (
                      product.palletRecords.map((record, index) => (
                        <tr key={`${product.productType}-${record.palletLabel}`}>
                          {index === 0 && (
                            <th
                              rowSpan={product.palletRecords.length}
                              className="px-3.5 py-2.5 text-left align-top font-medium text-slate-800"
                            >
                              {product.productType}
                            </th>
                          )}
                          <td className="px-3.5 py-2.5 text-slate-600">
                            {record.palletLabel}
                          </td>
                          <td className="tabular px-3.5 py-2.5 text-right font-medium text-slate-900">
                            {record.quantityZak.toLocaleString("id-ID")}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr key={product.productType}>
                        <th className="px-3.5 py-2.5 text-left font-medium text-slate-800">
                          {product.productType}
                        </th>
                        <td className="px-3.5 py-2.5 text-slate-400">—</td>
                        <td className="px-3.5 py-2.5 text-right text-slate-400">—</td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>

            {productionWeighing.products.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-slate-50/60">
                <table className="w-full min-w-[440px] text-sm">
                  <thead className="border-b border-slate-200 bg-slate-100/80 text-xs text-slate-600">
                    <tr>
                      <th className="px-3.5 py-2 text-left font-semibold">
                        Ringkasan per Produk
                      </th>
                      <th className="px-3.5 py-2 text-right font-semibold">
                        Jumlah Palet
                      </th>
                      <th className="px-3.5 py-2 text-right font-semibold">
                        Total Timbangan (zak)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {productionWeighing.products.map((product) => {
                      const productTotal = product.palletRecords.reduce(
                        (sum, record) => sum + record.quantityZak,
                        0,
                      );
                      return (
                        <tr
                          key={`summary-${product.productType}`}
                          className="hover:bg-slate-50/70"
                        >
                          <td className="px-3.5 py-2 font-medium text-slate-800">
                            {product.productType}
                          </td>
                          <td className="tabular px-3.5 py-2 text-right text-slate-700">
                            {product.palletRecords.length.toLocaleString(
                              "id-ID",
                            )}{" "}
                            palet
                          </td>
                          <td className="tabular px-3.5 py-2 text-right font-semibold text-slate-900">
                            {productTotal.toLocaleString("id-ID")} zak
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t border-slate-200 bg-emerald-50/95 font-semibold text-emerald-900">
                    <tr>
                      <td className="px-3.5 py-2.5 text-left">
                        Total Keseluruhan
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {productionWeighing.products
                          .reduce(
                            (sum, product) =>
                              sum + product.palletRecords.length,
                            0,
                          )
                          .toLocaleString("id-ID")}{" "}
                        palet
                      </td>
                      <td className="tabular px-3.5 py-2.5 text-right">
                        {productionWeighing.products
                          .reduce(
                            (total, product) =>
                              total +
                              product.palletRecords.reduce(
                                (sum, record) => sum + record.quantityZak,
                                0,
                              ),
                            0,
                          )
                          .toLocaleString("id-ID")}{" "}
                        zak
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Waste Material */}
        {"materials" in report && (
          <section className="space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900">
              Daftar Plastik/Kardus Bekas
            </h3>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full min-w-[440px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th className="w-12 px-3 py-2.5 text-center font-semibold">
                      No
                    </th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Nama Barang
                    </th>
                    <th className="px-3.5 py-2.5 text-right font-semibold">
                      Jumlah
                    </th>
                    <th className="px-3.5 py-2.5 text-left font-semibold">
                      Satuan
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {(report.materials ?? []).length > 0 ? (
                    (report.materials ?? []).map((material, index) => (
                      <tr
                        key={`${material.itemName}-${index}`}
                        className="hover:bg-slate-50/70"
                      >
                        <td className="tabular px-3 py-2.5 text-center text-xs text-slate-500">
                          {index + 1}
                        </td>
                        <td className="px-3.5 py-2.5 font-medium text-slate-800">
                          {material.itemName}
                        </td>
                        <td className="tabular px-3.5 py-2.5 text-right font-semibold text-slate-900">
                          {formatIdNumber(material.quantity)}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-600">
                          {material.quantityUnit}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3.5 py-4 text-center text-xs text-slate-400"
                      >
                        Belum ada daftar barang bekas.
                      </td>
                    </tr>
                  )}
                </tbody>
                {(report.materials ?? []).length > 0 && (
                  <tfoot className="border-t border-slate-200 bg-slate-50/90 font-semibold text-slate-800">
                    <tr>
                      <td colSpan={2} className="px-3.5 py-2.5">
                        Total ({(report.materials ?? []).length} item)
                      </td>
                      <td
                        colSpan={2}
                        className="tabular px-3.5 py-2.5 text-right text-emerald-800"
                      >
                        {Array.from(
                          (report.materials ?? []).reduce((map, item) => {
                            const unit = item.quantityUnit.trim() || "unit";
                            map.set(unit, (map.get(unit) ?? 0) + item.quantity);
                            return map;
                          }, new Map<string, number>()),
                        )
                          .map(
                            ([unit, total]) =>
                              `${formatIdNumber(total)} ${unit}`,
                          )
                          .join(" · ")}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
