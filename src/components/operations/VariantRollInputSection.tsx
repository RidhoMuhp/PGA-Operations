"use client";

import { useState } from "react";
import { CheckCircle2, Plus, Trash2 } from "lucide-react";
import { Button, controlCompactClass, FieldLabel } from "@/components/ui";

export interface VariantRollEntryFormValue {
  variant: string;
  rollCount: string;
  kilograms: string;
}

export interface VariantRollOption {
  value: string;
  label: string;
}

function sumDecimalInputs(values: readonly string[]): number | null {
  let hasAny = false;
  let total = 0;
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0) continue;
    hasAny = true;
    total += num;
  }
  return hasAny ? Math.round(total * 100) / 100 : null;
}

export function countVariantRollEntries(
  entries: readonly VariantRollEntryFormValue[],
): number {
  return entries.reduce((sum, row) => {
    if (row.rollCount.trim() !== "") {
      const parsed = Number(row.rollCount);
      if (Number.isSafeInteger(parsed) && parsed > 0) {
        return sum + parsed;
      }
    }
    if (row.kilograms.trim() !== "") {
      return sum + 1;
    }
    return sum;
  }, 0);
}

export function sumVariantRollKilograms(
  entries: readonly VariantRollEntryFormValue[],
): number | null {
  return sumDecimalInputs(entries.map((row) => row.kilograms));
}

