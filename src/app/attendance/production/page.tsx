"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Clock3, Trash2, UserPlus, Users } from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import AttendanceBarcodeScanner, {
  type ScannerPositionOption,
} from "@/components/operations/AttendanceBarcodeScanner";
import DevManualAttendanceModal from "@/components/operations/DevManualAttendanceModal";
import ExportActionBar from "@/components/operations/ExportActionBar";
import { useOperations } from "@/components/operations/OperationsProvider";
import {
  buildEmployeeAttendanceChecklist,
  extractWorkMachineFromNotes,
  formatWorkClock,
  formatWorkDuration,
  getAttendanceCheckInAt,
  getAttendanceDurationMinutes,
  getAttendancePresenceLabel,
  getAttendanceUnitShortCode,
  getOperationalTerminalShortCode,
  getProductionAttendanceCompletionStatus,
  getProductionLineShortCode,
} from "@/lib/attendance";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  controlBaseClass,
  Pagination,
  SearchInput,
  TableEmptyRow,
  TableLoadingRow,
} from "@/components/ui";
import {
  CHECKER_TERMINAL_ID,
  CLEANING_WORK_UNIT_TERMINAL_ID,
  FORKLIFT_TERMINAL_ID,
  GARDENER_TERMINAL_ID,
  GENERAL_ATTENDANCE_TERMINAL_ID,
  getLocalDateString,
  HELPER_GUDANG_TERMINAL_ID,
  HELPER_TECHNICIAN_TERMINAL_ID,
  PALLET_MATERIAL_TERMINAL_ID,
  PLASTIC_PRESS_TERMINAL_ID,
  SACK_FOLDING_TERMINAL_ID,
  SIFTING_TERMINAL_ID,
  TECHNICIAN_TERMINAL_ID,
  TRUCK_SWEEPING_TERMINAL_ID,
} from "@/data/mockOperations";
import {
  attendanceRoleOptions,
  type AttendanceRecord,
  type AttendanceRole,
  type AttendanceTerminal,
  type ProductionTypeId,
} from "@/types/operations";

interface WorkPositionDefinition {
  terminalId: string;
  productionTypeId: ProductionTypeId | null;
  label: string;
  group: "Lini Produksi" | "Pekerjaan Lainnya";
  fallbackTerminal: AttendanceTerminal;
}

