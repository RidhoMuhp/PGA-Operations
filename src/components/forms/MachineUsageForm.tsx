"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { getLocalDateString } from "@/data/mockOperations";
import { getReporterNameForRole } from "@/lib/authRoles";
import type { OperationsReport } from "@/types/operations";
import {
  threadColors,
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
} from "@/components/ui";

type MachineValues = {
  color: ThreadColor | "";
  openingStock: string;
  added: string;
  used: string;
};

export interface MachineUsageFormData {
  reportDate: string;
  submittedBy: string;
  status: "draft" | "submitted";
  machineUsage: ThreadUsageInput[];
}

const machineNumbers = Array.from({ length: 11 }, (_, index) => index + 1);

function machineRemaining(machine: MachineValues): number {
  return (
    (Number(machine.openingStock) || 0) +
    (Number(machine.added) || 0) -
    (Number(machine.used) || 0)
  );
}

function machineHasStock(machine: MachineValues): boolean {
  return (
    Number(machine.openingStock) > 0 ||
    Number(machine.added) > 0 ||
    Number(machine.used) > 0
  );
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
  const [reportDate, setReportDate] = useState(
    () => initialReport?.reportDate ?? getLocalDateString(),
  );
  const submittedBy = initialReport?.submittedBy ?? getReporterNameForRole(role);
  const [machines, setMachines] = useState<MachineValues[]>(() =>
    machineNumbers.map((machineNumber) => {
      const threadUsage = initialReport?.machineUsage?.find(
        (usage) => usage.machine === machineNumber,
      );
      const bagUsage = initialReport?.bagUsage?.find(
        (usage) => usage.machine === machineNumber,
      );
      return {
        color: threadUsage?.color ?? "",
        openingStock: String(
          threadUsage?.openingStock ?? bagUsage?.openingStock ?? 0,
        ),
        added: String(threadUsage?.added ?? bagUsage?.added ?? 0),
        used: String(threadUsage?.used ?? bagUsage?.used ?? 0),
      };
    }),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const totals = machines.reduce(
    (summary, machine) => {
      const openingStock = Number(machine.openingStock) || 0;
      const added = Number(machine.added) || 0;
      const used = Number(machine.used) || 0;
      return {
        openingStock: summary.openingStock + openingStock,
        added: summary.added + added,
        used: summary.used + used,
        remaining: summary.remaining + openingStock + added - used,
      };
    },
    { openingStock: 0, added: 0, used: 0, remaining: 0 },
  );

  const updateMachine = (
    index: number,
    field: keyof MachineValues,
    value: string,
  ) => {
    setMachines((current) =>
      current.map((machine, machineIndex) =>
        machineIndex === index ? { ...machine, [field]: value } : machine,
      ),
    );
  };

  const submit = async (status: MachineUsageFormData["status"]) => {
    if (!reportDate) {
      setError("Tanggal laporan wajib diisi.");
      return;
    }

    const invalidMachineIndex = machines.findIndex((machine) =>
      [machine.openingStock, machine.added, machine.used].some((value) => {
        const quantity = Number(value);
        return !Number.isInteger(quantity) || quantity < 0;
      }),
    );
    if (invalidMachineIndex !== -1) {
      setError(
        `Stok mesin M${invalidMachineIndex + 1} harus berupa bilangan bulat nol atau lebih.`,
      );
      return;
    }

    const missingColorMachines = showColors
      ? machines
          .map((machine, index) =>
            machineHasStock(machine) && !machine.color ? `M${index + 1}` : "",
          )
          .filter(Boolean)
      : [];
    if (missingColorMachines.length) {
      setError(
        `Pilih warna benang untuk mesin ${missingColorMachines.join(", ")}.`,
      );
      return;
    }

    const machineUsage: ThreadUsageInput[] = [];
    for (const [index, machine] of machines.entries()) {
      const color = showColors
        ? threadColors.find((allowedColor) => allowedColor === machine.color)
        : undefined;
      if (showColors && machineHasStock(machine) && !color) {
        setError(`Pilih warna benang untuk mesin M${index + 1}.`);
        return;
      }

      const openingStock = Number(machine.openingStock);
      const added = Number(machine.added);
      const used = Number(machine.used);

      machineUsage.push({
        machine: machineNumbers[index],
        ...(color ? { color } : {}),
        openingStock,
        added,
        used,
        remaining: openingStock + added - used,
      });
    }

    const overusedMachine = machineUsage.find((machine) => machine.remaining < 0);
    if (overusedMachine) {
      setError(
        `Jumlah terpakai mesin M${overusedMachine.machine} melebihi stok awal dan tambahan.`,
      );
      return;
    }

    setError("");
    setSaving(true);
    try {
      await onSave({ reportDate, submittedBy, status, machineUsage });
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Laporan gagal disimpan. Silakan coba kembali.",
      );
    } finally {
      setSaving(false);
    }
  };

  const itemNameLabel = itemName[0].toUpperCase() + itemName.slice(1);

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {error && <Alert tone="danger">{error}</Alert>}

      <Card>
        <CardHeader
          title={
            initialReport ? "Edit Informasi Laporan" : "Informasi Laporan"
          }
          description="Pilih tanggal pencatatan. Pelapor diisi otomatis berdasarkan akun yang sedang login."
        />
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FieldLabel label="Tanggal laporan" required>
            <input
              type="date"
              required
              value={reportDate}
              onChange={(event) => setReportDate(event.target.value)}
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader
          title={`Catatan Pemakaian ${itemNameLabel}`}
          description={`${
            showColors
              ? "Warna wajib dipilih untuk mesin yang memiliki stok. "
              : ""
          }Sisa ${itemName} dihitung otomatis dari stok awal + tambahan − terpakai.`}
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1160px] border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="sticky left-0 z-10 min-w-36 bg-slate-50 px-4 py-3 text-left">
                  Keterangan
                </th>
                {machineNumbers.map((machine) => (
                  <th key={machine} className="min-w-24 px-2.5 py-3 text-center">
                    M{machine}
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
                    <td key={index} className="px-2 py-2">
                      <select
                        required={machineHasStock(machine)}
                        value={machine.color}
                        onChange={(event) => {
                          const color = threadColors.find(
                            (item) => item === event.target.value,
                          );
                          updateMachine(index, "color", color ?? "");
                        }}
                        aria-label={`Warna benang M${machineNumbers[index]}`}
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
                  ["Terpakai", "used"],
                ] as const
              ).map(([label, field]) => (
                <tr key={field}>
                  <th className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-medium text-slate-700">
                    {label}
                  </th>
                  {machines.map((machine, index) => (
                    <td key={index} className="px-2 py-2">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        aria-label={`${label} M${machineNumbers[index]} (${unitLabel})`}
                        value={machine[field]}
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
                  Sisa {itemName}
                </th>
                {machines.map((machine, index) => {
                  const remaining = machineRemaining(machine);
                  return (
                    <td
                      key={index}
                      className={`tabular px-3 py-3 text-center font-semibold ${
                        remaining < 0 ? "text-red-700" : "text-emerald-800"
                      }`}
                    >
                      {remaining.toLocaleString("id-ID")}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid gap-3 border-t border-slate-100 bg-slate-50/60 p-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Total stok awal", totals.openingStock, false],
            ["Total tambahan stok", totals.added, false],
            ["Total terpakai", totals.used, false],
            [`Total sisa ${itemName}`, totals.remaining, true],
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
