"use client";

import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import { getReporterNameForRole } from "@/lib/authRoles";
import { extractApiError } from "@/lib/operationsApiError";
import { useFormDraftAutoSave } from "@/lib/useFormDraftAutoSave";
import DraftAutoSaveBanner from "@/components/operations/DraftAutoSaveBanner";
import type { OperationsReport } from "@/types/operations";
import {
  machineUsageSlots,
  machineUsageVariantOptions,
  threadColors,
  type MachineStockUsage,
  type MachineThreadUsage,
  type MachineUsageSlot,
  type MachineUsageVariant,
  type ThreadColor,
  type ThreadUsageInput,
} from "@/types/threadUsage";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  controlBaseClass,
  controlCompactClass,
  FieldLabel,
  FormErrorAlert,
} from "@/components/ui";

type MachineValues = {
  color: ThreadColor | "";
  openingStock: string;
  added: string;
  remaining: string;
  shortage: string;
  surplus: string;
};

export interface MachineUsageFormData {
  reportDate: string;
  submittedBy: string;
  status: "draft" | "submitted";
  machineUsage: ThreadUsageInput[];
}

const variantGroups: {
  variant: MachineUsageVariant;
  label: string;
  colSpan: number;
  headerClass: string;
}[] = [
  {
    variant: "1 kg",
    label: "Produksi 1 kg",
    colSpan: machineUsageSlots.filter((s) => s.variant === "1 kg").length,
    headerClass: "border-x border-slate-200 bg-brand-50/70 text-brand-900",
  },
  {
    variant: "500 gr",
    label: "Produksi 500 gr",
    colSpan: machineUsageSlots.filter((s) => s.variant === "500 gr").length,
    headerClass: "border-x border-slate-200 bg-amber-50/70 text-amber-900",
  },
  {
    variant: "2 kg",
    label: "Produksi 2 kg",
    colSpan: machineUsageSlots.filter((s) => s.variant === "2 kg").length,
    headerClass: "border-l border-slate-200 bg-violet-50/70 text-violet-900",
  },
];

function formatSlotLabel(slot: MachineUsageSlot): string {
  return `M${slot.machine} (${slot.variant})`;
}

function toBlankIfZero(value: number | null | undefined): string {
  return value && value > 0 ? String(value) : "";
}

