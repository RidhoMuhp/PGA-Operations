"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowRightLeft,
  Calculator,
  CheckCircle2,
  Download,
  FlaskConical,
  Package,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import { canRoleAccessPath } from "@/lib/authRoles";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  controlBaseClass,
  FieldLabel,
  PageHeader,
  TableEmptyRow,
} from "@/components/ui";
import {
  buildManualTestCsv,
  calculateManualPayrollTest,
  calculateTransferContribution,
  createAsriantiSingleDayPreset,
  createAsriantiSixDaysPreset,
  createEmptyManualTestDataset,
  createMixedActivitiesPreset,
  createPositionTransferPreset,
  DEFAULT_MANUAL_TEST_RATES,
  formatMinutesAsDuration,
  getPieceworkVariantMeta,
  getPositionOption,
  getRateForVariant,
  isPieceworkPosition,
  MANUAL_PIECEWORK_VARIANTS,
  MANUAL_POSITION_OPTIONS,
  MANUAL_TRANSFER_RULE_META,
  parseClockMinutes,
  suggestDefaultTransferRule,
  type ManualDailyScheme,
  type ManualTestDataset,
  type ManualTestEmployee,
  type ManualTestPieceworkBatch,
  type ManualTestRates,
  type ManualTransferRule,
} from "@/lib/payroll/manualTest";
import {
  dividePieceworkUnrounded,
  formatRupiah,
  formatRupiahUnrounded,
  multiplyQuantityByRate,
} from "@/lib/payroll/money";
import type { Employee } from "@/types/operations";
import type { PayrollRateConfig } from "@/types/payroll";

const STORAGE_KEY = "pga_payroll_manual_test_v1";

type InputTab = "setup" | "daily" | "piecework" | "transfers" | "adjustments";

