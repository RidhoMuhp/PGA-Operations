"use client";

import { useState } from "react";
import { useOperations } from "@/components/operations/OperationsProvider";
import { getLocalDateString } from "@/data/mockOperations";
import type { OperationsReport } from "@/types/operations";
import {
  threadColors,
  type ThreadColor,
  type ThreadUsageInput,
} from "@/types/threadUsage";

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
  const { data } = useOperations();
  const [reportDate, setReportDate] = useState(
    () => initialReport?.reportDate ?? getLocalDateString(),
  );
  const [submittedBy, setSubmittedBy] = useState(
    () => initialReport?.submittedBy ?? "",
  );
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
        openingStock: String(threadUsage?.openingStock ?? bagUsage?.openingStock ?? 0),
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
    if (!reportDate || !submittedBy) {
      setError("Tanggal laporan dan pegawai pelapor wajib diisi.");
      return;
    }

    const invalidMachineIndex = machines.findIndex((machine) =>
      [machine.openingStock, machine.added, machine.used].some((value) => {
        const quantity = Number(value);
        return !Number.isInteger(quantity) || quantity < 0;
      }),
    );
    if (invalidMachineIndex !== -1) {
      setError(`Stok mesin M${invalidMachineIndex + 1} harus berupa bilangan bulat nol atau lebih.`);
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
      setError(`Pilih warna benang untuk mesin ${missingColorMachines.join(", ")}.`);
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
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}
      <section className="rounded-xl border border-slate-200 bg-white">
        <div className="border-b px-5 py-4">
          <h2 className="font-bold">{initialReport ? "Edit Informasi Laporan" : "Informasi Laporan"}</h2>
        </div>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Tanggal laporan *
            <input
              type="date"
              required
              value={reportDate}
              onChange={(event) => setReportDate(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5"
            />
          </label>
          <label className="text-sm font-medium">
            Pegawai pelapor *
            <select
              required
              value={submittedBy}
              onChange={(event) => setSubmittedBy(event.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
            >
              <option value="">Pilih pegawai</option>
              {data.employees.map((employee) => (
                <option key={employee.id} value={employee.name}>
                  {employee.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b px-5 py-4">
          <h2 className="font-bold">Catatan Pemakaian {itemNameLabel}</h2>
          <p className="mt-1 text-xs text-slate-500">
            {showColors
              ? "Warna wajib dipilih untuk mesin yang memiliki stok. "
              : ""}
            Sisa {itemName} dihitung dari stok awal + tambahan - terpakai.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px] border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="sticky left-0 z-10 min-w-36 border-b bg-slate-50 px-4 py-3 text-left">
                  Keterangan
                </th>
                {machineNumbers.map((machine) => (
                  <th key={machine} className="min-w-24 border-b px-3 py-3 text-center">
                    M{machine}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {showColors && (
                <tr className="border-b">
                  <th className="sticky left-0 z-10 bg-white px-4 py-3 text-left font-medium text-slate-700">
                    Warna benang
                  </th>
                  {machines.map((machine, index) => (
                    <td key={index} className="px-2 py-2">
                      <select
                        required={machineHasStock(machine)}
                        value={machine.color}
                        onChange={(event) => {
                          const color = threadColors.find((item) => item === event.target.value);
                          updateMachine(index, "color", color ?? "");
                        }}
                        aria-label={`Warna benang M${machineNumbers[index]}`}
                        className="w-full rounded-md border border-slate-300 bg-white px-2 py-2 focus:border-[#2e9e6b] focus:outline-none"
                      >
                        <option value="">
                          {machineHasStock(machine) ? "Pilih warna" : "Tidak ada stok"}
                        </option>
                        {threadColors.map((color) => (
                          <option key={color} value={color}>{color}</option>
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
                <tr key={field} className="border-b last:border-0">
                  <th className="sticky left-0 z-10 bg-white px-4 py-3 text-left font-medium text-slate-700">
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
                        className="w-full rounded-md border border-slate-300 px-2 py-2 text-center focus:border-[#2e9e6b] focus:outline-none"
                      />
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="bg-emerald-50/60">
                <th className="sticky left-0 z-10 bg-emerald-50 px-4 py-3 text-left font-semibold text-slate-800">
                  Sisa {itemName}
                </th>
                {machines.map((machine, index) => {
                  const remaining = machineRemaining(machine);
                  return (
                    <td
                      key={index}
                      className={`px-3 py-3 text-center font-semibold ${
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
        <div className="grid gap-3 border-t bg-slate-50 p-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["Total stok awal", totals.openingStock],
            ["Total tambahan stok", totals.added],
            ["Total terpakai", totals.used],
            [`Total sisa ${itemName}`, totals.remaining],
          ].map(([label, amount]) => (
            <div key={label} className="rounded-lg border border-slate-200 bg-white px-4 py-3">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {Number(amount).toLocaleString("id-ID")} <span className="text-xs font-medium text-slate-500">{unitLabel}</span>
              </p>
            </div>
          ))}
        </div>
        <div className="flex flex-col-reverse gap-3 border-t px-5 py-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit("draft")}
            className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60"
          >
            {saving ? "Menyimpan..." : initialReport ? "Simpan Perubahan sebagai Draft" : "Simpan Draft"}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void submit("submitted")}
            className="rounded-lg bg-[#247f58] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1d6d4b] disabled:opacity-60"
          >
            {saving ? "Menyimpan..." : initialReport ? "Perbarui & Submit" : "Submit Laporan"}
          </button>
        </div>
      </section>
    </div>
  );
}