const WORK_POSITION_ORDER: WorkPositionDefinition[] = [
  {
    terminalId: "TERM-SAGU-01",
    productionTypeId: "sagu",
    label: "Produksi Sagu",
    group: "Lini Produksi",
    fallbackTerminal: {
      id: "TERM-SAGU-01",
      divisionId: "production",
      productionTypeId: "sagu",
      location: "Area Produksi Sagu",
    },
  },
  {
    terminalId: "TERM-TAPIOKA-1KG-01",
    productionTypeId: "tapioka-1kg",
    label: "Tapioka 1 kg",
    group: "Lini Produksi",
    fallbackTerminal: {
      id: "TERM-TAPIOKA-1KG-01",
      divisionId: "production",
      productionTypeId: "tapioka-1kg",
      location: "Area Produksi Tapioka 1 kg",
    },
  },
  {
    terminalId: "TERM-TAPIOKA-500G-01",
    productionTypeId: "tapioka-500gr",
    label: "Tapioka 500 gr",
    group: "Lini Produksi",
    fallbackTerminal: {
      id: "TERM-TAPIOKA-500G-01",
      divisionId: "production",
      productionTypeId: "tapioka-500gr",
      location: "Area Produksi Tapioka 500 gr",
    },
  },
  {
    terminalId: "TERM-TAPIOKA-200G-01",
    productionTypeId: "tapioka-200gr",
    label: "Tapioka 200 gr",
    group: "Lini Produksi",
    fallbackTerminal: {
      id: "TERM-TAPIOKA-200G-01",
      divisionId: "production",
      productionTypeId: "tapioka-200gr",
      location: "Area Produksi Tapioka 200 gr",
    },
  },
  {
    terminalId: "TERM-TAPIOKA-2KG-01",
    productionTypeId: "tapioka-2kg",
    label: "Tapioka 2 kg",
    group: "Lini Produksi",
    fallbackTerminal: {
      id: "TERM-TAPIOKA-2KG-01",
      divisionId: "production",
      productionTypeId: "tapioka-2kg",
      location: "Area Produksi Tapioka 2 kg",
    },
  },
  {
    terminalId: "TERM-MAIZENA-RK-01",
    productionTypeId: "maizena-rk",
    label: "Produksi Maizena RK",
    group: "Lini Produksi",
    fallbackTerminal: {
      id: "TERM-MAIZENA-RK-01",
      divisionId: "production",
      productionTypeId: "maizena-rk",
      location: "Area Produksi Maizena RK",
    },
  },
  {
    terminalId: "TERM-KAYU-MANIS-01",
    productionTypeId: "kayu-manis",
    label: "Produksi Kayu Manis",
    group: "Lini Produksi",
    fallbackTerminal: {
      id: "TERM-KAYU-MANIS-01",
      divisionId: "production",
      productionTypeId: "kayu-manis",
      location: "Area Produksi Kayu Manis",
    },
  },
  {
    terminalId: HELPER_GUDANG_TERMINAL_ID,
    productionTypeId: null,
    label: "Helper Gudang",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: HELPER_GUDANG_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Helper Gudang",
    },
  },
  {
    terminalId: PLASTIC_PRESS_TERMINAL_ID,
    productionTypeId: null,
    label: "Press Plastik",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: PLASTIC_PRESS_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Press Plastik",
    },
  },
  {
    terminalId: CLEANING_WORK_UNIT_TERMINAL_ID,
    productionTypeId: null,
    label: "Kebersihan",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: CLEANING_WORK_UNIT_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Kebersihan",
    },
  },
  {
    terminalId: SACK_FOLDING_TERMINAL_ID,
    productionTypeId: null,
    label: "Lipat Karung",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: SACK_FOLDING_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Lipat Karung",
    },
  },
  {
    terminalId: PALLET_MATERIAL_TERMINAL_ID,
    productionTypeId: null,
    label: "Pallet Bahan Baku",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: PALLET_MATERIAL_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Pallet Bahan Baku",
    },
  },
  {
    terminalId: HELPER_TECHNICIAN_TERMINAL_ID,
    productionTypeId: null,
    label: "Helper Teknisi",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: HELPER_TECHNICIAN_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Helper Teknisi",
    },
  },
  {
    terminalId: TECHNICIAN_TERMINAL_ID,
    productionTypeId: null,
    label: "Teknisi",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: TECHNICIAN_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Teknisi",
    },
  },
  {
    terminalId: CHECKER_TERMINAL_ID,
    productionTypeId: null,
    label: "Checker",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: CHECKER_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Checker",
    },
  },
  {
    terminalId: TRUCK_SWEEPING_TERMINAL_ID,
    productionTypeId: null,
    label: "Sapu Mobil",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: TRUCK_SWEEPING_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Sapu Mobil",
    },
  },
  {
    terminalId: SIFTING_TERMINAL_ID,
    productionTypeId: null,
    label: "Ayak",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: SIFTING_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Ayak",
    },
  },
  {
    terminalId: FORKLIFT_TERMINAL_ID,
    productionTypeId: null,
    label: "Forklift",
    group: "Pekerjaan Lainnya",
    fallbackTerminal: {
      id: FORKLIFT_TERMINAL_ID,
      divisionId: "operations",
      productionTypeId: null,
      location: "Forklift",
    },
  },
];

const PAGE_SIZE = 15;

function getPositionCode(item: WorkPositionDefinition): string {
  return (
    getProductionLineShortCode(item.productionTypeId) ??
    getOperationalTerminalShortCode(item.terminalId) ??
    item.terminalId
  );
}

