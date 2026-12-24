"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Factory,
  Sprout,
  UserCheck,
  UserPlus,
  UserX,
  Users,
  Warehouse,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import DashboardAttendanceOverview from "@/components/operations/DashboardAttendanceOverview";
import DevManualAttendanceModal from "@/components/operations/DevManualAttendanceModal";
import ExportActionBar from "@/components/operations/ExportActionBar";
import { useOperations } from "@/components/operations/OperationsProvider";
import { Badge, Button, PageHeader, StatCard } from "@/components/ui";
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
  buildDailyEmployeeAttendanceSummaries,
  buildEmployeeAttendanceChecklist,
} from "@/lib/attendance";

const PRODUCTION_EXTRA_TERMINAL_IDS = [
  HELPER_GUDANG_TERMINAL_ID,
  PLASTIC_PRESS_TERMINAL_ID,
  CLEANING_WORK_UNIT_TERMINAL_ID,
  SACK_FOLDING_TERMINAL_ID,
  PALLET_MATERIAL_TERMINAL_ID,
  HELPER_TECHNICIAN_TERMINAL_ID,
  TECHNICIAN_TERMINAL_ID,
  CHECKER_TERMINAL_ID,
  TRUCK_SWEEPING_TERMINAL_ID,
  SIFTING_TERMINAL_ID,
  FORKLIFT_TERMINAL_ID,
] as const;

interface AttendanceCardItem {
  id: string;
  href: string;
  title: string;
  code: string;
  countLabel: string;
  activeCount?: number;
  accentClass: string;
  iconBgClass: string;
  Icon: typeof UserCheck;
  needsMigration?: boolean;
}

