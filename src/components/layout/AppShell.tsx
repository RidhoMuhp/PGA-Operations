"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  ArchiveRestore,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Database,
  Factory,
  FileClock,
  Files,
  FlaskConical,
  Home,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Nfc,
  PackageOpen,
  QrCode,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import {
  attendanceTerminals,
  divisionName,
  divisions,
  isGeneralAttendanceTerminal,
  isOperationalWorkUnitTerminal,
  productionTypes,
} from "@/data/mockOperations";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import InternalChatWidget from "@/components/operations/InternalChatDrawer";
import { useOperations } from "@/components/operations/OperationsProvider";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { authRoleMeta, canRoleAccessPath } from "@/lib/authRoles";

type NavItem = {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  badgeKey?: "pendingApprovals";
};

const operationsNavigationGroups: { title: string; items: NavItem[] }[] = [
  {
    title: "Operasional",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      {
        label: "Absensi Awal",
        href: "/terminals/TERM-GENERAL-01",
        icon: QrCode,
      },
      {
        label: "Absensi Center",
        href: "/attendance",
        icon: UserCheck,
      },
      { label: "Produksi", href: "/divisions/production", icon: Factory },
      { label: "Semua Laporan", href: "/reports", icon: Files },
    ],
  },
  {
    title: "Review & Arsip",
    items: [
      {
        label: "Approval",
        href: "/approvals",
        icon: ClipboardCheck,
        badgeKey: "pendingApprovals",
      },
      { label: "Riwayat Laporan", href: "/reports/history", icon: FileClock },
      { label: "Vault Laporan", href: "/vault", icon: ArchiveRestore },
    ],
  },
  {
    title: "Sistem",
    items: [
      { label: "Master Data", href: "/master-data", icon: Database },
      { label: "Pengaturan", href: "/settings", icon: Settings },
    ],
  },
];

const payrollNavigationGroups: { title: string; items: NavItem[] }[] = [
  {
    title: "Penggajian",
    items: [
      { label: "Dashboard Gaji", href: "/payroll", icon: Wallet },
      { label: "Gaji Karyawan", href: "/payroll/employees", icon: Users },
      { label: "Uji Input Manual", href: "/payroll/manual-test", icon: FlaskConical },
      { label: "Master Tarif", href: "/payroll/rates", icon: SlidersHorizontal },
      { label: "Audit Gaji", href: "/payroll/audit", icon: ShieldCheck },
    ],
  },
];

const reportSlugLabels: Record<string, string> = {
  "pemakaian-benang": "Pemakaian Benang",
  "pemakaian-karung": "Pemakaian Karung",
  "pemakaian-bahan-baku-produksi": "Pemakaian Bahan Baku Produksi",
  "timbangan-hasil-produksi": "Timbangan Hasil Produksi",
  "laporan-ayakan": "Laporan Ayakan",
  "serah-terima-hasil-produksi": "Serah Terima Hasil Produksi",
  "perbaikan-kanji": "Serah Terima Kanji Perbaikan",
  "laporan-plastik-kardus-bekas": "Plastik / Kardus Bekas",
  "laporan-staff-gudang": "Laporan Staff Gudang",
  "laporan-penanggung-jawab": "Laporan Penanggung Jawab",
  "laporan-petugas-kebersihan": "Laporan Petugas Kebersihan",
};

interface Crumb {
  label: string;
  href?: string;
}

function emptySubscribe() {
  return () => {};
}