const DAILY_ACTIVITY_PRESETS: Record<ManualDailyScheme, string[]> = {
  daily_standard: ["Kebersihan", "Sapu Mobil"],
  daily_machine: [
    "Operator Mesin",
    "Teknisi",
    "Helper Gudang",
    "Helper Teknisi",
    "Forklift",
    "Ayak",
    "Press Plastik",
    "Lipat Karung",
    "Pallet Bahan Baku",
    "Tukang Kebun",
  ],
};

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function addDaysIso(isoDate: string, addDays: number): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return isoDate;
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2] + addDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function extractRatesFromDb(rates: PayrollRateConfig[]): ManualTestRates {
  const active = rates.filter((r) => r.isActive);
  const pick = (
    category: PayrollRateConfig["rateCategory"],
    variant?: string,
  ): number | null => {
    const found = active.find(
      (r) =>
        r.rateCategory === category &&
        (variant ? r.productVariant === variant : true),
    );
    return found ? found.rateAmount : null;
  };

  return {
    dailyStandardRate:
      pick("daily_standard") ?? DEFAULT_MANUAL_TEST_RATES.dailyStandardRate,
    kanji1kgRate:
      pick("piecework_kanji", "kanji_1kg") ??
      DEFAULT_MANUAL_TEST_RATES.kanji1kgRate,
    kanji500grRate:
      pick("piecework_kanji", "kanji_500gr") ??
      DEFAULT_MANUAL_TEST_RATES.kanji500grRate,
    kanji2kgRate:
      pick("piecework_kanji", "kanji_2kg") ??
      DEFAULT_MANUAL_TEST_RATES.kanji2kgRate,
    kanji200grRate:
      pick("piecework_kanji", "kanji_200gr") ??
      DEFAULT_MANUAL_TEST_RATES.kanji200grRate,
    cinnamonDusRate:
      pick("piecework_cinnamon", "cinnamon_dus") ??
      DEFAULT_MANUAL_TEST_RATES.cinnamonDusRate,
  };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export default function PayrollManualTestPage() {
  const {
    loading: authLoading,
    authenticated,
    role,
    devManualToolsEnabled,
  } = useAuthSession();
  const isAllowedManualTest =
    devManualToolsEnabled &&
    authenticated &&
    canRoleAccessPath(role, "/payroll/manual-test");
  const [dataset, setDataset] = useState<ManualTestDataset>(() =>
    createEmptyManualTestDataset(),
  );
  const [hydrated, setHydrated] = useState(false);
  const [activeTab, setActiveTab] = useState<InputTab>("setup");
  const [feedback, setFeedback] = useState("");
  const [formError, setFormError] = useState("");

  // Read-only reference from PostgreSQL master data (optional convenience)
  const [dbEmployees, setDbEmployees] = useState<Employee[]>([]);
  const [dbRates, setDbRates] = useState<PayrollRateConfig[]>([]);

  // Form 1: Add Employee
  const [selectedMasterEmpId, setSelectedMasterEmpId] = useState("");
  const [empIdInput, setEmpIdInput] = useState("");
  const [empNameInput, setEmpNameInput] = useState("");
  const [empRoleInput, setEmpRoleInput] = useState("Staff Produksi");
  const [empMachineRateInput, setEmpMachineRateInput] = useState("140000");
  const [empExpectedExcelInput, setEmpExpectedExcelInput] = useState("");

  // Form 2: Add Daily Activity
  const [dailyDate, setDailyDate] = useState(() => todayIso());
  const [dailyEmployeeId, setDailyEmployeeId] = useState("");
  const [dailyScheme, setDailyScheme] = useState<ManualDailyScheme>("daily_standard");
  const [dailyActivityLabel, setDailyActivityLabel] = useState("Kebersihan");
  const [dailyDays, setDailyDays] = useState("1");
  const [dailyNotes, setDailyNotes] = useState("");

  // Form 3: Add Piecework Batch
  const [pwDate, setPwDate] = useState(() => todayIso());
  const [pwRepeatDays, setPwRepeatDays] = useState("1");
  const [pwVariant, setPwVariant] =
    useState<ManualTestPieceworkBatch["productVariant"]>("kanji_1kg");
  const [pwQuantity, setPwQuantity] = useState("");
  const [pwTeamSize, setPwTeamSize] = useState("17");
  const [pwParticipantIds, setPwParticipantIds] = useState<string[]>([]);
  const [pwNotes, setPwNotes] = useState("");

  // Form 4: Add Position Transfer
  const [trDate, setTrDate] = useState(() => todayIso());
  const [trEmployeeId, setTrEmployeeId] = useState("");
  const [trFromPosCode, setTrFromPosCode] = useState("kebersihan");
  const [trToPosCode, setTrToPosCode] = useState("helper_gudang");
  const [trStartTime, setTrStartTime] = useState("08:00");
  const [trTransferTime, setTrTransferTime] = useState("12:00");
  const [trEndTime, setTrEndTime] = useState("17:00");
  const [trRule, setTrRule] = useState<ManualTransferRule>("prorata_duration");
  const [trFromQty, setTrFromQty] = useState("");
  const [trFromTeam, setTrFromTeam] = useState("17");
  const [trToQty, setTrToQty] = useState("6033");
  const [trToTeam, setTrToTeam] = useState("17");
  const [trNotes, setTrNotes] = useState("");

  // Form 5: Add Adjustment
  const [adjEmployeeId, setAdjEmployeeId] = useState("");
  const [adjType, setAdjType] = useState<"addition" | "deduction">("addition");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");

  // Load saved localStorage sandbox + read-only DB master references asynchronously
  useEffect(() => {
    let cancelled = false;

    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as ManualTestDataset;
          if (parsed && Array.isArray(parsed.employees) && parsed.rates) {
            setDataset({
              ...parsed,
              transfers: Array.isArray(parsed.transfers) ? parsed.transfers : [],
            });
          }
        }
      } catch {
        // Ignore malformed local storage
      } finally {
        setHydrated(true);
      }
    });

    fetch("/api/payroll/rates", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        setDbEmployees(data.employees ?? []);
        setDbRates(data.rates ?? []);
      })
      .catch(() => {
        // Offline / migration not yet applied — sandbox still works standalone
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Persist sandbox dataset locally so Staging testers don't lose input on refresh
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
    } catch {
      // Ignore storage quota errors
    }
  }, [dataset, hydrated]);

  const result = useMemo(() => calculateManualPayrollTest(dataset), [dataset]);

  const dbMachineRateByEmp = useMemo(() => {
    const map = new Map<string, number>();
    for (const rate of dbRates) {
      if (rate.rateCategory === "daily_machine" && rate.isActive && rate.employeeId) {
        map.set(rate.employeeId, rate.rateAmount);
      }
    }
    return map;
  }, [dbRates]);

  // Live preview for Piecework batch form
  const pieceworkPreview = useMemo(() => {
    const meta = getPieceworkVariantMeta(pwVariant);
    const rate = getRateForVariant(dataset.rates, pwVariant);
    const qty = Number(pwQuantity) || 0;
    const team = Math.max(pwParticipantIds.length, Math.floor(Number(pwTeamSize) || 0));
    const gross = qty > 0 && rate > 0 ? multiplyQuantityByRate(qty, rate) : 0;
    const perWorker =
      gross > 0 && team > 0 ? dividePieceworkUnrounded(gross, team) : 0;
    return { meta, rate, qty, team, gross, perWorker };
  }, [dataset.rates, pwParticipantIds.length, pwQuantity, pwTeamSize, pwVariant]);

  const trFromPos = useMemo(() => getPositionOption(trFromPosCode), [trFromPosCode]);
  const trToPos = useMemo(() => getPositionOption(trToPosCode), [trToPosCode]);
  const trFromIsPw = isPieceworkPosition(trFromPos);
  const trToIsPw = isPieceworkPosition(trToPos);

  const transferPreview = useMemo(() => {
    const activeEmpId = trEmployeeId || dataset.employees[0]?.id || "";
    const activeEmp = dataset.employees.find((e) => e.id === activeEmpId);
    const machineRate = activeEmp?.machineRate ?? 150_000;
    return calculateTransferContribution(
      {
        id: "preview",
        workDate: trDate || todayIso(),
        employeeId: activeEmpId,
        fromPositionCode: trFromPosCode,
        toPositionCode: trToPosCode,
        startTime: trStartTime,
        transferTime: trTransferTime,
        endTime: trEndTime,
        rule: trRule,
        fromOutputQuantity: trFromIsPw ? Number(trFromQty) || 0 : undefined,
        fromTeamSize: trFromIsPw ? Number(trFromTeam) || 1 : undefined,
        toOutputQuantity: trToIsPw ? Number(trToQty) || 0 : undefined,
        toTeamSize: trToIsPw ? Number(trToTeam) || 1 : undefined,
        notes: trNotes,
      },
      dataset.rates,
      machineRate,
    );
  }, [
    dataset.employees,
    dataset.rates,
    trDate,
    trEmployeeId,
    trEndTime,
    trFromIsPw,
    trFromPosCode,
    trFromQty,
    trFromTeam,
    trNotes,
    trRule,
    trStartTime,
    trToIsPw,
    trToPosCode,
    trToQty,
    trToTeam,
    trTransferTime,
  ]);

  function clearMessages() {
    setFeedback("");
    setFormError("");
  }

  function updateRateField(key: keyof ManualTestRates, rawValue: string) {
    const parsed = Math.max(0, Number(rawValue) || 0);
    setDataset((prev) => ({
      ...prev,
      rates: { ...prev.rates, [key]: parsed },
    }));
  }

  function handleSyncRatesFromDb() {
    clearMessages();
    if (dbRates.length === 0) {
      setFormError("Tarif aktif dari database belum tersedia. Menggunakan tarif standar PGA.");
      return;
    }
    const synced = extractRatesFromDb(dbRates);
    setDataset((prev) => ({ ...prev, rates: synced }));
    setFeedback("Tarif uji berhasil disinkronkan dari Master Tarif aktif (read-only).");
  }

  function handleSelectMasterEmployee(employeeId: string) {
    setSelectedMasterEmpId(employeeId);
    const found = dbEmployees.find((e) => e.id === employeeId);
    if (!found) return;
    setEmpIdInput(found.id);
    setEmpNameInput(found.name);
    setEmpRoleInput(found.role || "Staff Produksi");
    const dbMachineRate = dbMachineRateByEmp.get(found.id);
    if (dbMachineRate !== undefined) {
      setEmpMachineRateInput(String(dbMachineRate));
    }
  }

  function handleAddEmployee(event: React.FormEvent) {
    event.preventDefault();
    clearMessages();

    const name = empNameInput.trim();
    if (!name) {
      setFormError("Nama karyawan uji wajib diisi.");
      return;
    }
    const id =
      empIdInput.trim() ||
      `TEST-${String(dataset.employees.length + 1).padStart(3, "0")}`;

    if (dataset.employees.some((e) => e.id.toLowerCase() === id.toLowerCase())) {
      setFormError(`Karyawan dengan ID "${id}" sudah ada di daftar uji.`);
      return;
    }

    const machineRate = Math.max(0, Number(empMachineRateInput) || 0);
    const expectedExcelPay =
      empExpectedExcelInput.trim() === ""
        ? null
        : Math.round(Number(empExpectedExcelInput) || 0);

    const nextEmp: ManualTestEmployee = {
      id,
      name,
      role: empRoleInput.trim() || "Staff Produksi",
      machineRate,
      expectedExcelPay,
    };

    setDataset((prev) => ({
      ...prev,
      employees: [...prev.employees, nextEmp],
    }));

    setSelectedMasterEmpId("");
    setEmpIdInput("");
    setEmpNameInput("");
    setEmpExpectedExcelInput("");
    setDailyEmployeeId((prev) => prev || nextEmp.id);
    setTrEmployeeId((prev) => prev || nextEmp.id);
    setAdjEmployeeId((prev) => prev || nextEmp.id);
    setFeedback(`Karyawan uji "${nextEmp.name}" (${nextEmp.id}) ditambahkan.`);
  }

  function handleUpdateEmployeeField(
    employeeId: string,
    patch: Partial<Pick<ManualTestEmployee, "machineRate" | "expectedExcelPay">>,
  ) {
    setDataset((prev) => ({
      ...prev,
      employees: prev.employees.map((emp) =>
        emp.id === employeeId ? { ...emp, ...patch } : emp,
      ),
    }));
  }

  function handleRemoveEmployee(employeeId: string) {
    clearMessages();
    setDataset((prev) => ({
      ...prev,
      employees: prev.employees.filter((e) => e.id !== employeeId),
      dailyEntries: prev.dailyEntries.filter((d) => d.employeeId !== employeeId),
      pieceworkBatches: prev.pieceworkBatches.map((b) => ({
        ...b,
        participantEmployeeIds: b.participantEmployeeIds.filter(
          (id) => id !== employeeId,
        ),
      })),
      transfers: (prev.transfers ?? []).filter((t) => t.employeeId !== employeeId),
      adjustments: prev.adjustments.filter((a) => a.employeeId !== employeeId),
    }));
    setPwParticipantIds((prev) => prev.filter((id) => id !== employeeId));
  }

  function handleAddDailyEntry(event: React.FormEvent) {
    event.preventDefault();
    clearMessages();

    const targetEmployeeId = dailyEmployeeId || dataset.employees[0]?.id || "";
    if (!targetEmployeeId) {
      setFormError("Tambahkan minimal 1 karyawan uji terlebih dahulu di tab Karyawan & Tarif.");
      return;
    }

    const days = Number(dailyDays);
    if (!Number.isFinite(days) || days <= 0) {
      setFormError("Jumlah hari kerja harus lebih dari 0.");
      return;
    }

    setDataset((prev) => ({
      ...prev,
      dailyEntries: [
        ...prev.dailyEntries,
        {
          id: makeId("daily"),
          workDate: dailyDate || todayIso(),
          employeeId: targetEmployeeId,
          scheme: dailyScheme,
          activityLabel:
            dailyActivityLabel.trim() ||
            (dailyScheme === "daily_standard" ? "Harian Biasa" : "Harian Mesin"),
          days,
          notes: dailyNotes.trim(),
        },
      ],
    }));

    setDailyNotes("");
    setFeedback("Aktivitas harian manual berhasil ditambahkan ke perhitungan uji.");
  }

  function handleAddPieceworkBatch(event: React.FormEvent) {
    event.preventDefault();
    clearMessages();

    if (dataset.employees.length === 0) {
      setFormError("Tambahkan minimal 1 karyawan uji terlebih dahulu di tab Karyawan & Tarif.");
      return;
    }

    const qty = Number(pwQuantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setFormError("Jumlah hasil produksi (zak/dus) harus lebih dari 0.");
      return;
    }

    const participants =
      pwParticipantIds.length > 0
        ? pwParticipantIds
        : [dataset.employees[0].id];

    const teamSize = Math.max(participants.length, Math.floor(Number(pwTeamSize) || 0));
    if (teamSize <= 0) {
      setFormError("Jumlah pekerja tim borongan harus minimal 1 orang.");
      return;
    }

    const repeatCount = Math.min(31, Math.max(1, Math.floor(Number(pwRepeatDays) || 1)));
    const meta = getPieceworkVariantMeta(pwVariant);
    const baseDate = pwDate || todayIso();

    const newBatches: ManualTestPieceworkBatch[] = [];
    for (let i = 0; i < repeatCount; i += 1) {
      const workDate = addDaysIso(baseDate, i);
      newBatches.push({
        id: makeId(`pw-${i + 1}`),
        workDate,
        scheme: meta.scheme,
        productVariant: pwVariant,
        outputQuantity: qty,
        teamSize,
        participantEmployeeIds: [...participants],
        notes:
          pwNotes.trim() ||
          (repeatCount > 1
            ? `Hari ke-${i + 1} · Tim ${teamSize} orang`
            : `Tim ${teamSize} orang`),
      });
    }

    setDataset((prev) => ({
      ...prev,
      pieceworkBatches: [...prev.pieceworkBatches, ...newBatches],
    }));

    setPwNotes("");
    setFeedback(
      repeatCount > 1
        ? `${repeatCount} batch borongan (${meta.label}) berhasil ditambahkan untuk uji akumulasi multi-hari.`
        : `Batch borongan ${meta.label} (${qty} ${meta.unit} ÷ ${teamSize} orang) berhasil ditambahkan.`,
    );
  }

  function handleTransferPositionChange(nextFromCode: string, nextToCode: string) {
    setTrFromPosCode(nextFromCode);
    setTrToPosCode(nextToCode);
    const suggested = suggestDefaultTransferRule(
      getPositionOption(nextFromCode),
      getPositionOption(nextToCode),
    );
    setTrRule(suggested);
  }

  function handleAddTransfer(event: React.FormEvent) {
    event.preventDefault();
    clearMessages();

    const targetEmployeeId = trEmployeeId || dataset.employees[0]?.id || "";
    if (!targetEmployeeId) {
      setFormError(
        "Tambahkan minimal 1 karyawan uji terlebih dahulu di tab Karyawan & Tarif.",
      );
      return;
    }

    if (trFromPosCode === trToPosCode) {
      setFormError("Posisi awal dan posisi tujuan harus berbeda.");
      return;
    }

    const startMin = parseClockMinutes(trStartTime);
    const transferMin = parseClockMinutes(trTransferTime);
    const endMin = parseClockMinutes(trEndTime);
    if (transferMin <= startMin || endMin <= transferMin) {
      setFormError(
        "Urutan jam harus valid: Jam Mulai < Jam Pindah < Jam Pulang (mis. 08:00 < 12:00 < 17:00).",
      );
      return;
    }

    if (trFromIsPw && (!Number.isFinite(Number(trFromQty)) || Number(trFromQty) <= 0)) {
      setFormError("Masukkan jumlah output borongan untuk Posisi Awal.");
      return;
    }
    if (trToIsPw && (!Number.isFinite(Number(trToQty)) || Number(trToQty) <= 0)) {
      setFormError("Masukkan jumlah output borongan untuk Posisi Tujuan.");
      return;
    }

    setDataset((prev) => ({
      ...prev,
      transfers: [
        ...(prev.transfers ?? []),
        {
          id: makeId("tr"),
          workDate: trDate || todayIso(),
          employeeId: targetEmployeeId,
          fromPositionCode: trFromPosCode,
          toPositionCode: trToPosCode,
          startTime: trStartTime,
          transferTime: trTransferTime,
          endTime: trEndTime,
          rule: trRule,
          fromOutputQuantity: trFromIsPw ? Number(trFromQty) : undefined,
          fromTeamSize: trFromIsPw ? Math.max(1, Math.floor(Number(trFromTeam) || 1)) : undefined,
          toOutputQuantity: trToIsPw ? Number(trToQty) : undefined,
          toTeamSize: trToIsPw ? Math.max(1, Math.floor(Number(trToTeam) || 1)) : undefined,
          notes: trNotes.trim(),
        },
      ],
    }));

    setTrNotes("");
    setFeedback(
      `Perpindahan ${trFromPos.label} (${trStartTime}–${trTransferTime}) → ${trToPos.label} (${trTransferTime}–${trEndTime}) berhasil ditambahkan.`,
    );
  }

  function handleAddAdjustment(event: React.FormEvent) {
    event.preventDefault();
    clearMessages();

    const targetEmployeeId = adjEmployeeId || dataset.employees[0]?.id || "";
    if (!targetEmployeeId) {
      setFormError("Tambahkan minimal 1 karyawan uji terlebih dahulu.");
      return;
    }

    const amount = Number(adjAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError("Nominal koreksi harus lebih dari 0.");
      return;
    }

    setDataset((prev) => ({
      ...prev,
      adjustments: [
        ...prev.adjustments,
        {
          id: makeId("adj"),
          employeeId: targetEmployeeId,
          type: adjType,
          amount,
          reason: adjReason.trim() || (adjType === "addition" ? "Tambahan manual" : "Potongan manual"),
        },
      ],
    }));

    setAdjAmount("");
    setAdjReason("");
    setFeedback("Koreksi manual berhasil ditambahkan.");
  }

  function applyPreset(
    presetFactory: (rates: ManualTestRates) => ManualTestDataset,
    label: string,
  ) {
    clearMessages();
    const next = presetFactory(dataset.rates);
    setDataset(next);
    setDailyEmployeeId(next.employees[0]?.id ?? "");
    setTrEmployeeId(next.employees[0]?.id ?? "");
    setAdjEmployeeId(next.employees[0]?.id ?? "");
    setPwParticipantIds(next.employees.map((e) => e.id));
    setFeedback(`Preset "${label}" berhasil dimuat.`);
  }

  function handleResetAll() {
    clearMessages();
    const empty = createEmptyManualTestDataset(dataset.rates);
    setDataset(empty);
    setDailyEmployeeId("");
    setTrEmployeeId("");
    setAdjEmployeeId("");
    setPwParticipantIds([]);
    setFeedback("Seluruh data uji manual telah dikosongkan.");
  }

  function handleExportCsv() {
    clearMessages();
    if (result.employees.length === 0) {
      setFormError("Belum ada data karyawan uji untuk diekspor.");
      return;
    }
    const csv = buildManualTestCsv(dataset, result);
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `uji-manual-penggajian-${todayIso()}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    setFeedback("File CSV hasil uji manual berhasil diunduh.");
  }

  function toggleParticipant(employeeId: string) {
    setPwParticipantIds((prev) => {
      const exists = prev.includes(employeeId);
      const next = exists
        ? prev.filter((id) => id !== employeeId)
        : [...prev, employeeId];
      return next;
    });
  }

  const employeeNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const emp of dataset.employees) {
      map.set(emp.id, emp.name);
    }
    return map;
  }, [dataset.employees]);

  if (!authLoading && !isAllowedManualTest) {
    return (
      <div className="space-y-4">
        <Alert tone="danger" title="Akses Dibatasi">
          {!devManualToolsEnabled
            ? "Fitur Sandbox Uji Input Manual Penggajian dinonaktifkan pada mode Production."
            : "Halaman Sandbox Uji Input Manual Penggajian hanya tersedia untuk akun Developer."}
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Sandbox Uji Penggajian"
        title="Uji Input Manual Penggajian"
        description="Form simulasi input manual untuk menguji tarif, aktivitas harian, hasil borongan (Kanji & Kayu Manis), koreksi, dan pembulatan akhir periode tanpa mengubah database asli."
        actions={
          <>
            <Button
              variant="secondary"
              size="md"
              onClick={handleExportCsv}
              disabled={result.employees.length === 0}
            >
              <Download size={15} />
              Export CSV
            </Button>
            <Button variant="secondary" size="md" onClick={handleResetAll}>
              <RotateCcw size={15} />
              Reset Data Uji
            </Button>
          </>
        }
      />

      <Alert tone="info" title="Mode Uji Manual (Terisolasi / Sandbox)">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs sm:text-sm">
            Data yang Anda input di halaman ini tersimpan lokal di browser untuk
            pengujian Staging dan <strong>tidak mengubah data karyawan, absensi, maupun payroll di PostgreSQL</strong>. Rumus yang dipakai 100% sama dengan mesin perhitungan PGA (borongan tanpa pembulatan harian, pembulatan hanya pada total akhir periode).
          </p>
          <Badge tone="brand" dot className="shrink-0 self-start sm:self-center">
            SIMULASI / TEST
          </Badge>
        </div>
      </Alert>

      {/* Preset Skenario Cepat */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <FlaskConical size={15} className="text-brand-600" />
            <span>Skenario Uji Cepat:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                applyPreset(
                  createAsriantiSingleDayPreset,
                  "Asrianti 1 Hari (Kanji 1 kg · 6.033 ÷ 17)",
                )
              }
            >
              Kanji 1 Hari (6.033 ÷ 17)
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                applyPreset(
                  createAsriantiSixDaysPreset,
                  "Asrianti 6 Hari (Pembulatan Hari ke-6)",
                )
              }
            >
              Kanji 6 Hari (Bulat Hari ke-6)
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                applyPreset(
                  createMixedActivitiesPreset,
                  "Campuran Harian Biasa + Mesin + Borongan",
                )
              }
            >
              Campuran Biasa + Mesin + Borongan
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                applyPreset(
                  createPositionTransferPreset,
                  "Perpindahan Posisi dalam 1 Hari",
                );
                setActiveTab("transfers");
              }}
            >
              <ArrowRightLeft size={13} />
              Perpindahan Posisi
            </Button>
            {dbRates.length > 0 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleSyncRatesFromDb}
              >
                <SlidersHorizontal size={13} />
                Ambil Tarif Aktif DB
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {formError && <Alert tone="danger">{formError}</Alert>}
      {feedback && <Alert tone="success">{feedback}</Alert>}

      {/* Tabbed Manual Input Form */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 pt-4">
          <div className="flex flex-wrap gap-1">
            {(
              [
                {
                  id: "setup",
                  label: `1. Karyawan & Tarif (${dataset.employees.length})`,
                  icon: Users,
                },
                {
                  id: "daily",
                  label: `2. Input Harian (${dataset.dailyEntries.length})`,
                  icon: Calculator,
                },
                {
                  id: "piecework",
                  label: `3. Input Borongan (${dataset.pieceworkBatches.length})`,
                  icon: Package,
                },
                {
                  id: "transfers",
                  label: `4. Perpindahan Posisi (${(dataset.transfers ?? []).length})`,
                  icon: ArrowRightLeft,
                },
                {
                  id: "adjustments",
                  label: `5. Koreksi (${dataset.adjustments.length})`,
                  icon: Wallet,
                },
              ] as const
            ).map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                    active
                      ? "border-brand-600 text-brand-700"
                      : "border-transparent text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="pb-2">
            <input
              type="text"
              aria-label="Nama skenario uji"
              value={dataset.periodLabel}
              onChange={(e) =>
                setDataset((prev) => ({ ...prev, periodLabel: e.target.value }))
              }
              className={`${controlBaseClass} min-h-9 text-xs sm:w-72`}
              placeholder="Nama skenario / periode uji..."
            />
          </div>
        </div>

        <CardContent className="space-y-6 pt-5">
          {/* TAB 1: KARYAWAN & TARIF */}
          {activeTab === "setup" && (
            <div className="space-y-6">
              <div>
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Tarif Uji (Dapat Diubah Bebas untuk Simulasi Kenaikan Tarif)
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <FieldLabel label="Harian Biasa (Rp / hari)">
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={dataset.rates.dailyStandardRate}
                      onChange={(e) =>
                        updateRateField("dailyStandardRate", e.target.value)
                      }
                      className={`${controlBaseClass} min-h-10 tabular`}
                    />
                  </FieldLabel>
                  <FieldLabel label="Borongan Kanji 1 kg (Rp / zak)">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={dataset.rates.kanji1kgRate}
                      onChange={(e) =>
                        updateRateField("kanji1kgRate", e.target.value)
                      }
                      className={`${controlBaseClass} min-h-10 tabular`}
                    />
                  </FieldLabel>
                  <FieldLabel label="Borongan Kanji 1/2 kg (Rp / zak)">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={dataset.rates.kanji500grRate}
                      onChange={(e) =>
                        updateRateField("kanji500grRate", e.target.value)
                      }
                      className={`${controlBaseClass} min-h-10 tabular`}
                    />
                  </FieldLabel>
                  <FieldLabel label="Borongan Kanji 2 kg (Rp / zak)">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={dataset.rates.kanji2kgRate}
                      onChange={(e) =>
                        updateRateField("kanji2kgRate", e.target.value)
                      }
                      className={`${controlBaseClass} min-h-10 tabular`}
                    />
                  </FieldLabel>
                  <FieldLabel label="Borongan Kanji 200 gr (Rp / zak)">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={dataset.rates.kanji200grRate}
                      onChange={(e) =>
                        updateRateField("kanji200grRate", e.target.value)
                      }
                      className={`${controlBaseClass} min-h-10 tabular`}
                    />
                  </FieldLabel>
                  <FieldLabel label="Borongan Kayu Manis (Rp / dus)">
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={dataset.rates.cinnamonDusRate}
                      onChange={(e) =>
                        updateRateField("cinnamonDusRate", e.target.value)
                      }
                      className={`${controlBaseClass} min-h-10 tabular`}
                    />
                  </FieldLabel>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-5">
                <h3 className="mb-3 text-sm font-semibold text-slate-900">
                  Tambah Karyawan Uji (Manual atau Salin dari Master Karyawan)
                </h3>
                <form
                  onSubmit={handleAddEmployee}
                  className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-6"
                >
                  {dbEmployees.length > 0 && (
                    <div className="sm:col-span-2 lg:col-span-6">
                      <FieldLabel label="Pilih Cepat dari Master Karyawan PGA (Opsional)">
                        <select
                          value={selectedMasterEmpId}
                          onChange={(e) =>
                            handleSelectMasterEmployee(e.target.value)
                          }
                          className={`${controlBaseClass} min-h-10 bg-white`}
                        >
                          <option value="">
                            -- Ketik manual di bawah atau pilih karyawan PGA --
                          </option>
                          {dbEmployees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                              {emp.id} · {emp.name} ({emp.role})
                            </option>
                          ))}
                        </select>
                      </FieldLabel>
                    </div>
                  )}

                  <FieldLabel label="ID Karyawan">
                    <input
                      type="text"
                      value={empIdInput}
                      onChange={(e) => setEmpIdInput(e.target.value)}
                      placeholder="Otomatis / PG001"
                      className={`${controlBaseClass} min-h-10 bg-white`}
                    />
                  </FieldLabel>
                  <FieldLabel label="Nama Karyawan" required>
                    <input
                      type="text"
                      required
                      value={empNameInput}
                      onChange={(e) => setEmpNameInput(e.target.value)}
                      placeholder="Contoh: Asrianti"
                      className={`${controlBaseClass} min-h-10 bg-white`}
                    />
                  </FieldLabel>
                  <FieldLabel label="Posisi">
                    <input
                      type="text"
                      value={empRoleInput}
                      onChange={(e) => setEmpRoleInput(e.target.value)}
                      placeholder="Staff Produksi"
                      className={`${controlBaseClass} min-h-10 bg-white`}
                    />
                  </FieldLabel>
                  <FieldLabel label="Tarif Harian Mesin (Rp)">
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={empMachineRateInput}
                      onChange={(e) => setEmpMachineRateInput(e.target.value)}
                      className={`${controlBaseClass} min-h-10 bg-white tabular`}
                    />
                  </FieldLabel>
                  <FieldLabel label="Target Excel HRD (Opsional)">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={empExpectedExcelInput}
                      onChange={(e) => setEmpExpectedExcelInput(e.target.value)}
                      placeholder="Rp pembanding"
                      className={`${controlBaseClass} min-h-10 bg-white tabular`}
                    />
                  </FieldLabel>
                  <div className="flex items-end">
                    <Button type="submit" variant="primary" size="md" fullWidth>
                      <UserPlus size={15} />
                      Tambah
                    </Button>
                  </div>
                </form>

                {dataset.employees.length > 0 && (
                  <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full min-w-[700px] border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                          <th className="px-4 py-2.5">Karyawan</th>
                          <th className="px-4 py-2.5">Posisi</th>
                          <th className="px-4 py-2.5 text-right">
                            Tarif Harian Mesin (Rp/hari)
                          </th>
                          <th className="px-4 py-2.5 text-right">
                            Target Excel HRD (Rp)
                          </th>
                          <th className="px-4 py-2.5 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {dataset.employees.map((emp) => (
                          <tr key={emp.id}>
                            <td className="px-4 py-2.5">
                              <p className="font-semibold text-slate-900">
                                {emp.name}
                              </p>
                              <p className="font-mono text-xs text-slate-500">
                                {emp.id}
                              </p>
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">
                              {emp.role}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <input
                                type="number"
                                min="0"
                                step="1000"
                                aria-label={`Tarif harian mesin ${emp.name}`}
                                value={emp.machineRate}
                                onChange={(e) =>
                                  handleUpdateEmployeeField(emp.id, {
                                    machineRate: Math.max(
                                      0,
                                      Number(e.target.value) || 0,
                                    ),
                                  })
                                }
                                className={`${controlBaseClass} ml-auto min-h-9 w-36 text-right tabular`}
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                aria-label={`Target Excel ${emp.name}`}
                                value={emp.expectedExcelPay ?? ""}
                                placeholder="—"
                                onChange={(e) =>
                                  handleUpdateEmployeeField(emp.id, {
                                    expectedExcelPay:
                                      e.target.value.trim() === ""
                                        ? null
                                        : Math.round(Number(e.target.value) || 0),
                                  })
                                }
                                className={`${controlBaseClass} ml-auto min-h-9 w-36 text-right tabular`}
                              />
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => handleRemoveEmployee(emp.id)}
                                aria-label={`Hapus ${emp.name}`}
                              >
                                <Trash2 size={14} className="text-rose-600" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: INPUT HARIAN */}
          {activeTab === "daily" && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddDailyEntry}
                className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-6"
              >
                <FieldLabel label="Tanggal Kerja" required>
                  <input
                    type="date"
                    required
                    value={dailyDate}
                    onChange={(e) => setDailyDate(e.target.value)}
                    className={`${controlBaseClass} min-h-10 bg-white`}
                  />
                </FieldLabel>

                <FieldLabel label="Karyawan" required>
                  <select
                    value={dailyEmployeeId || dataset.employees[0]?.id || ""}
                    onChange={(e) => setDailyEmployeeId(e.target.value)}
                    className={`${controlBaseClass} min-h-10 bg-white`}
                    disabled={dataset.employees.length === 0}
                  >
                    {dataset.employees.length === 0 ? (
                      <option value="">Tambah karyawan di Tab 1</option>
                    ) : (
                      dataset.employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.id})
                        </option>
                      ))
                    )}
                  </select>
                </FieldLabel>

                <FieldLabel label="Skema Harian" required>
                  <select
                    value={dailyScheme}
                    onChange={(e) => {
                      const nextScheme = e.target.value as ManualDailyScheme;
                      setDailyScheme(nextScheme);
                      setDailyActivityLabel(DAILY_ACTIVITY_PRESETS[nextScheme][0]);
                    }}
                    className={`${controlBaseClass} min-h-10 bg-white`}
                  >
                    <option value="daily_standard">
                      Harian Biasa ({formatRupiah(dataset.rates.dailyStandardRate)})
                    </option>
                    <option value="daily_machine">
                      Harian Mesin (Tarif per Karyawan)
                    </option>
                  </select>
                </FieldLabel>

                <FieldLabel label="Jenis Pekerjaan" required>
                  <select
                    value={dailyActivityLabel}
                    onChange={(e) => setDailyActivityLabel(e.target.value)}
                    className={`${controlBaseClass} min-h-10 bg-white`}
                  >
                    {DAILY_ACTIVITY_PRESETS[dailyScheme].map((label) => (
                      <option key={label} value={label}>
                        {label}
                      </option>
                    ))}
                  </select>
                </FieldLabel>

                <FieldLabel label="Jumlah Hari" required>
                  <input
                    type="number"
                    min="0.5"
                    max="31"
                    step="0.5"
                    required
                    value={dailyDays}
                    onChange={(e) => setDailyDays(e.target.value)}
                    className={`${controlBaseClass} min-h-10 bg-white tabular`}
                  />
                </FieldLabel>

                <div className="flex items-end">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    fullWidth
                    disabled={dataset.employees.length === 0}
                  >
                    <Plus size={15} />
                    Tambah Harian
                  </Button>
                </div>

                <div className="sm:col-span-2 lg:col-span-6">
                  <FieldLabel label="Catatan (Opsional)">
                    <input
                      type="text"
                      value={dailyNotes}
                      onChange={(e) => setDailyNotes(e.target.value)}
                      placeholder="Mis. pindah tugas dari kebersihan ke helper gudang..."
                      className={`${controlBaseClass} min-h-9 bg-white`}
                    />
                  </FieldLabel>
                </div>
              </form>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[720px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-2.5">Tanggal</th>
                      <th className="px-4 py-2.5">Karyawan</th>
                      <th className="px-4 py-2.5">Skema & Pekerjaan</th>
                      <th className="px-4 py-2.5 text-right">Hari</th>
                      <th className="px-4 py-2.5 text-right">Estimasi Upah</th>
                      <th className="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dataset.dailyEntries.length === 0 ? (
                      <TableEmptyRow
                        colSpan={6}
                        title="Belum ada input aktivitas harian manual."
                      />
                    ) : (
                      dataset.dailyEntries.map((entry) => {
                        const emp = dataset.employees.find(
                          (e) => e.id === entry.employeeId,
                        );
                        const rate =
                          entry.scheme === "daily_standard"
                            ? dataset.rates.dailyStandardRate
                            : (emp?.machineRate ?? 0);
                        const est = multiplyQuantityByRate(entry.days, rate);
                        return (
                          <tr key={entry.id}>
                            <td className="tabular px-4 py-2.5 text-slate-700">
                              {entry.workDate}
                            </td>
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {employeeNameById.get(entry.employeeId) ??
                                entry.employeeId}
                            </td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <Badge
                                  tone={
                                    entry.scheme === "daily_standard"
                                      ? "info"
                                      : "brand"
                                  }
                                >
                                  {entry.scheme === "daily_standard"
                                    ? "Harian Biasa"
                                    : "Harian Mesin"}
                                </Badge>
                                <span className="text-slate-700">
                                  {entry.activityLabel}
                                </span>
                              </div>
                              {entry.notes && (
                                <p className="mt-0.5 text-xs text-slate-500">
                                  {entry.notes}
                                </p>
                              )}
                            </td>
                            <td className="tabular px-4 py-2.5 text-right text-slate-700">
                              {entry.days}
                            </td>
                            <td className="tabular px-4 py-2.5 text-right font-semibold text-slate-900">
                              {formatRupiah(est)}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() =>
                                  setDataset((prev) => ({
                                    ...prev,
                                    dailyEntries: prev.dailyEntries.filter(
                                      (d) => d.id !== entry.id,
                                    ),
                                  }))
                                }
                              >
                                <Trash2 size={14} className="text-rose-600" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: INPUT BORONGAN */}
          {activeTab === "piecework" && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddPieceworkBatch}
                className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <FieldLabel label="Tanggal Produksi" required>
                    <input
                      type="date"
                      required
                      value={pwDate}
                      onChange={(e) => setPwDate(e.target.value)}
                      className={`${controlBaseClass} min-h-10 bg-white`}
                    />
                  </FieldLabel>

                  <FieldLabel label="Produk / Varian Borongan" required>
                    <select
                      value={pwVariant}
                      onChange={(e) =>
                        setPwVariant(
                          e.target.value as ManualTestPieceworkBatch["productVariant"],
                        )
                      }
                      className={`${controlBaseClass} min-h-10 bg-white`}
                    >
                      {MANUAL_PIECEWORK_VARIANTS.map((item) => (
                        <option key={item.variant} value={item.variant}>
                          {item.label} (
                          {formatRupiah(
                            getRateForVariant(dataset.rates, item.variant),
                          )}
                          /{item.unit})
                        </option>
                      ))}
                    </select>
                  </FieldLabel>

                  <FieldLabel
                    label={`Jumlah Hasil (${pieceworkPreview.meta.unit})`}
                    required
                  >
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      required
                      value={pwQuantity}
                      onChange={(e) => setPwQuantity(e.target.value)}
                      placeholder="Contoh: 6033"
                      className={`${controlBaseClass} min-h-10 bg-white tabular`}
                    />
                  </FieldLabel>

                  <FieldLabel label="Jumlah Pekerja Tim (Pembagi)" required>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={pwTeamSize}
                      onChange={(e) => setPwTeamSize(e.target.value)}
                      placeholder="Contoh: 17"
                      className={`${controlBaseClass} min-h-10 bg-white tabular`}
                    />
                  </FieldLabel>

                  <FieldLabel label="Ulangi Berapa Hari (1–6)">
                    <input
                      type="number"
                      min="1"
                      max="31"
                      step="1"
                      value={pwRepeatDays}
                      onChange={(e) => setPwRepeatDays(e.target.value)}
                      className={`${controlBaseClass} min-h-10 bg-white tabular`}
                    />
                  </FieldLabel>
                </div>

                <div>
                  <p className="mb-2 text-xs font-semibold text-slate-700">
                    Pilih Karyawan Uji yang Menerima Bagian Borongan Ini:
                  </p>
                  {dataset.employees.length === 0 ? (
                    <p className="text-xs text-amber-700">
                      Tambahkan minimal 1 karyawan uji di tab &ldquo;1. Karyawan &amp; Tarif&rdquo; terlebih dahulu.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {dataset.employees.map((emp) => {
                        const checked = pwParticipantIds.includes(emp.id);
                        return (
                          <label
                            key={emp.id}
                            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                              checked
                                ? "border-brand-500 bg-brand-50 text-brand-800"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleParticipant(emp.id)}
                              className="h-3.5 w-3.5 accent-brand-600"
                            />
                            <span>
                              {emp.name} ({emp.id})
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                  <p className="mt-1.5 text-[11px] text-slate-500">
                    Tip: Anda bisa mengisi Jumlah Pekerja Tim = 17 lalu cukup centang 1 karyawan (mis. Asrianti) untuk langsung menguji pembagian 1/17 tanpa harus mengetik 17 nama satu per satu.
                  </p>
                </div>

                <div className="flex flex-col gap-3 border-t border-slate-200 pt-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700">
                    <span>
                      Nilai Bruto:{" "}
                      <strong className="tabular text-slate-900">
                        {formatRupiah(pieceworkPreview.gross)}
                      </strong>
                    </span>
                    <span>
                      Upah/Orang/Hari (tanpa bulat):{" "}
                      <strong className="tabular text-amber-800">
                        {formatRupiahUnrounded(pieceworkPreview.perWorker)}
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={pwNotes}
                      onChange={(e) => setPwNotes(e.target.value)}
                      placeholder="Catatan batch (opsional)"
                      className={`${controlBaseClass} min-h-9 bg-white text-xs sm:w-56`}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      disabled={dataset.employees.length === 0}
                    >
                      <Plus size={15} />
                      Tambah Borongan
                    </Button>
                  </div>
                </div>
              </form>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[820px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-2.5">Tanggal</th>
                      <th className="px-4 py-2.5">Produk</th>
                      <th className="px-4 py-2.5 text-right">Output × Tarif</th>
                      <th className="px-4 py-2.5 text-right">Bruto</th>
                      <th className="px-4 py-2.5 text-right">Tim</th>
                      <th className="px-4 py-2.5 text-right">
                        Bagian/Orang (Tanpa Bulat)
                      </th>
                      <th className="px-4 py-2.5">Peserta Uji</th>
                      <th className="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.batches.length === 0 ? (
                      <TableEmptyRow
                        colSpan={8}
                        title="Belum ada input batch borongan manual."
                      />
                    ) : (
                      result.batches.map((batch) => (
                        <tr key={batch.id}>
                          <td className="tabular px-4 py-2.5 text-slate-700">
                            {batch.workDate}
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="font-medium text-slate-900">
                              {batch.productLabel}
                            </p>
                            {batch.notes && (
                              <p className="text-xs text-slate-500">
                                {batch.notes}
                              </p>
                            )}
                          </td>
                          <td className="tabular px-4 py-2.5 text-right text-slate-700">
                            {batch.outputQuantity.toLocaleString("id-ID")}{" "}
                            {batch.outputUnit} × {formatRupiah(batch.rateApplied)}
                          </td>
                          <td className="tabular px-4 py-2.5 text-right font-medium text-slate-900">
                            {formatRupiah(batch.totalProductionValue)}
                          </td>
                          <td className="tabular px-4 py-2.5 text-right text-slate-700">
                            {batch.effectiveTeamSize} orang
                          </td>
                          <td className="tabular px-4 py-2.5 text-right font-semibold text-amber-800">
                            {formatRupiahUnrounded(batch.perWorkerUnrounded)}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-600">
                            {batch.participantEmployeeIds
                              .map((id) => employeeNameById.get(id) ?? id)
                              .join(", ")}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setDataset((prev) => ({
                                  ...prev,
                                  pieceworkBatches: prev.pieceworkBatches.filter(
                                    (b) => b.id !== batch.id,
                                  ),
                                }))
                              }
                            >
                              <Trash2 size={14} className="text-rose-600" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: PERPINDAHAN POSISI */}
          {activeTab === "transfers" && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddTransfer}
                className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <FieldLabel label="Tanggal Kerja" required>
                    <input
                      type="date"
                      required
                      value={trDate}
                      onChange={(e) => setTrDate(e.target.value)}
                      className={`${controlBaseClass} min-h-10 bg-white`}
                    />
                  </FieldLabel>

                  <FieldLabel label="Karyawan" required>
                    <select
                      value={trEmployeeId || dataset.employees[0]?.id || ""}
                      onChange={(e) => setTrEmployeeId(e.target.value)}
                      className={`${controlBaseClass} min-h-10 bg-white`}
                      disabled={dataset.employees.length === 0}
                    >
                      {dataset.employees.length === 0 ? (
                        <option value="">Tambah karyawan di Tab 1</option>
                      ) : (
                        dataset.employees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.id})
                          </option>
                        ))
                      )}
                    </select>
                  </FieldLabel>

                  <FieldLabel label="Posisi Awal" required>
                    <select
                      value={trFromPosCode}
                      onChange={(e) =>
                        handleTransferPositionChange(e.target.value, trToPosCode)
                      }
                      className={`${controlBaseClass} min-h-10 bg-white`}
                    >
                      <optgroup label="Harian Biasa">
                        {MANUAL_POSITION_OPTIONS.filter(
                          (p) => p.scheme === "daily_standard",
                        ).map((pos) => (
                          <option key={pos.code} value={pos.code}>
                            {pos.label} ({pos.shortCode})
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Harian Mesin">
                        {MANUAL_POSITION_OPTIONS.filter(
                          (p) => p.scheme === "daily_machine",
                        ).map((pos) => (
                          <option key={pos.code} value={pos.code}>
                            {pos.label} ({pos.shortCode})
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Borongan">
                        {MANUAL_POSITION_OPTIONS.filter((p) =>
                          isPieceworkPosition(p),
                        ).map((pos) => (
                          <option key={pos.code} value={pos.code}>
                            {pos.label} ({pos.shortCode})
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </FieldLabel>

                  <FieldLabel label="Posisi Tujuan (Pindah Ke)" required>
                    <select
                      value={trToPosCode}
                      onChange={(e) =>
                        handleTransferPositionChange(trFromPosCode, e.target.value)
                      }
                      className={`${controlBaseClass} min-h-10 bg-white`}
                    >
                      <optgroup label="Harian Biasa">
                        {MANUAL_POSITION_OPTIONS.filter(
                          (p) => p.scheme === "daily_standard",
                        ).map((pos) => (
                          <option key={pos.code} value={pos.code}>
                            {pos.label} ({pos.shortCode})
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Harian Mesin">
                        {MANUAL_POSITION_OPTIONS.filter(
                          (p) => p.scheme === "daily_machine",
                        ).map((pos) => (
                          <option key={pos.code} value={pos.code}>
                            {pos.label} ({pos.shortCode})
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Borongan">
                        {MANUAL_POSITION_OPTIONS.filter((p) =>
                          isPieceworkPosition(p),
                        ).map((pos) => (
                          <option key={pos.code} value={pos.code}>
                            {pos.label} ({pos.shortCode})
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </FieldLabel>
                </div>

                <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
                  <FieldLabel label="Jam Masuk (Mulai)" required>
                    <input
                      type="time"
                      required
                      value={trStartTime}
                      onChange={(e) => setTrStartTime(e.target.value)}
                      className={`${controlBaseClass} min-h-10 bg-white tabular`}
                    />
                  </FieldLabel>

                  <FieldLabel label="Jam Pindah Posisi" required>
                    <input
                      type="time"
                      required
                      value={trTransferTime}
                      onChange={(e) => setTrTransferTime(e.target.value)}
                      className={`${controlBaseClass} min-h-10 bg-white tabular`}
                    />
                  </FieldLabel>

                  <FieldLabel label="Jam Pulang (Selesai)" required>
                    <input
                      type="time"
                      required
                      value={trEndTime}
                      onChange={(e) => setTrEndTime(e.target.value)}
                      className={`${controlBaseClass} min-h-10 bg-white tabular`}
                    />
                  </FieldLabel>

                  <div className="sm:col-span-3 lg:col-span-2">
                    <FieldLabel label="Aturan Hitung Perpindahan" required>
                      <select
                        value={trRule}
                        onChange={(e) =>
                          setTrRule(e.target.value as ManualTransferRule)
                        }
                        className={`${controlBaseClass} min-h-10 bg-white`}
                      >
                        {(
                          Object.keys(
                            MANUAL_TRANSFER_RULE_META,
                          ) as ManualTransferRule[]
                        ).map((ruleKey) => (
                          <option key={ruleKey} value={ruleKey}>
                            {MANUAL_TRANSFER_RULE_META[ruleKey].label}
                          </option>
                        ))}
                      </select>
                    </FieldLabel>
                  </div>
                </div>

                <p className="text-xs text-slate-600">
                  {MANUAL_TRANSFER_RULE_META[trRule].description}
                </p>

                {(trFromIsPw || trToIsPw) && (
                  <div className="grid gap-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3 sm:grid-cols-2 lg:grid-cols-4">
                    {trFromIsPw && (
                      <>
                        <FieldLabel
                          label={`Output Awal — ${trFromPos.label} (${trFromPos.pieceworkVariant === "cinnamon_dus" ? "dus" : "zak"})`}
                          required
                        >
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            required
                            value={trFromQty}
                            onChange={(e) => setTrFromQty(e.target.value)}
                            placeholder="Contoh: 6033"
                            className={`${controlBaseClass} min-h-9 bg-white tabular`}
                          />
                        </FieldLabel>
                        <FieldLabel label="Jumlah Pekerja Tim Awal" required>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            required
                            value={trFromTeam}
                            onChange={(e) => setTrFromTeam(e.target.value)}
                            className={`${controlBaseClass} min-h-9 bg-white tabular`}
                          />
                        </FieldLabel>
                      </>
                    )}
                    {trToIsPw && (
                      <>
                        <FieldLabel
                          label={`Output Tujuan — ${trToPos.label} (${trToPos.pieceworkVariant === "cinnamon_dus" ? "dus" : "zak"})`}
                          required
                        >
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            required
                            value={trToQty}
                            onChange={(e) => setTrToQty(e.target.value)}
                            placeholder="Contoh: 6033"
                            className={`${controlBaseClass} min-h-9 bg-white tabular`}
                          />
                        </FieldLabel>
                        <FieldLabel label="Jumlah Pekerja Tim Tujuan" required>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            required
                            value={trToTeam}
                            onChange={(e) => setTrToTeam(e.target.value)}
                            className={`${controlBaseClass} min-h-9 bg-white tabular`}
                          />
                        </FieldLabel>
                      </>
                    )}
                  </div>
                )}

                <div className="flex flex-col gap-3 border-t border-slate-200 pt-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1 text-xs text-slate-700">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="neutral">
                        {trFromPos.shortCode} ({formatMinutesAsDuration(transferPreview.fromMinutes)})
                      </Badge>
                      <ArrowRight size={13} className="text-slate-400" />
                      <Badge tone="brand">
                        {trToPos.shortCode} ({formatMinutesAsDuration(transferPreview.toMinutes)})
                      </Badge>
                      <span>
                        Estimasi Kontribusi:{" "}
                        <strong className="tabular text-slate-900">
                          {transferPreview.pendingReview
                            ? "Menunggu Validasi HRD (Rp0)"
                            : formatRupiahUnrounded(
                                transferPreview.totalTransferRawAmount,
                              )}
                        </strong>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {transferPreview.explanation}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={trNotes}
                      onChange={(e) => setTrNotes(e.target.value)}
                      placeholder="Catatan perpindahan (opsional)"
                      className={`${controlBaseClass} min-h-9 bg-white text-xs sm:w-56`}
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      disabled={dataset.employees.length === 0}
                    >
                      <Plus size={15} />
                      Tambah Perpindahan
                    </Button>
                  </div>
                </div>
              </form>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[860px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-2.5">Tanggal</th>
                      <th className="px-4 py-2.5">Karyawan</th>
                      <th className="px-4 py-2.5">Rute &amp; Jam Perpindahan</th>
                      <th className="px-4 py-2.5">Aturan Hitung</th>
                      <th className="px-4 py-2.5 text-right">
                        Kontribusi (Tanpa Bulat)
                      </th>
                      <th className="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {result.transfers.length === 0 ? (
                      <TableEmptyRow
                        colSpan={6}
                        title="Belum ada input perpindahan posisi. Gunakan form di atas atau klik preset 'Perpindahan Posisi'."
                      />
                    ) : (
                      result.transfers.map((tr) => (
                        <tr key={tr.id}>
                          <td className="tabular px-4 py-2.5 text-slate-700">
                            {tr.workDate}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {employeeNameById.get(tr.employeeId) ??
                              tr.employeeId}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <Badge tone="neutral">
                                {tr.fromPosition.shortCode} · {tr.fromPosition.label} ({tr.startTime}–{tr.transferTime})
                              </Badge>
                              <ArrowRight size={13} className="text-slate-400" />
                              <Badge tone="brand">
                                {tr.toPosition.shortCode} · {tr.toPosition.label} ({tr.transferTime}–{tr.endTime})
                              </Badge>
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              {tr.notes || tr.explanation}
                            </p>
                          </td>
                          <td className="px-4 py-2.5 text-xs">
                            <Badge
                              tone={
                                tr.pendingReview
                                  ? "warning"
                                  : tr.transferCategory === "same_scheme"
                                    ? "success"
                                    : "info"
                              }
                            >
                              {MANUAL_TRANSFER_RULE_META[tr.rule].label}
                            </Badge>
                          </td>
                          <td className="tabular px-4 py-2.5 text-right font-semibold text-slate-900">
                            {tr.pendingReview ? (
                              <span className="text-amber-700">Validasi HRD</span>
                            ) : (
                              formatRupiahUnrounded(tr.totalTransferRawAmount)
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setDataset((prev) => ({
                                  ...prev,
                                  transfers: (prev.transfers ?? []).filter(
                                    (item) => item.id !== tr.id,
                                  ),
                                }))
                              }
                            >
                              <Trash2 size={14} className="text-rose-600" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: KOREKSI */}
          {activeTab === "adjustments" && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddAdjustment}
                className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-5"
              >
                <FieldLabel label="Karyawan" required>
                  <select
                    value={adjEmployeeId || dataset.employees[0]?.id || ""}
                    onChange={(e) => setAdjEmployeeId(e.target.value)}
                    className={`${controlBaseClass} min-h-10 bg-white`}
                    disabled={dataset.employees.length === 0}
                  >
                    {dataset.employees.length === 0 ? (
                      <option value="">Tambah karyawan di Tab 1</option>
                    ) : (
                      dataset.employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} ({emp.id})
                        </option>
                      ))
                    )}
                  </select>
                </FieldLabel>

                <FieldLabel label="Jenis Koreksi" required>
                  <select
                    value={adjType}
                    onChange={(e) =>
                      setAdjType(e.target.value as "addition" | "deduction")
                    }
                    className={`${controlBaseClass} min-h-10 bg-white`}
                  >
                    <option value="addition">Tambahan (+)</option>
                    <option value="deduction">Potongan (-)</option>
                  </select>
                </FieldLabel>

                <FieldLabel label="Nominal (Rp)" required>
                  <input
                    type="number"
                    min="1"
                    step="500"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    placeholder="Contoh: 25000"
                    className={`${controlBaseClass} min-h-10 bg-white tabular`}
                  />
                </FieldLabel>

                <FieldLabel label="Alasan">
                  <input
                    type="text"
                    value={adjReason}
                    onChange={(e) => setAdjReason(e.target.value)}
                    placeholder="Contoh: Lembur / kasbon"
                    className={`${controlBaseClass} min-h-10 bg-white`}
                  />
                </FieldLabel>

                <div className="flex items-end">
                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    fullWidth
                    disabled={dataset.employees.length === 0}
                  >
                    <Plus size={15} />
                    Tambah Koreksi
                  </Button>
                </div>
              </form>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[600px] border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                      <th className="px-4 py-2.5">Karyawan</th>
                      <th className="px-4 py-2.5">Jenis</th>
                      <th className="px-4 py-2.5">Alasan</th>
                      <th className="px-4 py-2.5 text-right">Nominal</th>
                      <th className="px-4 py-2.5 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dataset.adjustments.length === 0 ? (
                      <TableEmptyRow
                        colSpan={5}
                        title="Belum ada koreksi manual."
                      />
                    ) : (
                      dataset.adjustments.map((adj) => (
                        <tr key={adj.id}>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {employeeNameById.get(adj.employeeId) ??
                              adj.employeeId}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge
                              tone={
                                adj.type === "addition" ? "success" : "danger"
                              }
                            >
                              {adj.type === "addition"
                                ? "Tambahan (+)"
                                : "Potongan (-)"}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {adj.reason}
                          </td>
                          <td
                            className={`tabular px-4 py-2.5 text-right font-semibold ${
                              adj.type === "addition"
                                ? "text-emerald-700"
                                : "text-rose-700"
                            }`}
                          >
                            {adj.type === "addition" ? "+" : "-"}
                            {formatRupiah(adj.amount)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() =>
                                setDataset((prev) => ({
                                  ...prev,
                                  adjustments: prev.adjustments.filter(
                                    (a) => a.id !== adj.id,
                                  ),
                                }))
                              }
                            >
                              <Trash2 size={14} className="text-rose-600" />
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* LIVE RESULT TABLE */}
      <Card>
        <CardHeader
          title="Hasil Perhitungan Uji Manual — Tabel Gaji Karyawan"
          description="Menjumlahkan Harian Biasa + Harian Mesin + Borongan (tanpa pembulatan harian) + Koreksi, lalu dibulatkan 1 kali pada total akhir periode."
        />
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[1040px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th className="px-4 py-3">Karyawan</th>
                  <th className="px-4 py-3 text-right">Harian Biasa</th>
                  <th className="px-4 py-3 text-right">Harian Mesin</th>
                  <th className="px-4 py-3 text-right">
                    Borongan (Tanpa Bulat)
                  </th>
                  <th className="px-4 py-3 text-right">Koreksi</th>
                  <th className="px-4 py-3 text-right">Total Sebelum Bulat</th>
                  <th className="px-4 py-3 text-right">
                    Total Gaji Akhir (Dibulatkan)
                  </th>
                  <th className="px-4 py-3 text-right">Banding Excel HRD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.employees.length === 0 ? (
                  <TableEmptyRow
                    colSpan={8}
                    title="Belum ada data uji. Klik salah satu Skenario Uji Cepat di atas atau tambah karyawan di Tab 1."
                  />
                ) : (
                  result.employees.map((row) => (
                    <tr key={row.employeeId} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-slate-900">
                            {row.employeeName}
                          </p>
                          {row.transferCount > 0 && (
                            <Badge tone="info">
                              {row.transferCount}× pindah
                            </Badge>
                          )}
                          {row.pendingReviewCount > 0 && (
                            <Badge tone="warning">
                              {row.pendingReviewCount} validasi HRD
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{row.employeeId}</span> ·{" "}
                          {row.employeeRole}
                        </p>
                      </td>
                      <td className="tabular px-4 py-3 text-right">
                        {row.dailyStandardAmount > 0 ? (
                          <>
                            <p className="font-medium text-slate-900">
                              {formatRupiah(row.dailyStandardAmount)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {row.dailyStandardDays} hari
                            </p>
                          </>
                        ) : (
                          <span className="text-slate-400">Rp0</span>
                        )}
                      </td>
                      <td className="tabular px-4 py-3 text-right">
                        {row.dailyMachineAmount > 0 ? (
                          <>
                            <p className="font-medium text-slate-900">
                              {formatRupiah(row.dailyMachineAmount)}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {row.dailyMachineDays} hari @{" "}
                              {formatRupiah(row.machineRate)}
                            </p>
                          </>
                        ) : (
                          <span className="text-slate-400">Rp0</span>
                        )}
                      </td>
                      <td className="tabular px-4 py-3 text-right">
                        {row.pieceworkUnroundedAmount > 0 ? (
                          <>
                            <p className="font-medium text-amber-800">
                              {formatRupiahUnrounded(
                                row.pieceworkUnroundedAmount,
                              )}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {row.pieceworkBatchCount} batch
                            </p>
                          </>
                        ) : (
                          <span className="text-slate-400">Rp0</span>
                        )}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-slate-700">
                        {row.adjustmentAmount !== 0 ? (
                          formatRupiah(row.adjustmentAmount)
                        ) : (
                          <span className="text-slate-400">Rp0</span>
                        )}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-xs text-slate-600">
                        {formatRupiahUnrounded(row.totalRawPay)}
                      </td>
                      <td className="tabular px-4 py-3 text-right text-base font-bold text-slate-900">
                        {formatRupiah(row.totalRoundedPay)}
                      </td>
                      <td className="tabular px-4 py-3 text-right">
                        {row.excelMatchStatus === "match" ? (
                          <Badge tone="success">
                            <CheckCircle2 size={12} />
                            COCOK
                          </Badge>
                        ) : row.excelMatchStatus === "mismatch" ? (
                          <div className="inline-flex flex-col items-end gap-0.5">
                            <Badge tone="danger">
                              <XCircle size={12} />
                              SELISIH{" "}
                              {(row.excelDiff ?? 0) > 0 ? "+" : ""}
                              {formatRupiah(row.excelDiff ?? 0)}
                            </Badge>
                            <span className="text-[11px] text-slate-500">
                              Target: {formatRupiah(row.expectedExcelPay ?? 0)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {result.employees.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-slate-200 bg-slate-50 text-sm font-semibold text-slate-900">
                    <td className="px-4 py-3">
                      Total ({result.employees.length} karyawan)
                    </td>
                    <td className="tabular px-4 py-3 text-right">
                      {formatRupiah(result.totals.dailyStandardAmount)}
                    </td>
                    <td className="tabular px-4 py-3 text-right">
                      {formatRupiah(result.totals.dailyMachineAmount)}
                    </td>
                    <td className="tabular px-4 py-3 text-right text-amber-800">
                      {formatRupiahUnrounded(
                        result.totals.pieceworkAllocatedUnrounded,
                      )}
                    </td>
                    <td className="tabular px-4 py-3 text-right">
                      {formatRupiah(result.totals.adjustmentAmount)}
                    </td>
                    <td className="px-4 py-3" />
                    <td className="tabular px-4 py-3 text-right text-base font-bold">
                      {formatRupiah(result.totals.totalRoundedPay)}
                    </td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