export default function AttendanceCenterPage() {
  const { data, ready } = useOperations();
  const { authenticated, role, devManualToolsEnabled } = useAuthSession();
  const isDeveloper =
    authenticated && role === "developer" && devManualToolsEnabled;
  const [devManualOpen, setDevManualOpen] = useState(false);
  const today = getLocalDateString();

  const registeredTerminalIds = useMemo(
    () => new Set(data.terminals.map((t) => t.id)),
    [data.terminals],
  );

  const missingProductionWorkUnitTerminals = useMemo(
    () =>
      PRODUCTION_EXTRA_TERMINAL_IDS.filter(
        (id) => !registeredTerminalIds.has(id),
      ),
    [registeredTerminalIds],
  );

  const todayAttendance = useMemo(
    () => data.attendance.filter((record) => record.workDate === today),
    [data.attendance, today],
  );

  const todaySummaries = useMemo(
    () => buildDailyEmployeeAttendanceSummaries(todayAttendance),
    [todayAttendance],
  );

  const todayChecklist = useMemo(
    () => buildEmployeeAttendanceChecklist(data.employees, todayAttendance, today),
    [data.employees, todayAttendance, today],
  );
  const activeEmployeeCount = todayChecklist.length;
  const unrecordedEmployeeCount = todayChecklist.filter(
    (item) => item.status === "belum_absen",
  ).length;

  const morningEmployeeIds = useMemo(
    () =>
      new Set(
        todayAttendance
          .filter((r) => r.terminalId === GENERAL_ATTENDANCE_TERMINAL_ID)
          .map((r) => r.employeeId),
      ),
    [todayAttendance],
  );

  const assignedEmployeeIds = useMemo(
    () =>
      new Set(
        todayAttendance
          .filter(
            (r) =>
              r.divisionId === "production" ||
              (r.divisionId === "operations" &&
                r.terminalId !== GENERAL_ATTENDANCE_TERMINAL_ID),
          )
          .map((r) => r.employeeId),
      ),
    [todayAttendance],
  );

  const morningAssignedCount = Array.from(morningEmployeeIds).filter((id) =>
    assignedEmployeeIds.has(id),
  ).length;
  const waitingAssignmentCount = Math.max(
    0,
    morningEmployeeIds.size - morningAssignedCount,
  );
  const completedCheckOutCount = todaySummaries.filter(
    (item) => item.present && Boolean(item.lastCheckOutAt),
  ).length;

  const {
    warehouseTotal,
    workUnitTotal,
    workUnitActive,
    gardenerTotal,
    gardenerActive,
  } = useMemo(() => {
    const warehouseSet = new Set<string>();
    const unitAll = new Set<string>();
    const unitOpen = new Set<string>();
    const gardenerAll = new Set<string>();
    const gardenerOpen = new Set<string>();

    for (const record of todayAttendance) {
      if (record.terminalId === GARDENER_TERMINAL_ID) {
        gardenerAll.add(record.employeeId);
        if (!record.checkOutAt) gardenerOpen.add(record.employeeId);
        continue;
      }
      if (
        record.divisionId === "production" ||
        (record.divisionId === "operations" &&
          record.terminalId !== GENERAL_ATTENDANCE_TERMINAL_ID)
      ) {
        unitAll.add(record.employeeId);
        if (!record.checkOutAt) unitOpen.add(record.employeeId);
      }
      if (record.divisionId === "warehouse") {
        warehouseSet.add(record.employeeId);
      }
    }

    return {
      warehouseTotal: warehouseSet.size,
      workUnitTotal: unitAll.size,
      workUnitActive: unitOpen.size,
      gardenerTotal: gardenerAll.size,
      gardenerActive: gardenerOpen.size,
    };
  }, [todayAttendance]);

  const cards: AttendanceCardItem[] = [
    {
      id: GENERAL_ATTENDANCE_TERMINAL_ID,
      href: `/terminals/${GENERAL_ATTENDANCE_TERMINAL_ID}`,
      title: "Absensi Awal",
      code: "AWAL",
      countLabel: ready ? `${morningEmployeeIds.size} hadir` : "—",
      accentClass:
        "border-emerald-200 hover:border-emerald-400 hover:bg-emerald-50/30",
      iconBgClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
      Icon: UserCheck,
    },
    {
      id: "production-unified",
      href: "/attendance/production",
      title: "Absen Produksi",
      code: "PRD",
      countLabel: ready ? `${workUnitTotal} hadir` : "—",
      activeCount: ready ? workUnitActive : undefined,
      accentClass:
        "border-brand-200 hover:border-brand-400 hover:bg-brand-50/30",
      iconBgClass: "border-brand-200 bg-brand-50 text-brand-700",
      Icon: Factory,
      needsMigration: ready && missingProductionWorkUnitTerminals.length > 0,
    },
    {
      id: GARDENER_TERMINAL_ID,
      href: `/terminals/${GARDENER_TERMINAL_ID}`,
      title: "Tukang Kebun",
      code: "KBN",
      countLabel: ready ? `${gardenerTotal} hadir` : "—",
      activeCount: ready ? gardenerActive : undefined,
      accentClass:
        "border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/20",
      iconBgClass: "border-emerald-100 bg-emerald-50 text-emerald-700",
      Icon: Sprout,
      needsMigration: ready && !registeredTerminalIds.has(GARDENER_TERMINAL_ID),
    },
    {
      id: "TERM-WAREHOUSE-01",
      href: "/divisions/warehouse/attendance",
      title: "Gudang",
      code: "GDG",
      countLabel: ready ? `${warehouseTotal} hadir` : "—",
      accentClass:
        "border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/20",
      iconBgClass: "border-indigo-100 bg-indigo-50 text-indigo-700",
      Icon: Warehouse,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Pusat Kehadiran"
        title="Absensi Center"
        description="Pilih jenis absensi untuk scan kehadiran, pembagian, perpindahan kerja, dan pulang."
        backHref="/dashboard"
        backLabel="Kembali ke dashboard"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {isDeveloper && (
              <Button
                variant="primary"
                size="md"
                onClick={() => setDevManualOpen(true)}
              >
                <UserPlus size={15} />
                Input Manual (Dev)
              </Button>
            )}
            <ExportActionBar module="attendance" filters={{ date: today }} />
          </div>
        }
      />

      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Absensi Awal"
          value={ready ? morningEmployeeIds.size : "—"}
          note={ready ? `dari ${activeEmployeeCount} pegawai` : undefined}
          icon={<UserCheck size={18} />}
          tone="success"
        />
        <StatCard
          label="Masuk Unit Kerja"
          value={ready ? assignedEmployeeIds.size : "—"}
          icon={<Users size={18} />}
          tone="info"
        />
        <StatCard
          label="Belum Dibagi"
          value={ready ? waitingAssignmentCount : "—"}
          icon={<Clock3 size={18} />}
          tone={waitingAssignmentCount > 0 ? "warning" : "neutral"}
        />
        <StatCard
          label="Sudah Pulang"
          value={ready ? completedCheckOutCount : "—"}
          icon={<CheckCircle2 size={18} />}
          tone="brand"
        />
        <StatCard
          label="Belum Absen"
          value={ready ? unrecordedEmployeeCount : "—"}
          note={
            ready
              ? unrecordedEmployeeCount === 0
                ? "Semua sudah absen"
                : `dari ${activeEmployeeCount} pegawai`
              : undefined
          }
          icon={<UserX size={18} />}
          tone={unrecordedEmployeeCount > 0 ? "warning" : "success"}
        />
      </div>

      <section className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.Icon;
          return (
            <Link
              key={card.id}
              href={card.href}
              className={`group flex flex-col justify-between rounded-xl border bg-white p-4 shadow-xs transition-colors ${card.accentClass}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`grid h-10 w-10 place-items-center rounded-lg border ${card.iconBgClass}`}
                >
                  <Icon size={19} />
                </span>
                <div className="flex items-center gap-1.5">
                  {card.needsMigration && (
                    <Badge tone="warning">Migrasi DB</Badge>
                  )}
                  <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                    {card.code}
                  </span>
                </div>
              </div>

              <h3 className="mt-3.5 text-[15px] font-semibold text-slate-900">
                {card.title}
              </h3>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                <span className="tabular font-medium text-slate-600">
                  {card.countLabel}
                  {card.activeCount !== undefined && (
                    <span className="text-emerald-700">
                      {" "}
                      · {card.activeCount} aktif
                    </span>
                  )}
                </span>
                <ArrowRight
                  size={15}
                  className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-900"
                />
              </div>
            </Link>
          );
        })}
      </section>

      <DashboardAttendanceOverview
        attendance={data.attendance}
        employees={data.employees}
        today={today}
        ready={ready}
      />

      {isDeveloper && devManualOpen && (
        <DevManualAttendanceModal
          open
          onClose={() => setDevManualOpen(false)}
          defaultWorkDate={today}
        />
      )}
    </div>
  );
}