function isUnifiedWorkRecord(record: AttendanceRecord): boolean {
  return (
    record.divisionId === "production" ||
    (record.divisionId === "operations" &&
      record.terminalId !== GENERAL_ATTENDANCE_TERMINAL_ID &&
      record.terminalId !== GARDENER_TERMINAL_ID)
  );
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

function formatDateTime(value: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(value);
}

function getAttendanceRoleLabel(role?: AttendanceRole) {
  return (
    attendanceRoleOptions.find((option) => option.value === role)?.label ?? "—"
  );
}

export default function ProductionAttendanceCenterPage() {
  const {
    data,
    ready,
    persistenceError,
    deleteAttendanceRecord,
  } = useOperations();
  const { authenticated, role, devManualToolsEnabled } = useAuthSession();
  const isDeveloper = authenticated && role === "developer";
  const showDevManual = isDeveloper && devManualToolsEnabled;
  const [devManualOpen, setDevManualOpen] = useState(false);
  const [selectedTerminalId, setSelectedTerminalId] = useState(
    HELPER_GUDANG_TERMINAL_ID,
  );
  const [filterTerminalId, setFilterTerminalId] = useState<string>("all");
  const [now, setNow] = useState<Date | null>(null);
  const [summaryDate, setSummaryDate] = useState(() => getLocalDateString());
  const [summaryTab, setSummaryTab] = useState<"recorded" | "pending">(
    "recorded",
  );
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [deletingRecordId, setDeletingRecordId] = useState("");
  const [actionFeedback, setActionFeedback] = useState<{
    success: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    const immediate = window.setTimeout(() => setNow(new Date()), 0);
    return () => {
      window.clearTimeout(immediate);
      window.clearInterval(timer);
    };
  }, []);

  const { positionOptions, missingPositions } = useMemo(() => {
    const terminalById = new Map(data.terminals.map((t) => [t.id, t]));
    const options: ScannerPositionOption[] = [];
    const missing: WorkPositionDefinition[] = [];

    for (const item of WORK_POSITION_ORDER) {
      const terminal = terminalById.get(item.terminalId);
      if (!terminal) {
        missing.push(item);
        options.push({
          terminal: item.fallbackTerminal,
          label: item.label,
          code: getPositionCode(item),
          group: item.group,
          disabled: true,
        });
        continue;
      }
      options.push({
        terminal,
        label: item.label,
        code: getPositionCode(item),
        group: item.group,
        disabled: false,
      });
    }
    return { positionOptions: options, missingPositions: missing };
  }, [data.terminals]);

  const activePosition =
    positionOptions.find((opt) => opt.terminal.id === selectedTerminalId) ??
    positionOptions.find((opt) => !opt.disabled) ??
    positionOptions[0] ??
    null;

  const today = now ? getLocalDateString(now) : summaryDate;

  const todayWorkScans = useMemo(
    () =>
      data.attendance
        .filter(
          (record) =>
            isUnifiedWorkRecord(record) &&
            record.workDate === today &&
            record.method === "barcode",
        )
        .sort((a, b) =>
          (b.checkOutAt ?? b.checkInAt ?? b.scannedAt).localeCompare(
            a.checkOutAt ?? a.checkInAt ?? a.scannedAt,
          ),
        ),
    [data.attendance, today],
  );

  const scannedEmployeeCount = new Set(
    todayWorkScans.map((record) => record.employeeId),
  ).size;
  const todayCheckedOutCount = todayWorkScans.filter((record) =>
    Boolean(record.checkOutAt),
  ).length;
  const latestSuccessfulScan = todayWorkScans[0];
  const latestEmployee = latestSuccessfulScan
    ? data.employees.find((emp) => emp.id === latestSuccessfulScan.employeeId)
    : undefined;
  const latestDuration = latestSuccessfulScan
    ? getAttendanceDurationMinutes(latestSuccessfulScan)
    : null;
  const testEmployee = data.employees.find((emp) => emp.isTestRecord);

  const selectedFilterItem = WORK_POSITION_ORDER.find(
    (item) => item.terminalId === filterTerminalId,
  );

  const summaryRecords = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return data.attendance
      .filter((record) => {
        if (!isUnifiedWorkRecord(record) || record.workDate !== summaryDate) {
          return false;
        }
        if (filterTerminalId !== "all") {
          const matchesTerminal = record.terminalId === filterTerminalId;
          const matchesProdType =
            selectedFilterItem?.productionTypeId &&
            record.productionTypeId === selectedFilterItem.productionTypeId;
          if (!matchesTerminal && !matchesProdType) {
            return false;
          }
        }
        if (!query) return true;
        const emp = data.employees.find((e) => e.id === record.employeeId);
        const code = getAttendanceUnitShortCode(record);
        return (
          emp?.name.toLocaleLowerCase().includes(query) ||
          emp?.id.toLocaleLowerCase().includes(query) ||
          code.toLocaleLowerCase().includes(query)
        );
      })
      .sort((a, b) =>
        getAttendanceCheckInAt(b).localeCompare(getAttendanceCheckInAt(a)),
      );
  }, [
    data.attendance,
    data.employees,
    filterTerminalId,
    search,
    selectedFilterItem,
    summaryDate,
  ]);

  const pendingEmployees = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return buildEmployeeAttendanceChecklist(
      data.employees,
      data.attendance,
      summaryDate,
    )
      .filter((item) => !item.hasWorkUnitAssignment && item.status !== "tidak_hadir")
      .filter(({ employee }) => {
        if (!query) return true;
        return [employee.name, employee.id, employee.barcode, employee.role]
          .join(" ")
          .toLocaleLowerCase()
          .includes(query);
      })
      .sort((a, b) => {
        // Show employees who already did Absensi Awal ("Belum Dibagi") first, then "Belum Absen"
        if (a.hasMorningCheckIn !== b.hasMorningCheckIn) {
          return a.hasMorningCheckIn ? -1 : 1;
        }
        return a.employee.name.localeCompare(b.employee.name, "id-ID");
      });
  }, [data.attendance, data.employees, search, summaryDate]);

  const activeTotalItems =
    summaryTab === "pending" ? pendingEmployees.length : summaryRecords.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalItems / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRecords = summaryRecords.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const paginatedPending = pendingEmployees.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const removeAttendanceRecord = async (record: AttendanceRecord) => {
    if (
      record.reviewedAt ||
      deletingRecordId ||
      !window.confirm(
        "Hapus posisi absensi produksi ini? Sesi sebelumnya (Absensi Awal / posisi sebelumnya) akan otomatis dibuka kembali agar pegawai bisa langsung diabsen ke posisi baru.",
      )
    ) {
      return;
    }

    setDeletingRecordId(record.id);
    try {
      await deleteAttendanceRecord(record.id);
      setActionFeedback({
        success: true,
        message:
          "Catatan posisi absensi berhasil dihapus. Anda dapat langsung mencatat posisi baru untuk pegawai tersebut.",
      });
    } catch (error) {
      setActionFeedback({
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Catatan absensi gagal dihapus.",
      });
    } finally {
      setDeletingRecordId("");
    }
  };

  if (!ready) {
    return (
      <p className="rounded-xl bg-white p-6 text-sm text-slate-600">
        Memuat konfigurasi terminal produksi...
      </p>
    );
  }
  if (persistenceError) {
    return (
      <p
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
      >
        {persistenceError}
      </p>
    );
  }
  if (!activePosition) {
    return (
      <p className="rounded-xl bg-white p-6 text-sm text-slate-600">
        Terminal absensi produksi belum terdaftar di database.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/attendance"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Kembali ke Absensi Center
        </Link>
      </div>

      <header className="rounded-xl bg-navy-900 p-5 text-white shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono text-xs font-medium uppercase tracking-wider text-brand-300">
            Absen Produksi & Unit Kerja
          </p>
          <span className="rounded-md border border-brand-400/40 bg-brand-500/20 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-brand-200">
            {activePosition.label} ({activePosition.code})
          </span>
          {activePosition.terminal.id === SIFTING_TERMINAL_ID && (
            <Link
              href="/divisions/production/forms/laporan-ayakan"
              className="rounded-md border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-100 transition-colors hover:bg-emerald-500/30"
            >
              Buka Laporan Ayakan →
            </Link>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
              Absen Produksi
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              Pilih posisi lini produksi atau pekerjaan lain di dropdown untuk scan masuk, pindah kerja, dan pulang. Pegawai wajib sudah melakukan Absensi Awal terlebih dahulu.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {showDevManual && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setDevManualOpen(true)}
              >
                <UserPlus size={14} />
                Input Manual (Dev)
              </Button>
            )}
            <p
              aria-live="off"
              className="tabular inline-flex items-center gap-2 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-100"
            >
              <Clock3 size={14} className="text-slate-300" aria-hidden="true" />
              {now ? formatDateTime(now) : "Memuat waktu..."}
            </p>
          </div>
        </div>
      </header>

      {missingPositions.length > 0 && (
        <Alert tone="warning">
          Posisi berikut memerlukan migrasi database (
          <code className="font-mono text-xs">
            20261224_technician_and_checker_terminals.sql
          </code>{" "}
          /{" "}
          <code className="font-mono text-xs">
            20261226_kayu_manis_and_pallet_material.sql
          </code>
          ):{" "}
          <strong>{missingPositions.map((item) => item.label).join(", ")}</strong>.
        </Alert>
      )}

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(290px,0.65fr)]">
        <AttendanceBarcodeScanner
          terminal={activePosition.terminal}
          testEmployee={isDeveloper ? testEmployee : undefined}
          positionOptions={positionOptions}
          onSelectTerminal={setSelectedTerminalId}
        />

        <div className="space-y-4">
          <Card className="border-emerald-200 bg-emerald-50/70">
            <CardContent className="p-5">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-lg border border-emerald-200 bg-white text-emerald-700">
                  <Users size={19} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-emerald-950">
                    Pegawai tercatat hari ini
                  </p>
                  <p className="tabular text-xs text-emerald-700">
                    Semua posisi · {today}
                  </p>
                </div>
              </div>
              <p className="tabular mt-4 text-4xl font-semibold tracking-tight text-emerald-950">
                {scannedEmployeeCount}
              </p>
              <p className="tabular mt-2 text-xs text-emerald-800">
                Sesi selesai / pindah: <strong>{todayCheckedOutCount}</strong> ·
                Sedang aktif:{" "}
                <strong>
                  {Math.max(0, todayWorkScans.length - todayCheckedOutCount)}
                </strong>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Scan terakhir
              </p>
              {latestSuccessfulScan && latestEmployee ? (
                <div className="mt-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base font-semibold text-slate-900">
                      {latestEmployee.name}
                    </p>
                    <Badge tone="brand">
                      {getAttendanceUnitShortCode(latestSuccessfulScan)}
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-slate-500">
                    {latestEmployee.id}
                  </p>
                  <div className="tabular space-y-1 pt-1.5 text-xs text-slate-700">
                    <p>
                      Masuk:{" "}
                      <strong className="text-emerald-700">
                        {formatTime(getAttendanceCheckInAt(latestSuccessfulScan))}
                      </strong>
                    </p>
                    <p>
                      Pulang:{" "}
                      <strong
                        className={
                          latestSuccessfulScan.checkOutAt
                            ? "text-blue-700"
                            : "text-amber-700"
                        }
                      >
                        {latestSuccessfulScan.checkOutAt
                          ? formatTime(latestSuccessfulScan.checkOutAt)
                          : "Sedang aktif"}
                      </strong>
                    </p>
                    {latestDuration !== null && (
                      <p>
                        Durasi:{" "}
                        <strong className="text-slate-900">
                          {formatWorkDuration(latestDuration)}
                        </strong>
                      </p>
                    )}
                  </div>
                  {latestSuccessfulScan.attendanceRole && (
                    <div className="pt-1">
                      <Badge tone="neutral">
                        {getAttendanceRoleLabel(
                          latestSuccessfulScan.attendanceRole,
                        )}
                      </Badge>
                    </div>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">
                  Belum ada scan hari ini.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      {actionFeedback && (
        <Alert tone={actionFeedback.success ? "success" : "danger"}>
          {actionFeedback.message}
        </Alert>
      )}

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-slate-900">
                Ringkasan Absen Produksi
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {summaryTab === "pending"
                  ? `${pendingEmployees.length} pegawai belum masuk lini / belum absen · ${summaryDate}`
                  : `${summaryRecords.length} catatan · ${
                      filterTerminalId === "all"
                        ? "Semua posisi"
                        : (selectedFilterItem?.label ?? filterTerminalId)
                    }`}
              </p>
            </div>
            <div
              className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs"
              role="tablist"
              aria-label="Filter status absen produksi"
            >
              <button
                type="button"
                role="tab"
                aria-selected={summaryTab === "recorded"}
                onClick={() => {
                  setSummaryTab("recorded");
                  setPage(1);
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  summaryTab === "recorded"
                    ? "bg-navy-900 text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Sudah Tercatat ({summaryRecords.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={summaryTab === "pending"}
                onClick={() => {
                  setSummaryTab("pending");
                  setPage(1);
                }}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                  summaryTab === "pending"
                    ? "bg-amber-600 text-white"
                    : pendingEmployees.length > 0
                      ? "text-amber-700 hover:bg-amber-50"
                      : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Belum Masuk / Absen ({pendingEmployees.length})
              </button>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <select
              value={filterTerminalId}
              onChange={(event) => {
                setFilterTerminalId(event.target.value);
                setPage(1);
              }}
              aria-label="Filter posisi pekerjaan"
              className={`${controlBaseClass} min-h-10 sm:w-52`}
            >
              <option value="all">Semua posisi</option>
              <optgroup label="Lini Produksi">
                {WORK_POSITION_ORDER.filter(
                  (item) => item.group === "Lini Produksi",
                ).map((item) => (
                  <option key={item.terminalId} value={item.terminalId}>
                    {item.label} ({getPositionCode(item)})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Pekerjaan Lainnya">
                {WORK_POSITION_ORDER.filter(
                  (item) => item.group === "Pekerjaan Lainnya",
                ).map((item) => (
                  <option key={item.terminalId} value={item.terminalId}>
                    {item.label} ({getPositionCode(item)})
                  </option>
                ))}
              </optgroup>
            </select>
            <input
              type="date"
              value={summaryDate}
              onChange={(event) => {
                setSummaryDate(event.target.value);
                setPage(1);
              }}
              aria-label="Tanggal ringkasan"
              className={`${controlBaseClass} min-h-10 sm:w-40`}
            />
            <SearchInput
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Cari nama, ID, atau kode..."
              aria-label="Cari pegawai di absen produksi"
              className="w-full sm:w-52"
            />
            <ExportActionBar
              module="attendance"
              filters={{
                date: summaryDate,
                division: selectedFilterItem?.productionTypeId
                  ? "production"
                  : undefined,
                productionType:
                  selectedFilterItem?.productionTypeId ?? undefined,
                search,
              }}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {summaryTab === "pending" ? (
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Pegawai</th>
                  <th className="px-4 py-3">Barcode</th>
                  <th className="px-4 py-3">Jabatan</th>
                  <th className="px-4 py-3">Absensi Awal</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!ready ? (
                  <TableLoadingRow
                    colSpan={5}
                    label="Memuat daftar pegawai..."
                  />
                ) : paginatedPending.length > 0 ? (
                  paginatedPending.map((item) => (
                    <tr
                      key={item.employee.id}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">
                          {item.employee.name}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {item.employee.id}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {item.employee.barcode}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {item.employee.role}
                      </td>
                      <td className="tabular px-4 py-3 text-xs text-slate-700">
                        {item.morningCheckInAt ? (
                          <span className="font-semibold text-emerald-700">
                            {formatWorkClock(item.morningCheckInAt)} WITA
                          </span>
                        ) : (
                          <span className="text-slate-400">Belum scan</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {item.hasMorningCheckIn ? (
                          <Badge tone="info" dot>
                            Belum Dibagi
                          </Badge>
                        ) : (
                          <Badge tone="warning" dot>
                            Belum Absen
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <TableEmptyRow
                    colSpan={5}
                    title="Semua pegawai sudah masuk unit kerja"
                    description="Tidak ada pegawai aktif yang belum tercatat pada tanggal ini."
                  />
                )}
              </tbody>
            </table>
          ) : (
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Pegawai</th>
                <th className="px-4 py-3">Posisi</th>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Jam Masuk</th>
                <th className="px-4 py-3">Jam Pulang</th>
                <th className="px-4 py-3">Durasi Kerja</th>
                <th className="px-4 py-3">Kehadiran</th>
                <th className="px-4 py-3">Kelengkapan</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!ready ? (
                <TableLoadingRow colSpan={9} label="Memuat data absensi..." />
              ) : paginatedRecords.length > 0 ? (
                paginatedRecords.map((record) => {
                  const employee = data.employees.find(
                    (emp) => emp.id === record.employeeId,
                  );
                  const checkInAt = getAttendanceCheckInAt(record);
                  const durationMinutes = getAttendanceDurationMinutes(record);
                  const completion =
                    getProductionAttendanceCompletionStatus(record);
                  const unitCode = getAttendanceUnitShortCode(record);

                  return (
                    <tr
                      key={record.id}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-slate-900">
                          {employee?.name ?? "Pegawai"}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {employee?.id ?? record.employeeId}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="brand">{unitCode}</Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{getAttendanceRoleLabel(record.attendanceRole)}</span>
                          {extractWorkMachineFromNotes(record.notes) && (
                            <span className="inline-flex items-center rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                              {extractWorkMachineFromNotes(record.notes)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="tabular px-4 py-3 font-medium text-slate-800">
                        {formatTime(checkInAt)}
                      </td>
                      <td className="tabular px-4 py-3 text-slate-700">
                        {record.checkOutAt
                          ? formatTime(record.checkOutAt)
                          : "—"}
                      </td>
                      <td className="tabular px-4 py-3 text-slate-700">
                        {formatWorkDuration(durationMinutes)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="success" dot>
                          {getAttendancePresenceLabel(record)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="space-y-0.5">
                          <Badge
                            tone={
                              completion === "complete" ? "info" : "warning"
                            }
                            dot
                          >
                            {completion === "complete"
                              ? "Lengkap"
                              : "Belum Lengkap"}
                          </Badge>
                          {record.notes && (
                            <p className="text-[11px] text-slate-500">
                              {record.notes}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {record.reviewedAt ? (
                            <span className="text-xs text-slate-400">
                              Sudah ditinjau
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={deletingRecordId === record.id}
                              onClick={() =>
                                void removeAttendanceRecord(record)
                              }
                              aria-label={`Hapus absensi ${employee?.name ?? record.employeeId}`}
                              title="Hapus posisi salah agar bisa langsung input posisi baru"
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <TableEmptyRow
                  colSpan={9}
                  title="Belum ada catatan absen produksi"
                  description="Pilih posisi di atas lalu pindai barcode pegawai."
                />
              )}
            </tbody>
          </table>
          )}
        </div>

        <Pagination
          page={safePage}
          pageSize={PAGE_SIZE}
          totalItems={activeTotalItems}
          onPageChange={setPage}
        />
      </Card>

      {showDevManual && devManualOpen && (
        <DevManualAttendanceModal
          open
          onClose={() => setDevManualOpen(false)}
          defaultTerminalId={activePosition.terminal.id}
          defaultWorkDate={summaryDate}
          onSaved={() =>
            setActionFeedback({
              success: true,
              message: "Absensi manual (Dev) berhasil disimpan.",
            })
          }
        />
      )}
    </div>
  );
}