function useFormattedToday(): string {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  if (!isClient) return "";
  return new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationsRef = useRef<HTMLDivElement>(null);
  const currentDate = useFormattedToday();

  const {
    authEnforced,
    configStatus,
    authenticated,
    devManualToolsEnabled,
    role,
    label: roleLabel,
    shortLabel: roleShortLabel,
    refreshSession,
  } = useAuthSession();

  const activeRole = authenticated ? role : null;
  const activeRoleMeta = activeRole ? authRoleMeta[activeRole] : null;

  const {
    data,
    ready,
    persistenceError,
    notifications,
    toastNotification,
    dismissToastNotification,
    markNotificationsRead,
  } = useOperations();

  const unreadCount = notifications.filter((notification) => !notification.isRead).length;
  const pendingApprovalCount = useMemo(
    () =>
      data.reports.filter(
        (report) =>
          report.status === "submitted" || report.status === "under_review",
      ).length,
    [data.reports],
  );

  useEffect(() => {
    if (!notificationsOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (
        notificationsRef.current &&
        event.target instanceof Node &&
        !notificationsRef.current.contains(event.target)
      ) {
        setNotificationsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNotificationsOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [notificationsOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [mobileOpen]);

  async function handleLogout() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Sesi gagal ditutup.");
      await refreshSession();
      router.replace("/login");
      router.refresh();
    } catch {
      window.alert("Tidak dapat keluar. Coba muat ulang halaman.");
    }
  }

  function toggleNotifications() {
    if (!notificationsOpen) markNotificationsRead();
    setNotificationsOpen(!notificationsOpen);
  }

  const { title, breadcrumbs } = useMemo<{ title: string; breadcrumbs: Crumb[] }>(() => {
    if (pathname === "/dashboard") {
      return { title: "Dashboard Operasional", breadcrumbs: [{ label: "Dashboard" }] };
    }
    if (pathname === "/attendance") {
      return {
        title: "Absensi Center",
        breadcrumbs: [
          { label: "Dashboard", href: "/dashboard" },
          { label: "Absensi Center" },
        ],
      };
    }
    if (pathname === "/attendance/production") {
      return {
        title: "Absen Produksi",
        breadcrumbs: [
          { label: "Dashboard", href: "/dashboard" },
          { label: "Absensi Center", href: "/attendance" },
          { label: "Absen Produksi" },
        ],
      };
    }
    if (pathname === "/reports") {
      return {
        title: "Semua Laporan",
        breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Semua Laporan" }],
      };
    }
    if (pathname === "/reports/history") {
      return {
        title: "Riwayat Laporan",
        breadcrumbs: [
          { label: "Dashboard", href: "/dashboard" },
          { label: "Semua Laporan", href: "/reports" },
          { label: "Riwayat" },
        ],
      };
    }
    if (pathname === "/approvals") {
      return {
        title: "Approval Laporan",
        breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Approval" }],
      };
    }
    if (pathname === "/master-data") {
      return {
        title: "Master Data Pegawai",
        breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Master Data" }],
      };
    }
    if (pathname === "/vault") {
      return {
        title: "Vault Laporan",
        breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Vault Laporan" }],
      };
    }
    if (pathname === "/payroll") {
      return {
        title: "Dashboard Penggajian",
        breadcrumbs: [
          { label: "Home", href: "/home" },
          { label: "Penggajian" },
        ],
      };
    }
    if (pathname === "/payroll/employees") {
      return {
        title: "Gaji Karyawan",
        breadcrumbs: [
          { label: "Home", href: "/home" },
          { label: "Penggajian", href: "/payroll" },
          { label: "Gaji Karyawan" },
        ],
      };
    }
    if (pathname === "/payroll/manual-test") {
      return {
        title: "Uji Input Manual Penggajian",
        breadcrumbs: [
          { label: "Home", href: "/home" },
          { label: "Penggajian", href: "/payroll" },
          { label: "Uji Input Manual" },
        ],
      };
    }
    if (pathname === "/payroll/rates") {
      return {
        title: "Master Tarif & Aturan Gaji",
        breadcrumbs: [
          { label: "Home", href: "/home" },
          { label: "Penggajian", href: "/payroll" },
          { label: "Master Tarif" },
        ],
      };
    }
    if (pathname === "/payroll/audit") {
      return {
        title: "Audit Log Penggajian",
        breadcrumbs: [
          { label: "Home", href: "/home" },
          { label: "Penggajian", href: "/payroll" },
          { label: "Audit Log" },
        ],
      };
    }
    if (pathname.startsWith("/payroll/periods/")) {
      const segments = pathname.split("/").filter(Boolean);
      const periodId = segments[2];
      const isEmployeeDetail = segments[3] === "employees" && Boolean(segments[4]);
      if (isEmployeeDetail) {
        return {
          title: "Rincian Penggajian Karyawan",
          breadcrumbs: [
            { label: "Home", href: "/home" },
            { label: "Penggajian", href: "/payroll" },
            { label: "Detail Periode", href: `/payroll/periods/${periodId}` },
            { label: "Rincian Karyawan" },
          ],
        };
      }
      return {
        title: "Detail & Rekap Periode Penggajian",
        breadcrumbs: [
          { label: "Home", href: "/home" },
          { label: "Penggajian", href: "/payroll" },
          { label: "Detail Periode" },
        ],
      };
    }
    if (pathname === "/nfc-studio") {
      return {
        title: "PGA NFC Studio",
        breadcrumbs: [
          { label: "Home", href: "/home" },
          { label: "NFC Studio" },
        ],
      };
    }
    if (pathname === "/settings") {
      return {
        title: "Pengaturan Sistem",
        breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Pengaturan" }],
      };
    }
    if (pathname.startsWith("/terminals/")) {
      const terminalId = pathname.split("/")[2];
      const terminal = attendanceTerminals.find((item) => item.id === terminalId);
      const productionName = productionTypes.find(
        (type) => type.id === terminal?.productionTypeId,
      )?.name;
      const terminalTitle = isGeneralAttendanceTerminal(terminal)
        ? "Absensi Awal — Seluruh Pegawai"
        : isOperationalWorkUnitTerminal(terminal)
          ? `Absensi ${terminal?.location ?? "Unit Kerja"}`
          : (productionName ??
            (terminal ? `Absensi ${divisionName[terminal.divisionId]}` : "Terminal Absensi"));
      return {
        title: terminalTitle,
        breadcrumbs: [
          { label: "Dashboard", href: "/dashboard" },
          { label: "Absensi Center", href: "/attendance" },
          { label: terminalTitle },
        ],
      };
    }
    if (pathname.startsWith("/divisions/production/forms/")) {
      const slug = pathname.split("/")[4];
      const reportTitle =
        reportSlugLabels[slug] ?? "Form Laporan Produksi";
      return {
        title: reportTitle,
        breadcrumbs: [
          { label: "Dashboard", href: "/dashboard" },
          { label: "Produksi", href: "/divisions/production" },
          { label: reportTitle },
        ],
      };
    }
    if (pathname.startsWith("/divisions/production")) {
      const segments = pathname.split("/").filter(Boolean);
      const typeId = segments[2];
      const subSection = segments[3];
      const action = segments[4];
      const typeName =
        productionTypes.find((type) => type.id === typeId)?.name ?? "Workspace Produksi";

      if (!typeId) {
        return {
          title: "Divisi Produksi",
          breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: "Produksi" }],
        };
      }

      const crumbs: Crumb[] = [
        { label: "Dashboard", href: "/dashboard" },
        { label: "Produksi", href: "/divisions/production" },
      ];

      if (!subSection) {
        crumbs.push({ label: typeName });
        return { title: typeName, breadcrumbs: crumbs };
      }

      if (subSection === "attendance") {
        crumbs.push({ label: typeName, href: `/divisions/production/${typeId}` });
        crumbs.push({ label: "Absensi Terminal" });
        return { title: `Absensi ${typeName}`, breadcrumbs: crumbs };
      }
      if (subSection === "reports" && action === "new") {
        crumbs.push({
          label: typeName,
          href: `/divisions/production/${typeId}/reports`,
        });
        crumbs.push({ label: "Buat Laporan" });
        return { title: `Laporan Baru — ${typeName}`, breadcrumbs: crumbs };
      }
      if (subSection === "reports") {
        crumbs.push({ label: typeName });
        return { title: `Laporan ${typeName}`, breadcrumbs: crumbs };
      }
      crumbs.push({ label: typeName });
      return { title: typeName, breadcrumbs: crumbs };
    }
    if (pathname.startsWith("/divisions/")) {
      const segments = pathname.split("/").filter(Boolean);
      const divisionId = segments[1];
      const subSection = segments[2];
      const divName =
        divisions.find((division) => division.id === divisionId)?.name ?? "Workspace Divisi";
      if (subSection === "attendance") {
        return {
          title: `Absensi ${divName}`,
          breadcrumbs: [
            { label: "Dashboard", href: "/dashboard" },
            { label: divName, href: `/divisions/${divisionId}` },
            { label: "Absensi" },
          ],
        };
      }
      return {
        title: `Divisi ${divName}`,
        breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }, { label: divName }],
      };
    }
    if (pathname.startsWith("/reports/")) {
      const slug = pathname.split("/")[2];
      const reportTitle =
        reportSlugLabels[slug] ??
        productionTypes.find((type) => type.id === slug)?.name ??
        "Riwayat Laporan";
      return {
        title: reportTitle,
        breadcrumbs: [
          { label: "Dashboard", href: "/dashboard" },
          { label: "Semua Laporan", href: "/reports" },
          { label: reportTitle },
        ],
      };
    }
    return { title: "PGA Operations System", breadcrumbs: [{ label: "Dashboard", href: "/dashboard" }] };
  }, [pathname]);

  if (pathname === "/" || pathname === "/login" || pathname === "/home") {
    return <>{children}</>;
  }

  const isPayrollWorkspace = pathname.startsWith("/payroll");
  const isNfcWorkspace = pathname.startsWith("/nfc-studio");
  const hideSidebar = isNfcWorkspace;
  const activeNavigationGroups = isPayrollWorkspace
    ? payrollNavigationGroups
    : operationsNavigationGroups;

  const isNavActive = (href: string) => {
    if (href === "/dashboard") return pathname === "/dashboard";
    if (href === "/payroll") {
      return (
        pathname === "/payroll" || pathname.startsWith("/payroll/periods/")
      );
    }
    if (href === "/divisions/production") return pathname.startsWith("/divisions/production");
    if (href === "/reports") {
      return (
        pathname === "/reports" ||
        (pathname.startsWith("/reports/") && pathname !== "/reports/history")
      );
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const sidebarContent = (
    <aside
      className={`flex h-full w-[248px] flex-col text-white ${
        isPayrollWorkspace || isNfcWorkspace ? "bg-slate-900" : "bg-navy-900"
      }`}
    >
      <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/10 px-4">
        <Link
          href={
            isPayrollWorkspace
              ? "/payroll"
              : isNfcWorkspace
                ? "/nfc-studio"
                : "/dashboard"
          }
          onClick={() => setMobileOpen(false)}
          className="flex min-w-0 items-center gap-3 rounded-lg py-1 focus-visible:outline-white"
        >
          <div
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white shadow-sm ${
              isPayrollWorkspace
                ? "bg-emerald-600"
                : isNfcWorkspace
                  ? "bg-sky-600"
                  : "bg-brand-600"
            }`}
          >
            {isPayrollWorkspace ? (
              <Wallet size={19} strokeWidth={2} />
            ) : isNfcWorkspace ? (
              <Nfc size={19} strokeWidth={2} />
            ) : (
              <PackageOpen size={19} strokeWidth={2} />
            )}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-tight text-white">
              {isPayrollWorkspace
                ? "PGA Penggajian"
                : isNfcWorkspace
                  ? "PGA NFC Studio"
                  : "PGA Operations"}
            </p>
            <p className="truncate text-[11px] text-slate-400">
              PT Pancaran Gemilang Abadi
            </p>
          </div>
        </Link>
        {mobileOpen && (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white lg:hidden"
            aria-label="Tutup menu"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Portal Home Return Link */}
      <div className="border-b border-white/10 px-3 py-2.5">
        <Link
          href="/home"
          onClick={() => setMobileOpen(false)}
          className="flex min-h-9 items-center gap-2.5 rounded-lg bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/12 hover:text-white"
        >
          <Home size={15} className="shrink-0 text-slate-300" />
          <span className="truncate">Portal Home (Ganti Modul)</span>
        </Link>
      </div>

      <nav
        className="flex-1 space-y-5 overflow-y-auto px-3 py-4"
        aria-label="Navigasi utama"
      >
        {activeNavigationGroups.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items
                .filter(({ href }) => {
                  // Hilangkan seluruh menu Absensi untuk Staff Admin
                  if (
                    activeRole === "admin_staff" &&
                    (href === "/attendance" ||
                      href === "/terminals/TERM-GENERAL-01")
                  ) {
                    return false;
                  }
                  // Menu Uji Input Manual Penggajian khusus Developer di non-Production
                  if (
                    href === "/payroll/manual-test" &&
                    (!devManualToolsEnabled ||
                      !canRoleAccessPath(activeRole, href))
                  ) {
                    return false;
                  }
                  return true;
                })
                .map(({ label, href, icon: Icon, badgeKey }) => {
                const allowed = canRoleAccessPath(activeRole, href);
                const active = allowed && isNavActive(href);
                const badgeCount =
                  allowed && badgeKey === "pendingApprovals" && ready
                    ? pendingApprovalCount
                    : 0;

                if (!allowed) {
                  return (
                    <div
                      key={href}
                      aria-disabled="true"
                      title={
                        authenticated
                          ? "Fitur terkunci untuk level akses Anda"
                          : "Login diperlukan untuk mengakses fitur ini"
                      }
                      className="flex min-h-10 cursor-not-allowed select-none items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-500 transition-colors hover:bg-slate-700/45 hover:text-slate-400"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon
                          size={17}
                          strokeWidth={1.85}
                          className="shrink-0 opacity-55"
                        />
                        <span className="truncate line-through decoration-slate-400/80">
                          {label}
                        </span>
                      </span>
                      <Lock
                        size={13}
                        aria-hidden="true"
                        className="shrink-0 text-slate-500"
                      />
                    </div>
                  );
                }

                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-10 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                      active
                        ? "bg-brand-600 text-white shadow-xs"
                        : "text-slate-300 hover:bg-white/8 hover:text-white"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon size={17} strokeWidth={1.85} className="shrink-0" />
                      <span className="truncate">{label}</span>
                    </span>
                    {badgeCount > 0 && (
                      <span
                        className={`tabular inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                          active
                            ? "bg-white/20 text-white"
                            : "bg-amber-400/20 text-amber-300"
                        }`}
                      >
                        {badgeCount > 99 ? "99+" : badgeCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-3">
        <div className="flex items-center gap-2.5 rounded-lg bg-white/5 px-3 py-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-navy-700 text-emerald-400">
            <ShieldCheck size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-slate-200">
              {authenticated && roleLabel ? roleLabel : "Dashboard Umum"}
            </p>
            <p className="truncate text-[11px] text-slate-400">
              {authenticated && activeRoleMeta
                ? `Level ${activeRoleMeta.level} · Sesi aktif`
                : "Mode baca saja"}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen bg-canvas lg:flex">
      {!hideSidebar && (
        <div className="fixed inset-y-0 left-0 z-30 hidden lg:block">
          {sidebarContent}
        </div>
      )}

      {!hideSidebar && mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Tutup navigasi"
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full w-[248px] shadow-2xl">
            {sidebarContent}
          </div>
        </div>
      )}

      <div
        className={`flex min-h-screen w-full min-w-0 flex-col ${
          hideSidebar ? "" : "lg:pl-[248px]"
        }`}
      >
        <header className="sticky top-0 z-20 flex min-h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-xs md:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            {hideSidebar ? (
              <Link
                href="/home"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Home size={15} aria-hidden="true" />
                <span>Home</span>
              </Link>
            ) : (
              <button
                type="button"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 lg:hidden"
                onClick={() => setMobileOpen(true)}
                aria-label="Buka navigasi"
              >
                <Menu size={19} />
              </button>
            )}
            <div className="min-w-0">
              {breadcrumbs.length > 1 && (
                <nav
                  aria-label="Breadcrumb"
                  className="mb-0.5 hidden items-center gap-1 text-xs text-slate-500 sm:flex"
                >
                  {breadcrumbs.map((crumb, index) => {
                    const isLast = index === breadcrumbs.length - 1;
                    return (
                      <span key={`${crumb.label}-${index}`} className="inline-flex items-center gap-1">
                        {index > 0 && (
                          <ChevronRight size={12} className="text-slate-400" aria-hidden="true" />
                        )}
                        {crumb.href && !isLast ? (
                          <Link
                            href={crumb.href}
                            className="transition-colors hover:text-brand-700"
                          >
                            {crumb.label}
                          </Link>
                        ) : (
                          <span className={isLast ? "font-medium text-slate-700" : ""}>
                            {crumb.label}
                          </span>
                        )}
                      </span>
                    );
                  })}
                </nav>
              )}
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {currentDate && (
              <div className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 xl:inline-flex">
                <CalendarDays size={14} className="text-slate-400" aria-hidden="true" />
                <span className="capitalize">{currentDate}</span>
              </div>
            )}

            <InternalChatWidget />

            <div className="relative" ref={notificationsRef}>
              <button
                type="button"
                aria-label={`Notifikasi${unreadCount ? `, ${unreadCount} belum dibaca` : ""}`}
                aria-expanded={notificationsOpen}
                aria-controls="notification-list"
                title="Notifikasi"
                onClick={toggleNotifications}
                className="relative grid h-9 w-9 place-items-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                <Bell size={17} />
                {unreadCount > 0 && (
                  <span className="tabular absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-brand-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>
              {notificationsOpen && (
                <section
                  id="notification-list"
                  aria-label="Daftar notifikasi"
                  className="absolute right-0 top-11 z-30 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                    <h2 className="text-sm font-semibold text-slate-900">Notifikasi</h2>
                    <span className="text-xs text-slate-500">
                      {notifications.length} aktivitas
                    </span>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="px-4 py-8 text-center text-sm text-slate-500">
                      Belum ada notifikasi sesi ini.
                    </p>
                  ) : (
                    <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                      {notifications.slice(0, 10).map((notification) => (
                        <li key={notification.id} className="px-4 py-3 hover:bg-slate-50/70">
                          <p className="text-sm font-medium text-slate-900">
                            {notification.message}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-600">
                            {notification.reportName}
                          </p>
                          <time
                            dateTime={notification.createdAt}
                            className="tabular mt-1 block text-[11px] text-slate-400"
                          >
                            {new Intl.DateTimeFormat("id-ID", {
                              dateStyle: "short",
                              timeStyle: "short",
                            }).format(new Date(notification.createdAt))}
                          </time>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </div>

            <div className="hidden h-5 w-px bg-slate-200 sm:block" aria-hidden="true" />

            {!authEnforced ? (
              <div className="flex items-center gap-2">
                <Badge
                  tone="warning"
                  dot
                  className="hidden sm:inline-flex"
                >
                  {configStatus === "password_too_short"
                    ? "Password env < 8 karakter"
                    : configStatus === "duplicate_passwords"
                      ? "Password antar level duplikat"
                      : configStatus === "missing_secret"
                        ? "Auth secret < 32 karakter"
                        : "Mode Dev (Auth Nonaktif)"}
                </Badge>
                <Link
                  href="/login"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <LogIn size={15} />
                  <span>Login</span>
                </Link>
              </div>
            ) : authenticated && activeRoleMeta ? (
              <>
                <div className="hidden items-center gap-2.5 sm:flex">
                  <Badge tone={activeRoleMeta.badgeTone} dot>
                    {roleShortLabel ?? activeRoleMeta.shortLabel}
                  </Badge>
                </div>

                <button
                  aria-label="Keluar"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  onClick={handleLogout}
                  title="Keluar dari sistem"
                  type="button"
                >
                  <LogOut size={15} />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700"
              >
                <LogIn size={15} />
                <span>Masuk</span>
              </Link>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 md:p-6 lg:p-7">
          {persistenceError && (
            <Alert tone="warning" className="mb-5">
              {persistenceError}
            </Alert>
          )}
          {children}
        </main>
      </div>

      {toastNotification && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-[60] flex max-w-[calc(100vw-2.5rem)] items-start gap-3 rounded-xl border border-emerald-200 bg-white px-4 py-3 shadow-lg"
        >
          <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={17} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">
              {toastNotification.message}
            </p>
            <p className="mt-0.5 truncate text-xs text-slate-600">
              {toastNotification.reportName}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup notifikasi"
            onClick={dismissToastNotification}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
