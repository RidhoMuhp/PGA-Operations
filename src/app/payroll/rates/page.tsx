"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  History,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Settings2,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  FieldLabel,
  Modal,
  PageHeader,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import { formatRupiah } from "@/lib/payroll/money";
import {
  payrollRateCategoryMeta,
  payrollSchemeMeta,
  type PayrollActivityRule,
  type PayrollRateCategory,
  type PayrollRateConfig,
  type PayrollRateHistoryEntry,
  type PayrollScheme,
} from "@/types/payroll";
import type { Employee } from "@/types/operations";

type RatesTab =
  | "daily_standard"
  | "daily_machine"
  | "piecework_kanji"
  | "piecework_cinnamon"
  | "rules_history";

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export default function PayrollMasterRatesPage() {
  const [activeTab, setActiveTab] = useState<RatesTab>("daily_standard");
  const [rates, setRates] = useState<PayrollRateConfig[]>([]);
  const [history, setHistory] = useState<PayrollRateHistoryEntry[]>([]);
  const [activityRules, setActivityRules] = useState<PayrollActivityRule[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [search, setSearch] = useState("");

  // Create rate modal state
  const [createOpen, setCreateOpen] = useState(false);
  const [newCategory, setNewCategory] = useState<PayrollRateCategory>("daily_standard");
  const [newCode, setNewCode] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newEmployeeId, setNewEmployeeId] = useState("");
  const [newProductVariant, setNewProductVariant] = useState("");
  const [newRateAmount, setNewRateAmount] = useState("");
  const [newEffectiveFrom, setNewEffectiveFrom] = useState(todayIso());
  const [newReason, setNewReason] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Edit rate modal state
  const [editingRate, setEditingRate] = useState<PayrollRateConfig | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editEffectiveFrom, setEditEffectiveFrom] = useState("");
  const [editEffectiveTo, setEditEffectiveTo] = useState("");
  const [editReason, setEditReason] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/payroll/rates", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal memuat Master Tarif.");
        return;
      }
      setRates(data.rates ?? []);
      setHistory(data.history ?? []);
      setActivityRules(data.activityRules ?? []);
      setEmployees(data.employees ?? []);
    } catch {
      setError("Tidak dapat terhubung ke server.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/payroll/rates", { cache: "no-store" })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled) return;
        if (!ok) {
          setError(data?.error ?? "Gagal memuat Master Tarif.");
        } else {
          setError("");
          setRates(data.rates ?? []);
          setHistory(data.history ?? []);
          setActivityRules(data.activityRules ?? []);
          setEmployees(data.employees ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Tidak dapat terhubung ke server.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function openCreateModal(
    category: PayrollRateCategory,
    prefillEmployee?: Employee,
  ) {
    setNewCategory(category);
    setNewEffectiveFrom(todayIso());
    setNewReason("");
    setNewNotes("");
    if (category === "daily_machine" && prefillEmployee) {
      setNewEmployeeId(prefillEmployee.id);
      setNewCode(`MESIN-${prefillEmployee.id}`);
      setNewLabel(`Harian Mesin — ${prefillEmployee.name}`);
      setNewProductVariant("");
      setNewRateAmount("");
    } else if (category === "daily_standard") {
      setNewEmployeeId("");
      setNewProductVariant("");
      setNewCode("HARIAN-BIASA");
      setNewLabel("Tarif Harian Biasa (Standar)");
      setNewRateAmount("131000");
    } else if (category === "piecework_kanji") {
      setNewEmployeeId("");
      setNewCode("KANJI-");
      setNewLabel("Borongan Kanji ");
      setNewProductVariant("kanji_");
      setNewRateAmount("");
    } else {
      setNewEmployeeId("");
      setNewCode("KAYU-MANIS-DUS");
      setNewLabel("Borongan Kayu Manis");
      setNewProductVariant("cinnamon_dus");
      setNewRateAmount("38400");
    }
    setCreateOpen(true);
  }

  function openEditModal(rate: PayrollRateConfig) {
    setEditingRate(rate);
    setEditLabel(rate.label);
    setEditAmount(String(rate.rateAmount));
    setEditEffectiveFrom(rate.effectiveFrom);
    setEditEffectiveTo(rate.effectiveTo ?? "");
    setEditReason("");
  }

  async function handleCreateRate(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setFeedback("");
    try {
      const unit = payrollRateCategoryMeta[newCategory].defaultUnit;
      const response = await fetch("/api/payroll/rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rateCategory: newCategory,
          code: newCode,
          label: newLabel,
          employeeId: newCategory === "daily_machine" ? newEmployeeId : null,
          productVariant:
            newCategory === "piecework_kanji" ||
            newCategory === "piecework_cinnamon"
              ? newProductVariant
              : newCategory === "daily_standard" && newProductVariant.trim()
                ? newProductVariant.trim().toLowerCase()
                : null,
          unit,
          rateAmount: Number(newRateAmount),
          effectiveFrom: newEffectiveFrom,
          notes: newNotes || null,
          reason: newReason || "Penetapan tarif baru",
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal menyimpan tarif baru.");
        return;
      }
      setCreateOpen(false);
      setFeedback(`Tarif ${data.rate.code} berhasil ditambahkan.`);
      await loadData();
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateRate(event: React.FormEvent) {
    event.preventDefault();
    if (!editingRate) return;
    setSaving(true);
    setError("");
    setFeedback("");
    try {
      const response = await fetch(`/api/payroll/rates/${editingRate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: editLabel,
          rateAmount: Number(editAmount),
          effectiveFrom: editEffectiveFrom,
          effectiveTo: editEffectiveTo || null,
          reason: editReason,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal memperbarui tarif.");
        return;
      }
      setEditingRate(null);
      setFeedback(
        `Tarif ${data.rate.code} berhasil diperbarui. Periode sebelumnya tetap menggunakan snapshot tarif lama.`,
      );
      await loadData();
    } catch {
      setError("Gagal menghubungi server.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleRateActive(rate: PayrollRateConfig) {
    const reason = window.prompt(
      `Masukkan alasan ${rate.isActive ? "menonaktifkan" : "mengaktifkan"} tarif ${rate.code}:`,
      rate.isActive ? "Tarif diganti tarif baru" : "Aktivasi kembali tarif",
    );
    if (!reason || !reason.trim()) return;

    setError("");
    setFeedback("");
    try {
      const response = await fetch(`/api/payroll/rates/${rate.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isActive: !rate.isActive,
          reason: reason.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal mengubah status tarif.");
        return;
      }
      setFeedback(
        `Status tarif ${rate.code} diubah menjadi ${!rate.isActive ? "Aktif" : "Nonaktif"}.`,
      );
      await loadData();
    } catch {
      setError("Gagal menghubungi server.");
    }
  }

  async function handleUpdateActivityRule(
    rule: PayrollActivityRule,
    nextScheme: PayrollScheme,
  ) {
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/payroll/activity-rules", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: rule.id,
          payrollScheme: nextScheme,
          isActive: rule.isActive,
          notes: rule.notes,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data?.error ?? "Gagal mengubah aturan aktivitas.");
        return;
      }
      setFeedback(`Aturan '${rule.label}' diperbarui ke ${payrollSchemeMeta[nextScheme].label}.`);
      await loadData();
    } catch {
      setError("Gagal menghubungi server.");
    }
  }

  const ratesByCategory = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return rates.filter((r) => {
      if (activeTab !== "rules_history" && r.rateCategory !== activeTab) return false;
      if (!kw) return true;
      return (
        r.code.toLowerCase().includes(kw) ||
        r.label.toLowerCase().includes(kw) ||
        (r.employeeId ?? "").toLowerCase().includes(kw) ||
        (r.employeeName ?? "").toLowerCase().includes(kw) ||
        (r.productVariant ?? "").toLowerCase().includes(kw)
      );
    });
  }, [rates, activeTab, search]);

  const activeMachineRateByEmployee = useMemo(() => {
    const map = new Map<string, PayrollRateConfig>();
    for (const r of rates) {
      if (r.rateCategory === "daily_machine" && r.isActive && r.employeeId) {
        if (!map.has(r.employeeId)) {
          map.set(r.employeeId, r);
        }
      }
    }
    return map;
  }, [rates]);

  const employeesWithoutMachineRate = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (activeMachineRateByEmployee.has(emp.id)) return false;
      if (!kw) return true;
      return (
        emp.id.toLowerCase().includes(kw) ||
        emp.name.toLowerCase().includes(kw) ||
        emp.role.toLowerCase().includes(kw)
      );
    });
  }, [employees, activeMachineRateByEmployee, search]);

  const tabs: { id: RatesTab; label: string; count?: number }[] = [
    {
      id: "daily_standard",
      label: "Harian Biasa",
      count: rates.filter((r) => r.rateCategory === "daily_standard" && r.isActive).length,
    },
    {
      id: "daily_machine",
      label: "Harian Mesin (Per Karyawan)",
      count: activeMachineRateByEmployee.size,
    },
    {
      id: "piecework_kanji",
      label: "Borongan Kanji",
      count: rates.filter((r) => r.rateCategory === "piecework_kanji" && r.isActive).length,
    },
    {
      id: "piecework_cinnamon",
      label: "Borongan Kayu Manis",
      count: rates.filter((r) => r.rateCategory === "piecework_cinnamon" && r.isActive).length,
    },
    {
      id: "rules_history",
      label: "Aturan Aktivitas & Riwayat",
      count: history.length,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Master Tarif Penggajian"
        title="Master Tarif & Pemetaan Aktivitas"
        description="Kelola tarif Harian Biasa, tarif Harian Mesin per ID karyawan, serta tarif Borongan Kanji & Kayu Manis. Perubahan tarif tidak mengubah gaji periode sebelumnya."
        backHref="/payroll"
        backLabel="Kembali ke Dashboard Penggajian"
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              onClick={() => void loadData()}
              disabled={loading}
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              Muat Ulang
            </Button>
            {activeTab !== "rules_history" && (
              <Button
                variant="primary"
                size="md"
                onClick={() => openCreateModal(activeTab)}
              >
                <Plus size={15} />
                Tambah Tarif {payrollRateCategoryMeta[activeTab].shortLabel}
              </Button>
            )}
          </>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors ${
                active
                  ? "border-brand-600 bg-brand-600 text-white shadow-xs"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`tabular rounded-full px-2 py-0.5 text-xs font-semibold ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab !== "rules_history" ? (
        <div className="space-y-5">
          <Card>
            <CardHeader
              title={payrollRateCategoryMeta[activeTab].label}
              description={payrollRateCategoryMeta[activeTab].description}
              action={
                <div className="w-64">
                  <SearchInput
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari kode, nama, ID karyawan..."
                  />
                </div>
              }
            />
            <CardContent>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[820px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-3">Kode & Label</th>
                      {activeTab === "daily_machine" && (
                        <th className="px-4 py-3">Karyawan</th>
                      )}
                      {(activeTab === "piecework_kanji" ||
                        activeTab === "piecework_cinnamon") && (
                        <th className="px-4 py-3">Varian Produk</th>
                      )}
                      <th className="px-4 py-3 text-right">Tarif</th>
                      <th className="px-4 py-3">Berlaku Mulai</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Diubah Oleh</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loading ? (
                      <TableLoadingRow colSpan={7} />
                    ) : ratesByCategory.length === 0 ? (
                      <TableEmptyRow
                        colSpan={7}
                        title="Belum ada data tarif pada kategori ini."
                      />
                    ) : (
                      ratesByCategory.map((rate) => (
                        <tr key={rate.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{rate.label}</p>
                            <p className="text-xs text-slate-500">
                              {rate.code}
                              {activeTab === "daily_standard" && rate.productVariant
                                ? ` · varian: ${rate.productVariant}`
                                : ""}
                            </p>
                          </td>
                          {activeTab === "daily_machine" && (
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-900">
                                {rate.employeeName ?? rate.employeeId}
                              </p>
                              <p className="text-xs text-slate-500">
                                {rate.employeeId}
                                {rate.employeeBarcode ? ` · ${rate.employeeBarcode}` : ""}
                              </p>
                            </td>
                          )}
                          {(activeTab === "piecework_kanji" ||
                            activeTab === "piecework_cinnamon") && (
                            <td className="px-4 py-3 font-mono text-xs text-slate-700">
                              {rate.productVariant}
                            </td>
                          )}
                          <td className="tabular px-4 py-3 text-right font-semibold text-slate-900">
                            {formatRupiah(rate.rateAmount)}{" "}
                            <span className="text-xs font-normal text-slate-500">
                              / {rate.unit}
                            </span>
                          </td>
                          <td className="tabular px-4 py-3 text-xs text-slate-700">
                            {rate.effectiveFrom}
                            {rate.effectiveTo ? ` s/d ${rate.effectiveTo}` : " — seterusnya"}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={rate.isActive ? "success" : "neutral"} dot>
                              {rate.isActive ? "Aktif" : "Nonaktif"}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-600">
                            {rate.updatedBy}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => openEditModal(rate)}
                              >
                                <Pencil size={13} />
                                Edit
                              </Button>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => void handleToggleRateActive(rate)}
                              >
                                <Power size={13} />
                                {rate.isActive ? "Nonaktif" : "Aktifkan"}
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {activeTab === "daily_machine" && (
            <Card>
              <CardHeader
                title={`Karyawan Belum Memiliki Tarif Harian Mesin (${employeesWithoutMachineRate.length})`}
                description="Setiap karyawan Harian Mesin memiliki tarif tersendiri berdasarkan ID karyawan. Klik 'Atur Tarif' untuk menetapkan tarif individual."
              />
              <CardContent>
                {employeesWithoutMachineRate.length === 0 ? (
                  <p className="flex items-center gap-2 text-sm text-emerald-700">
                    <CheckCircle2 size={16} />
                    Seluruh karyawan aktif sudah memiliki tarif Harian Mesin.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {employeesWithoutMachineRate.map((emp) => (
                      <div
                        key={emp.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">
                            {emp.name}
                          </p>
                          <p className="truncate text-xs text-slate-500">
                            {emp.id} · {emp.role}
                          </p>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openCreateModal("daily_machine", emp)}
                        >
                          <Plus size={13} />
                          Atur Tarif
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader
              title="Aturan Pemetaan Aktivitas Absensi Produksi → Skema Gaji"
              description="Menentukan bagaimana aktivitas kerja aktual dari Absensi Produksi diklasifikasikan (Harian Biasa, Harian Mesin, Borongan Kanji/Kayu Manis, atau Dikecualikan)."
            />
            <CardContent>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[780px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-3">Aktivitas / Unit Kerja</th>
                      <th className="px-4 py-3">Kriteria Absensi</th>
                      <th className="px-4 py-3">Skema Gaji</th>
                      <th className="px-4 py-3">Diperbarui Oleh</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activityRules.map((rule) => (
                      <tr key={rule.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{rule.label}</p>
                          <p className="text-xs text-slate-500">{rule.ruleCode}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {[
                            rule.terminalId ? `Terminal: ${rule.terminalId}` : null,
                            rule.divisionId ? `Divisi: ${rule.divisionId}` : null,
                            rule.productionTypeId
                              ? `Lini: ${rule.productionTypeId}`
                              : null,
                            rule.attendanceRole ? `Peran: ${rule.attendanceRole}` : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <Settings2 size={14} className="text-slate-400" />
                            <select
                              aria-label={`Skema gaji untuk ${rule.label}`}
                              value={rule.payrollScheme}
                              onChange={(e) =>
                                void handleUpdateActivityRule(
                                  rule,
                                  e.target.value as PayrollScheme,
                                )
                              }
                              className={`${controlBaseClass} min-h-9 max-w-[220px] text-xs`}
                            >
                              <option value="daily_standard">Harian Biasa</option>
                              <option value="daily_machine">Harian Mesin (Per Karyawan)</option>
                              <option value="piecework_kanji">Borongan Kanji</option>
                              <option value="piecework_cinnamon">Borongan Kayu Manis</option>
                              <option value="excluded">Dikecualikan (Non-Upah)</option>
                            </select>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {rule.updatedBy}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Riwayat Perubahan Master Tarif (Audit Permanen)"
              description="Setiap penambahan, pembaruan nominal, dan aktivasi/nonaktif tarif tercatat otomatis bersama identitas pengubah."
            />
            <CardContent>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[820px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-3">Waktu</th>
                      <th className="px-4 py-3">Tarif</th>
                      <th className="px-4 py-3">Aksi</th>
                      <th className="px-4 py-3 text-right">Tarif Lama</th>
                      <th className="px-4 py-3 text-right">Tarif Baru</th>
                      <th className="px-4 py-3">Berlaku Mulai</th>
                      <th className="px-4 py-3">Alasan & Pengubah</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {history.length === 0 ? (
                      <TableEmptyRow
                        colSpan={7}
                        title="Belum ada riwayat perubahan tarif."
                      />
                    ) : (
                      history.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          <td className="tabular px-4 py-3 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1.5">
                              <History size={13} className="text-slate-400" />
                              {new Intl.DateTimeFormat("id-ID", {
                                dateStyle: "short",
                                timeStyle: "short",
                              }).format(new Date(item.changedAt))}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">
                              {item.rateLabel ?? item.rateCode}
                            </p>
                            <p className="text-xs text-slate-500">{item.rateCode}</p>
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone="info">{item.action}</Badge>
                          </td>
                          <td className="tabular px-4 py-3 text-right text-slate-500">
                            {formatRupiah(item.oldRateAmount)}
                          </td>
                          <td className="tabular px-4 py-3 text-right font-semibold text-slate-900">
                            {formatRupiah(item.newRateAmount)}
                          </td>
                          <td className="tabular px-4 py-3 text-xs text-slate-700">
                            {item.effectiveFrom}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            <p>{item.reason}</p>
                            <p className="text-slate-400">
                              Oleh: {item.changedByLabel} ({item.changedByRole})
                            </p>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Create Rate Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={`Tambah Tarif — ${payrollRateCategoryMeta[newCategory].label}`}
        subtitle="Tarif baru hanya berlaku sejak tanggal efektif yang dipilih dan tidak memengaruhi periode penggajian sebelumnya."
        size="md"
      >
        <form onSubmit={handleCreateRate} className="space-y-4">
          {newCategory === "daily_machine" && (
            <FieldLabel label="Karyawan (ID Karyawan)" required>
              <select
                required
                value={newEmployeeId}
                onChange={(e) => {
                  const id = e.target.value;
                  setNewEmployeeId(id);
                  const emp = employees.find((item) => item.id === id);
                  if (emp) {
                    setNewCode(`MESIN-${emp.id}`);
                    setNewLabel(`Harian Mesin — ${emp.name}`);
                  }
                }}
                className={`${controlBaseClass} min-h-10`}
              >
                <option value="">-- Pilih Karyawan --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.id} — {emp.name} ({emp.role})
                  </option>
                ))}
              </select>
            </FieldLabel>
          )}

          {newCategory === "daily_standard" && (
            <FieldLabel label="Varian Pekerjaan (opsional, mis. checker — kosongkan untuk Harian Biasa standar)">
              <input
                type="text"
                value={newProductVariant}
                onChange={(e) => setNewProductVariant(e.target.value)}
                className={`${controlBaseClass} min-h-10 font-mono`}
                placeholder="Kosongkan untuk standar atau isi mis. checker"
              />
            </FieldLabel>
          )}

          {(newCategory === "piecework_kanji" ||
            newCategory === "piecework_cinnamon") && (
            <FieldLabel
              label="Kode Varian Produk (mis. kanji_200gr, kanji_1kg, cinnamon_dus)"
              required
            >
              <input
                type="text"
                required
                value={newProductVariant}
                onChange={(e) => setNewProductVariant(e.target.value)}
                className={`${controlBaseClass} min-h-10 font-mono`}
                placeholder="kanji_200gr"
              />
            </FieldLabel>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Kode Tarif" required>
              <input
                type="text"
                required
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              />
            </FieldLabel>
            <FieldLabel
              label={`Nominal Tarif (Rp / ${payrollRateCategoryMeta[newCategory].defaultUnit})`}
              required
            >
              <input
                type="number"
                required
                min="1"
                step="0.01"
                value={newRateAmount}
                onChange={(e) => setNewRateAmount(e.target.value)}
                className={`${controlBaseClass} tabular min-h-10`}
              />
            </FieldLabel>
          </div>

          <FieldLabel label="Nama / Deskripsi Tarif" required>
            <input
              type="text"
              required
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>

          <FieldLabel label="Tanggal Mulai Berlaku" required>
            <input
              type="date"
              required
              value={newEffectiveFrom}
              onChange={(e) => setNewEffectiveFrom(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>

          <FieldLabel label="Alasan Penetapan Tarif" required>
            <input
              type="text"
              required
              value={newReason}
              onChange={(e) => setNewReason(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
              placeholder="Contoh: Penetapan tarif operator mesin 2026"
            />
          </FieldLabel>

          <FieldLabel label="Catatan (Opsional)">
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setCreateOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan Tarif"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Rate Modal */}
      <Modal
        open={Boolean(editingRate)}
        onClose={() => setEditingRate(null)}
        title={`Edit Tarif — ${editingRate?.code ?? ""}`}
        subtitle="Perubahan tercatat pada Riwayat Tarif dan hanya memengaruhi perhitungan baru, tidak mengubah transaksi payroll yang sudah disetujui/dibayar."
        size="md"
      >
        <form onSubmit={handleUpdateRate} className="space-y-4">
          <FieldLabel label="Nama Tarif" required>
            <input
              type="text"
              required
              value={editLabel}
              onChange={(e) => setEditLabel(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
            />
          </FieldLabel>

          <FieldLabel
            label={`Nominal Baru (Rp / ${editingRate?.unit ?? "hari"})`}
            required
          >
            <input
              type="number"
              required
              min="1"
              step="0.01"
              value={editAmount}
              onChange={(e) => setEditAmount(e.target.value)}
              className={`${controlBaseClass} tabular min-h-10`}
            />
          </FieldLabel>

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldLabel label="Berlaku Mulai" required>
              <input
                type="date"
                required
                value={editEffectiveFrom}
                onChange={(e) => setEditEffectiveFrom(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              />
            </FieldLabel>
            <FieldLabel label="Berlaku Sampai (Opsional)">
              <input
                type="date"
                value={editEffectiveTo}
                onChange={(e) => setEditEffectiveTo(e.target.value)}
                className={`${controlBaseClass} min-h-10`}
              />
            </FieldLabel>
          </div>

          <FieldLabel label="Alasan Perubahan Tarif" required>
            <input
              type="text"
              required
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              className={`${controlBaseClass} min-h-10`}
              placeholder="Contoh: Penyesuaian kenaikan tarif per keputusan manajemen"
            />
          </FieldLabel>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setEditingRate(null)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" size="md" disabled={saving}>
              {saving ? "Menyimpan..." : "Simpan Perubahan"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