function parseNonNegativeInt(value: string): number | undefined {
  const trimmed = value.trim();
  if (!trimmed) return 0;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function findMatchingUsageRow<T extends MachineStockUsage>(
  rows: readonly T[] | undefined,
  slot: MachineUsageSlot,
  slotIndex: number,
): T | undefined {
  if (!rows?.length) return undefined;
  const exact = rows.find(
    (usage) => usage.machine === slot.machine && usage.variant === slot.variant,
  );
  if (exact) return exact;

  // Backward compatibility for legacy reports saved without `variant` (flat M1–M11):
  // map only the first slot occurrence of a machine so M3/M7 are never double-counted.
  const isFirstOccurrence =
    machineUsageSlots.findIndex((candidate) => candidate.machine === slot.machine) ===
    slotIndex;
  if (!isFirstOccurrence) return undefined;
  return rows.find(
    (usage) => usage.machine === slot.machine && usage.variant === undefined,
  );
}

/** Hitung otomatis jumlah terpakai = stok awal + tambahan − kurang + lebih − sisa. */
function machineUsed(machine: MachineValues): number {
  return (
    (Number(machine.openingStock) || 0) +
    (Number(machine.added) || 0) -
    (Number(machine.shortage) || 0) +
    (Number(machine.surplus) || 0) -
    (Number(machine.remaining) || 0)
  );
}

function machineHasStock(machine: MachineValues): boolean {
  return (
    (Number(machine.openingStock) || 0) > 0 ||
    (Number(machine.added) || 0) > 0 ||
    (Number(machine.remaining) || 0) > 0 ||
    machineUsed(machine) > 0 ||
    (Number(machine.shortage) || 0) > 0 ||
    (Number(machine.surplus) || 0) > 0
  );
}

function findPreviousMachineReport(
  reports: OperationsReport[],
  itemName: "benang" | "karung",
  reportDate: string,
): OperationsReport | undefined {
  const slug = itemName === "benang" ? "pemakaian-benang" : "pemakaian-karung";
  return reports
    .filter(
      (report) =>
        report.reportTypeSlug === slug &&
        report.reportDate < reportDate &&
        (itemName === "benang"
          ? Boolean(report.machineUsage?.length)
          : Boolean(report.bagUsage?.length)),
    )
    .sort(
      (a, b) =>
        b.reportDate.localeCompare(a.reportDate) ||
        b.createdAt.localeCompare(a.createdAt),
    )[0];
}

function buildInitialMachines(
  itemName: "benang" | "karung",
  initialReport: OperationsReport | undefined,
  previousReport: OperationsReport | undefined,
): MachineValues[] {
  return machineUsageSlots.map((slot, slotIndex) => {
    if (initialReport) {
      const threadUsage = findMatchingUsageRow<MachineThreadUsage>(
        initialReport.machineUsage,
        slot,
        slotIndex,
      );
      const bagUsage = findMatchingUsageRow<MachineStockUsage>(
        initialReport.bagUsage,
        slot,
        slotIndex,
      );
      const source = threadUsage ?? bagUsage;
      return {
        color: threadUsage?.color ?? "",
        openingStock: toBlankIfZero(source?.openingStock),
        added: toBlankIfZero(source?.added),
        remaining: toBlankIfZero(source?.remaining),
        shortage: toBlankIfZero(source?.shortage),
        surplus: toBlankIfZero(source?.surplus),
      };
    }

    const prevThread = findMatchingUsageRow<MachineThreadUsage>(
      previousReport?.machineUsage,
      slot,
      slotIndex,
    );
    const prevBag = findMatchingUsageRow<MachineStockUsage>(
      previousReport?.bagUsage,
      slot,
      slotIndex,
    );
    return {
      color: itemName === "benang" ? (prevThread?.color ?? "") : "",
      openingStock: toBlankIfZero(prevThread?.remaining ?? prevBag?.remaining),
      added: "",
      remaining: "",
      shortage: "",
      surplus: "",
    };
  });
}

export default function MachineUsageForm({
  onSave,
  itemName,
  unitLabel,
  showColors = false,
  initialReport,
}: {
  onSave: (data: MachineUsageFormData) => Promise<void>;
  itemName: "benang" | "karung";
  unitLabel: "roll/cone" | "karung";
  showColors?: boolean;
  initialReport?: OperationsReport;
}) {
  const { role } = useAuthSession();
  const { data } = useOperations();
  const initialDate = initialReport?.reportDate ?? getLocalDateString();
  const [reportDate, setReportDate] = useState(initialDate);
  const submittedBy = initialReport?.submittedBy ?? getReporterNameForRole(role);
  const previousReport = initialReport
    ? undefined
    : findPreviousMachineReport(data.reports, itemName, reportDate);
  const [machines, setMachines] = useState<MachineValues[]>(() =>
    buildInitialMachines(
      itemName,
      initialReport,
      initialReport
        ? undefined
        : findPreviousMachineReport(data.reports, itemName, initialDate),
    ),
  );
  const inputRefs = useRef(new Map<string, HTMLInputElement>());
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [errorDetails, setErrorDetails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const reportFormError = (message: string, details: string[] = []) => {
    setError(message);
    setErrorDetails(details);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const draftState = useMemo(
    () => ({ reportDate, machines }),
    [machines, reportDate],
  );

  const {
    savedAt: draftSavedAt,
    restored: draftRestored,
    clearDraft,
  } = useFormDraftAutoSave<typeof draftState>({
    storageKey: `machine-usage:${itemName}:${initialReport?.id ?? "new"}`,
    state: draftState,
    dirty,
    onRestore: (draft) => {
      if (typeof draft.reportDate === "string" && draft.reportDate) {
        setReportDate(draft.reportDate);
      }
      if (
        Array.isArray(draft.machines) &&
        draft.machines.length === machineUsageSlots.length
      ) {
        setMachines(
          draft.machines.map((row) => {
            const candidate = row as Partial<MachineValues> & { used?: string };
            const openingStock =
              typeof candidate.openingStock === "string"
                ? candidate.openingStock
                : "";
            const added =
              typeof candidate.added === "string" ? candidate.added : "";
            const remaining =
              typeof candidate.remaining === "string"
                ? candidate.remaining
                : typeof candidate.used === "string" && candidate.used !== ""
                  ? toBlankIfZero(
                      Math.max(
                        0,
                        (Number(openingStock) || 0) +
                          (Number(added) || 0) -
                          (Number(candidate.used) || 0),
                      ),
                    )
                  : "";
            return {
              color:
                typeof candidate.color === "string" &&
                (threadColors as readonly string[]).includes(candidate.color)
                  ? (candidate.color as ThreadColor)
                  : "",
              openingStock,
              added,
              remaining,
              shortage:
                typeof candidate.shortage === "string" ? candidate.shortage : "",
              surplus:
                typeof candidate.surplus === "string" ? candidate.surplus : "",
            };
          }),
        );
      }
    },
  });

  const handleResetLocalDraft = () => {
    clearDraft({ resetBaseline: true });
    setDirty(false);
    setReportDate(initialDate);
    setMachines(
      buildInitialMachines(
        itemName,
        initialReport,
        initialReport
          ? undefined
          : findPreviousMachineReport(data.reports, itemName, initialDate),
      ),
    );
    setError("");
    setErrorDetails([]);
  };

  const handleDateChange = (nextDate: string) => {
    setDirty(true);
    setReportDate(nextDate);
    if (!initialReport) {
      const prev = findPreviousMachineReport(data.reports, itemName, nextDate);
      setMachines(buildInitialMachines(itemName, undefined, prev));
    }
  };

  const fieldOrder = [
    "openingStock",
    "added",
    "shortage",
    "surplus",
    "remaining",
  ] as const;

  const handleCellKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    field: (typeof fieldOrder)[number],
    machineIndex: number,
  ) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const fieldIdx = fieldOrder.indexOf(field);
    const nextField = fieldOrder[fieldIdx + 1];
    if (nextField) {
      const nextEl = inputRefs.current.get(`${nextField}:${machineIndex}`);
      nextEl?.focus();
      nextEl?.select();
    } else if (machineIndex + 1 < machines.length) {
      const nextEl = inputRefs.current.get(`added:${machineIndex + 1}`);
      nextEl?.focus();
      nextEl?.select();
    }
  };

  const totals = machines.reduce(
    (summary, machine) => {
      const openingStock = Number(machine.openingStock) || 0;
      const added = Number(machine.added) || 0;
      const remaining = Number(machine.remaining) || 0;
      const shortage = Number(machine.shortage) || 0;
      const surplus = Number(machine.surplus) || 0;
      const used = openingStock + added - shortage + surplus - remaining;
      return {
        openingStock: summary.openingStock + openingStock,
        added: summary.added + added,
        remaining: summary.remaining + remaining,
        used: summary.used + used,
        shortage: summary.shortage + shortage,
        surplus: summary.surplus + surplus,
      };
    },
    { openingStock: 0, added: 0, remaining: 0, used: 0, shortage: 0, surplus: 0 },
  );

  const updateMachine = (
    index: number,
    field: keyof MachineValues,
    value: string,
  ) => {
    setDirty(true);
    setMachines((current) =>
      current.map((machine, machineIndex) =>
        machineIndex === index ? { ...machine, [field]: value } : machine,
      ),
    );
  };

  const submit = async (status: MachineUsageFormData["status"]) => {
    const issues: string[] = [];
    if (!reportDate) {
      issues.push("Tanggal laporan wajib diisi.");
    }

    const machineUsage: ThreadUsageInput[] = [];
    for (const [index, machine] of machines.entries()) {
      const slot = machineUsageSlots[index];
      const slotLabel = formatSlotLabel(slot);
      const invalidFields: string[] = [];
      if (parseNonNegativeInt(machine.openingStock) === undefined) invalidFields.push("Stok awal");
      if (parseNonNegativeInt(machine.added) === undefined) invalidFields.push("Tambahan");
      if (parseNonNegativeInt(machine.shortage) === undefined) invalidFields.push("Kurang");
      if (parseNonNegativeInt(machine.surplus) === undefined) invalidFields.push("Lebih");
      if (parseNonNegativeInt(machine.remaining) === undefined) invalidFields.push("Sisa");
      if (invalidFields.length > 0) {
        issues.push(
          `Mesin ${slotLabel}: ${invalidFields.join(", ")} harus berupa bilangan bulat 0 atau lebih.`,
        );
        continue;
      }

      const color = showColors
        ? threadColors.find((allowedColor) => allowedColor === machine.color)
        : undefined;
      if (showColors && machineHasStock(machine) && !color) {
        issues.push(
          `Mesin ${slotLabel}: warna benang wajib dipilih karena memiliki data stok.`,
        );
      }

      const openingStock = parseNonNegativeInt(machine.openingStock) ?? 0;
      const added = parseNonNegativeInt(machine.added) ?? 0;
      const remaining = parseNonNegativeInt(machine.remaining) ?? 0;
      const shortage = parseNonNegativeInt(machine.shortage) ?? 0;
      const surplus = parseNonNegativeInt(machine.surplus) ?? 0;
      const used = openingStock + added - shortage + surplus - remaining;

      if (used < 0) {
        issues.push(
          `Mesin ${slotLabel}: sisa ${itemName} (${remaining}) melebihi stok tersedia (${openingStock + added - shortage + surplus}).`,
        );
      }

      machineUsage.push({
        machine: slot.machine,
        variant: slot.variant,
        ...(color ? { color } : {}),
        openingStock,
        added,
        used,
        remaining,
        shortage,
        surplus,
      });
    }

    if (issues.length > 0) {
      reportFormError(
        "Belum dapat disimpan — periksa bagian berikut terlebih dahulu:",
        issues,
      );
      return;
    }

    setError("");
    setErrorDetails([]);
    setSaving(true);
    try {
      await onSave({ reportDate, submittedBy, status, machineUsage });
      clearDraft();
      setDirty(false);
    } catch (saveError) {
      const apiErr = extractApiError(
        saveError,
        "Laporan gagal disimpan. Silakan coba kembali.",
      );
      reportFormError(apiErr.message, apiErr.details);
    } finally {
      setSaving(false);
    }
  };

  const itemNameLabel = itemName[0].toUpperCase() + itemName.slice(1);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <DraftAutoSaveBanner
        savedAt={draftSavedAt}
        restored={draftRestored}
        onResetDraft={handleResetLocalDraft}
      />
      <FormErrorAlert message={error} details={errorDetails} />

      <Card>
        <CardHeader
          title={
            initialReport ? "Edit Informasi Laporan" : "Informasi Laporan"
          }
          description="Pilih tanggal pencatatan. Pelapor diisi otomatis berdasarkan akun yang sedang login."
        />
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Tanggal laporan" required>
              <input
                type="date"
                required
                value={reportDate}
                onChange={(event) => handleDateChange(event.target.value)}
                className={`${controlBaseClass} min-h-10`}
              />
            </FieldLabel>
            <div>
              <span className="block text-[13px] font-medium text-slate-700">
                Pelapor
              </span>
              <div className="mt-1.5 flex min-h-10 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm font-medium text-slate-800">
                <span className="inline-flex min-w-0 items-center gap-2 truncate">
                  <ShieldCheck size={15} className="shrink-0 text-brand-600" aria-hidden="true" />
                  <span className="truncate">{submittedBy}</span>
                </span>
                <span className="shrink-0 text-[11px] font-normal text-slate-500">
                  {initialReport ? "Tercatat" : "Dari akun login"}
                </span>
              </div>
            </div>
          </div>
          {!initialReport && previousReport && (
            <Alert tone="success">
              Stok awal{showColors ? " & warna benang" : ""} otomatis diisi dari sisa laporan tanggal{" "}
              <span className="tabular font-semibold">
                {previousReport.reportDate}
              </span>
              ; tetap dapat dikoreksi manual.
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={`Catatan Pemakaian ${itemNameLabel}`}
          description={`${
            showColors
              ? "Warna wajib dipilih untuk mesin yang memiliki stok. "
              : ""
          }Isi stok awal, tambahan stok, kurang/lebih, dan sisa ${itemName}. Jumlah terpakai dihitung otomatis dari stok awal + tambahan − kurang + lebih − sisa.`}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1160px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider">
                <th
                  rowSpan={2}
                  className="sticky left-0 z-10 min-w-36 border-r border-slate-200 bg-slate-50 px-4 py-3 text-left text-slate-600"
                >
                  Keterangan
                </th>
                {variantGroups.map((group) => (
                  <th
                    key={group.variant}
                    colSpan={group.colSpan}
                    className={`px-2.5 py-2 text-center ${group.headerClass}`}
                  >
                    {group.label}
                  </th>
                ))}
              </tr>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {machineUsageSlots.map((slot) => (
                  <th key={slot.key} className="min-w-24 px-2.5 py-2.5 text-center">
                    M{slot.machine}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {showColors && (
                <tr>
                  <th className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-medium text-slate-700">
                    Warna benang
                  </th>
                  {machines.map((machine, index) => (
                    <td key={machineUsageSlots[index].key} className="px-2 py-2">
                      <select
                        required={machineHasStock(machine)}
                        value={machine.color}
                        onChange={(event) => {
                          const color = threadColors.find(
                            (item) => item === event.target.value,
                          );
                          updateMachine(index, "color", color ?? "");
                        }}
                        aria-label={`Warna benang ${formatSlotLabel(machineUsageSlots[index])}`}
                        className={`${controlCompactClass} min-h-9`}
                      >
                        <option value="">
                          {machineHasStock(machine) ? "Pilih" : "Kosong"}
                        </option>
                        {threadColors.map((color) => (
                          <option key={color} value={color}>
                            {color}
                          </option>
                        ))}
                      </select>
                    </td>
                  ))}
                </tr>
              )}
              {(
                [
                  ["Stok awal", "openingStock"],
                  ["Tambahan stok", "added"],
                  ["Kurang", "shortage"],
                  ["Lebih", "surplus"],
                  [`Sisa ${itemName}`, "remaining"],
                ] as const
              ).map(([label, field]) => (
                <tr key={field}>
                  <th className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-medium text-slate-700">
                    {label}
                  </th>
                  {machines.map((machine, index) => (
                    <td key={machineUsageSlots[index].key} className="px-2 py-2">
                      <input
                        ref={(el) => {
                          const key = `${field}:${index}`;
                          if (el) inputRefs.current.set(key, el);
                          else inputRefs.current.delete(key);
                        }}
                        type="number"
                        min="0"
                        step="1"
                        inputMode="numeric"
                        placeholder=""
                        aria-label={`${label} ${formatSlotLabel(machineUsageSlots[index])} (${unitLabel})`}
                        value={machine[field]}
                        onFocus={(event) => event.currentTarget.select()}
                        onKeyDown={(event) =>
                          handleCellKeyDown(event, field, index)
                        }
                        onChange={(event) =>
                          updateMachine(index, field, event.target.value)
                        }
                        className={`${controlCompactClass} tabular min-h-9 text-center`}
                      />
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="bg-emerald-50/70">
                <th className="sticky left-0 z-10 bg-emerald-50 px-4 py-3 text-left font-semibold text-emerald-900">
                  Terpakai (otomatis)
                </th>
                {machines.map((machine, index) => {
                  const used = machineUsed(machine);
                  return (
                    <td
                      key={machineUsageSlots[index].key}
                      className={`tabular px-3 py-3 text-center font-semibold ${
                        used < 0 ? "text-red-700" : "text-emerald-800"
                      }`}
                    >
                      {used !== 0 ? used.toLocaleString("id-ID") : "—"}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="space-y-3 border-t border-slate-100 bg-slate-50/60 p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {[
              ["Total stok awal", totals.openingStock, false],
              ["Total tambahan stok", totals.added, false],
              ["Total kurang", totals.shortage, false],
              ["Total lebih", totals.surplus, false],
              [`Total sisa ${itemName}`, totals.remaining, false],
              ["Total terpakai", totals.used, true],
            ].map(([label, amount, highlight]) => (
              <div
                key={String(label)}
                className={`rounded-lg border px-4 py-3 ${
                  highlight
                    ? "border-emerald-200 bg-emerald-50"
                    : "border-slate-200 bg-white"
                }`}
              >
                <p
                  className={`text-xs ${
                    highlight ? "font-medium text-emerald-800" : "text-slate-500"
                  }`}
                >
                  {label}
                </p>
                <p
                  className={`tabular mt-1 text-lg font-semibold ${
                    highlight ? "text-emerald-950" : "text-slate-900"
                  }`}
                >
                  {Number(amount).toLocaleString("id-ID")}{" "}
                  <span className="text-xs font-medium text-slate-500">
                    {unitLabel}
                  </span>
                </p>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-600">
              Terpakai per produksi:
            </span>
            {machineUsageVariantOptions.map((variant) => {
              const variantUsed = machines.reduce(
                (sum, m, idx) =>
                  machineUsageSlots[idx].variant === variant
                    ? sum + machineUsed(m)
                    : sum,
                0,
              );
              const variantRemaining = machines.reduce(
                (sum, m, idx) =>
                  machineUsageSlots[idx].variant === variant
                    ? sum + (Number(m.remaining) || 0)
                    : sum,
                0,
              );
              const variantShortage = machines.reduce(
                (sum, m, idx) =>
                  machineUsageSlots[idx].variant === variant
                    ? sum + (Number(m.shortage) || 0)
                    : sum,
                0,
              );
              const variantSurplus = machines.reduce(
                (sum, m, idx) =>
                  machineUsageSlots[idx].variant === variant
                    ? sum + (Number(m.surplus) || 0)
                    : sum,
                0,
              );
              return (
                <span
                  key={variant}
                  className="tabular rounded-md border border-slate-200 bg-white px-2.5 py-1 text-slate-700"
                >
                  <strong className="text-slate-900">Produksi {variant}:</strong>{" "}
                  terpakai {variantUsed.toLocaleString("id-ID")} · sisa{" "}
                  {variantRemaining.toLocaleString("id-ID")}
                  {variantShortage > 0
                    ? ` · kurang ${variantShortage.toLocaleString("id-ID")}`
                    : ""}
                  {variantSurplus > 0
                    ? ` · lebih ${variantSurplus.toLocaleString("id-ID")}`
                    : ""}{" "}
                  {unitLabel}
                </span>
              );
            })}
          </div>
        </div>

        <CardFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            variant="secondary"
            size="md"
            disabled={saving}
            onClick={() => void submit("draft")}
          >
            {saving
              ? "Menyimpan..."
              : initialReport
                ? "Simpan Perubahan sebagai Draft"
                : "Simpan Draft"}
          </Button>
          <Button
            variant="primary"
            size="md"
            disabled={saving}
            onClick={() => void submit("submitted")}
          >
            {saving
              ? "Menyimpan..."
              : initialReport
                ? "Perbarui & Submit"
                : "Submit Laporan"}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