export default function VariantRollInputSection({
  title,
  description,
  variants,
  entries,
  onChange,
  maxRowsPerVariant = 35,
  totalLabel,
}: {
  title: string;
  description: string;
  variants: readonly VariantRollOption[];
  entries: VariantRollEntryFormValue[];
  onChange: (nextEntries: VariantRollEntryFormValue[]) => void;
  maxRowsPerVariant?: number;
  totalLabel: string;
}) {
  const [activeVariant, setActiveVariant] = useState<string>(() => {
    const firstValid = entries.find((row) =>
      variants.some((option) => option.value === row.variant),
    );
    return firstValid?.variant ?? variants[0]?.value ?? "";
  });

  const effectiveVariant = variants.some((v) => v.value === activeVariant)
    ? activeVariant
    : (variants[0]?.value ?? "");
  const activeVariantLabel =
    variants.find((v) => v.value === effectiveVariant)?.label ?? effectiveVariant;

  const maxTotalEntries = maxRowsPerVariant * Math.max(1, variants.length);

  const activeIndices = entries.reduce<number[]>((acc, row, idx) => {
    if (row.variant === effectiveVariant) acc.push(idx);
    return acc;
  }, []);

  const legacyIndices = entries.reduce<number[]>((acc, row, idx) => {
    if (!row.variant || !variants.some((v) => v.value === row.variant)) {
      acc.push(idx);
    }
    return acc;
  }, []);

  const updateActiveRow = (localRowIndex: number, nextKg: string) => {
    const existingGlobalIndex = activeIndices[localRowIndex];
    if (existingGlobalIndex === undefined) {
      if (!nextKg.trim()) return;
      onChange([
        ...entries,
        {
          variant: effectiveVariant,
          rollCount: "",
          kilograms: nextKg,
        },
      ]);
      return;
    }

    const updated = entries
      .map((row, idx) =>
        idx === existingGlobalIndex
          ? {
              ...row,
              kilograms: nextKg,
              ...(nextKg.trim() === "" ? { rollCount: "" } : {}),
            }
          : row,
      )
      .filter((row, idx) => {
        if (idx !== existingGlobalIndex) return true;
        if (activeIndices.length === 1) {
          return row.rollCount.trim() !== "" || row.kilograms.trim() !== "";
        }
        return true;
      });
    onChange(updated);
  };

  const addActiveRow = () => {
    if (
      activeIndices.length >= maxRowsPerVariant ||
      entries.length >= maxTotalEntries
    ) {
      return;
    }
    if (activeIndices.length === 0) {
      onChange([
        ...entries,
        { variant: effectiveVariant, rollCount: "", kilograms: "" },
        { variant: effectiveVariant, rollCount: "", kilograms: "" },
      ]);
      return;
    }
    onChange([
      ...entries,
      { variant: effectiveVariant, rollCount: "", kilograms: "" },
    ]);
  };

  const removeActiveRow = (localRowIndex: number) => {
    const existingGlobalIndex = activeIndices[localRowIndex];
    if (existingGlobalIndex === undefined) return;
    onChange(entries.filter((_, idx) => idx !== existingGlobalIndex));
  };

  const totalRolls = countVariantRollEntries(entries);
  const totalKg = sumVariantRollKilograms(entries);

  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50/40 p-4 sm:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
          <p className="mt-0.5 text-xs text-slate-500">{description}</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          size="xs"
          disabled={
            activeIndices.length >= maxRowsPerVariant ||
            entries.length >= maxTotalEntries
          }
          onClick={addActiveRow}
        >
          <Plus size={13} /> Tambah Roll
        </Button>
      </div>

      {/* Pilihan Varian Roll */}
      {variants.length > 0 && (
        <div className="mt-3">
          <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Varian Roll
          </span>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {variants.map((option) => {
              const isFilled = entries.some(
                (row) =>
                  row.variant === option.value &&
                  (row.rollCount.trim() !== "" || row.kilograms.trim() !== ""),
              );
              const isSelected = effectiveVariant === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setActiveVariant(option.value)}
                  className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    isSelected
                      ? "border-brand-600 bg-brand-600 text-white shadow-2xs"
                      : isFilled
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                        : "border-slate-200 bg-white text-slate-700 hover:border-brand-300 hover:bg-brand-50/50"
                  }`}
                >
                  {isFilled && (
                    <CheckCircle2
                      size={13}
                      className={
                        isSelected ? "text-emerald-200" : "text-emerald-600"
                      }
                      aria-hidden="true"
                    />
                  )}
                  <span>{option.label}</span>
                  {isFilled && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                        isSelected
                          ? "bg-white/20 text-white"
                          : "bg-emerald-200/70 text-emerald-900"
                      }`}
                    >
                      Terisi
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Input Berat Roll (1 input terisi = 1 roll) */}
      <div className="mt-3.5 rounded-lg border border-slate-200 bg-white p-3.5">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-800">
            Input Berat Roll{activeVariantLabel ? ` — ${activeVariantLabel}` : ""}
          </span>
          <span className="tabular text-[11px] text-slate-500">
            {Math.max(1, activeIndices.length)}/{maxRowsPerVariant} baris
          </span>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {(activeIndices.length > 0
            ? activeIndices.map((globalIdx) => entries[globalIdx])
            : [
                {
                  variant: effectiveVariant,
                  rollCount: "",
                  kilograms: "",
                },
              ]
          ).map((row, localIndex, arr) => (
            <div
              key={`${effectiveVariant}-${localIndex}`}
              className="flex items-end gap-1.5"
            >
              <FieldLabel
                label={
                  arr.length > 1
                    ? `Berat roll ${localIndex + 1} (kg)`
                    : "Berat plastik roll (kg)"
                }
                className="flex-1"
              >
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={row.kilograms}
                  onChange={(event) =>
                    updateActiveRow(localIndex, event.target.value)
                  }
                  placeholder="0.00"
                  className={`${controlCompactClass} tabular min-h-9`}
                />
              </FieldLabel>
              <Button
                type="button"
                variant="danger-outline"
                size="xs"
                disabled={activeIndices.length === 0 && !row.kilograms.trim()}
                onClick={() => removeActiveRow(localIndex)}
                className="min-h-9 shrink-0"
                aria-label={`Hapus roll ${activeVariantLabel} baris ${localIndex + 1}`}
              >
                <Trash2 size={13} />
              </Button>
            </div>
          ))}
        </div>
      </div>

      {/* Legacy rows fallback (untuk edit laporan lama tanpa varian) */}
      {legacyIndices.length > 0 && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950">
          <p className="font-semibold">
            Catatan Roll Lama (belum ada varian):
          </p>
          <div className="mt-2 space-y-2">
            {legacyIndices.map((globalIdx) => {
              const row = entries[globalIdx];
              return (
                <div
                  key={globalIdx}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-white px-2.5 py-1.5"
                >
                  <span className="tabular">
                    <strong>{row.rollCount || "1"} roll</strong>
                    {row.kilograms.trim() !== ""
                      ? ` · ${row.kilograms} kg`
                      : ""}
                  </span>
                  <Button
                    type="button"
                    variant="danger-outline"
                    size="xs"
                    onClick={() =>
                      onChange(entries.filter((_, idx) => idx !== globalIdx))
                    }
                  >
                    <Trash2 size={12} /> Hapus
                  </Button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Ringkasan Total & Rincian per Varian */}
      <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">{totalLabel}</span>
          <span className="tabular font-semibold">
            {totalRolls.toLocaleString("id-ID")} roll ·{" "}
            {totalKg !== null ? `${totalKg} kg` : "0 kg"}
          </span>
        </div>
        {variants.some((opt) =>
          entries.some(
            (row) => row.variant === opt.value && row.kilograms.trim() !== "",
          ),
        ) && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {variants.map((opt) => {
              const matching = entries.filter(
                (row) =>
                  row.variant === opt.value && row.kilograms.trim() !== "",
              );
              if (matching.length === 0) return null;
              const varRolls = countVariantRollEntries(matching);
              const varKg = sumVariantRollKilograms(matching);
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setActiveVariant(opt.value)}
                  className="tabular rounded-md border border-emerald-200 bg-white px-2 py-1 text-[11px] font-medium text-emerald-900 hover:border-brand-300"
                >
                  <strong className="text-emerald-800">{opt.label}:</strong>{" "}
                  {varRolls.toLocaleString("id-ID")} roll · {varKg ?? 0} kg
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
