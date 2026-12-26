"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  ArrowRight,
  CalendarDays,
  Factory,
  FileText,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Nfc,
  QrCode,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import InternalChatWidget from "@/components/operations/InternalChatDrawer";
import { useOperations } from "@/components/operations/OperationsProvider";
import ReportDetail from "@/components/reports/ReportDetail";
import ReportStatusBadge from "@/components/reports/ReportStatusBadge";
import { Badge } from "@/components/ui/Badge";
import {
  attendanceTerminals,
  getLocalDateString,
} from "@/data/mockOperations";
import {
  authRoleMeta,
  canRoleAccessPath,
  OPERATIONAL_ROLES,
} from "@/lib/authRoles";
import type { OperationsReport } from "@/types/operations";

interface LauncherSearchApp {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  keywords: string[];
}

interface SearchShortcut {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  keywords: string[];
  group: "Halaman & Form" | "Terminal Absensi";
}

const launcherApps: LauncherSearchApp[] = [
  {
    id: "dashboard",
    label: "Produksi (Dashboard)",
    subtitle: "KPI & ringkasan operasional produksi",
    href: "/dashboard",
    keywords: ["dashboard", "kpi", "ringkasan", "grafik", "overview", "home", "produksi"],
  },
  {
    id: "attendance-center",
    label: "Absensi Center",
    subtitle: "Apel pagi & absen produksi",
    href: "/attendance",
    keywords: ["absen", "absensi", "barcode", "apel", "hadir", "pulang"],
  },
  {
    id: "sagu",
    label: "Sagu Mutiara",
    subtitle: "Absensi & laporan Sagu",
    href: "/divisions/production/sagu",
    keywords: ["sagu", "mutiara", "produksi", "merpati"],
  },
  {
    id: "tapioka",
    label: "Tepung Tapioka",
    subtitle: "Produksi & absensi Tapioka",
    href: "/divisions/production/tapioka-1kg",
    keywords: ["tapioka", "tepung", "kanji", "1kg", "500gr", "200gr", "2kg"],
  },
  {
    id: "maizena",
    label: "Tepung Maizena",
    subtitle: "Produksi Maizena & RK",
    href: "/divisions/production/maizena-rk",
    keywords: ["maizena", "rk", "rumah kelinci", "jagung"],
  },
  {
    id: "kayu-manis",
    label: "Produksi Kayu Manis",
    subtitle: "Kayu Manis Jangkar & Bumbu Spekuk",
    href: "/divisions/production/kayu-manis",
    keywords: ["kayu manis", "spekuk", "jangkar", "cengkeh", "pala", "kapulaga", "produksi"],
  },
  {
    id: "production-hub",
    label: "Workspace Produksi",
    subtitle: "Semua lini produksi",
    href: "/divisions/production",
    keywords: ["produksi", "lini", "pabrik", "workspace"],
  },
  {
    id: "warehouse",
    label: "Gudang",
    subtitle: "Benang, karung & serah terima",
    href: "/divisions/warehouse",
    keywords: ["gudang", "warehouse", "benang", "karung", "serah terima", "stok"],
  },
  {
    id: "cleaning",
    label: "Kebersihan",
    subtitle: "Absensi & area kebersihan",
    href: "/divisions/cleaning",
    keywords: ["kebersihan", "cleaning", "sanitasi"],
  },
  {
    id: "operations-div",
    label: "Operasional",
    subtitle: "Barang bekas & pengawasan",
    href: "/divisions/operations",
    keywords: ["operasional", "plastik", "kardus", "bekas", "limbah"],
  },
  {
    id: "payroll-dashboard",
    label: "Dashboard Penggajian",
    subtitle: "Harian, borongan & rekap gaji",
    href: "/payroll",
    keywords: ["payroll", "gaji", "penggajian", "borongan", "harian", "hrd"],
  },
  {
    id: "payroll-employees",
    label: "Gaji Karyawan",
    subtitle: "Tabel gaji semua karyawan per periode",
    href: "/payroll/employees",
    keywords: ["gaji karyawan", "tabel gaji", "karyawan", "payroll", "penggajian", "hrd"],
  },
  {
    id: "payroll-manual-test",
    label: "Uji Input Manual Gaji",
    subtitle: "Form sandbox uji input & simulasi perhitungan gaji",
    href: "/payroll/manual-test",
    keywords: ["uji manual", "simulasi", "sandbox", "input manual", "gaji", "payroll", "penggajian", "hrd"],
  },
  {
    id: "payroll-rates",
    label: "Master Tarif Gaji",
    subtitle: "Tarif harian & borongan HRD",
    href: "/payroll/rates",
    keywords: ["tarif", "master tarif", "harian biasa", "harian mesin", "kanji", "kayu manis", "penggajian", "hrd"],
  },
  {
    id: "payroll-audit",
    label: "Audit Penggajian",
    subtitle: "Riwayat & integritas data gaji",
    href: "/payroll/audit",
    keywords: ["audit", "log", "riwayat gaji", "payroll", "penggajian", "hrd"],
  },
  {
    id: "all-reports",
    label: "Semua Laporan",
    subtitle: "Daftar lintas divisi",
    href: "/reports",
    keywords: ["laporan", "semua laporan", "report", "export"],
  },
  {
    id: "approvals",
    label: "Approval",
    subtitle: "Tinjau & setujui laporan",
    href: "/approvals",
    keywords: ["approval", "persetujuan", "review", "revisi", "setujui"],
  },
  {
    id: "report-history",
    label: "Riwayat Laporan",
    subtitle: "Arsip laporan operasional",
    href: "/reports/history",
    keywords: ["riwayat", "arsip", "history", "export"],
  },
  {
    id: "vault",
    label: "Vault Laporan",
    subtitle: "Pulihkan laporan terhapus",
    href: "/vault",
    keywords: ["vault", "hapus", "pulihkan", "restore", "trash"],
  },
  {
    id: "master-data",
    label: "Master Data",
    subtitle: "Pegawai & barcode Code 128",
    href: "/master-data",
    keywords: ["master", "pegawai", "karyawan", "staff", "teknisi", "barcode"],
  },
  {
    id: "nfc-studio",
    label: "PGA NFC Studio",
    subtitle: "Manajemen kartu & reader NFC",
    href: "/nfc-studio",
    keywords: ["nfc", "kartu", "card", "reader", "biofinger", "studio", "uid"],
  },
  {
    id: "settings",
    label: "Pengaturan",
    subtitle: "Konfigurasi sistem PGA",
    href: "/settings",
    keywords: ["pengaturan", "settings", "sistem", "konfigurasi"],
  },
];

const quickFormShortcuts: SearchShortcut[] = [
  {
    id: "form-bahan-baku",
    label: "Pemakaian Bahan Baku Produksi",
    subtitle: "Form harian SPM, CAM, Mekar Mas, Sagu, Tereos",
    href: "/divisions/production/forms/pemakaian-bahan-baku-produksi",
    keywords: ["bahan baku", "spm", "cam", "mekar mas", "tereos", "palet"],
    group: "Halaman & Form",
  },
  {
    id: "form-timbangan",
    label: "Timbangan Hasil Produksi",
    subtitle: "Form pencatatan palet & zak hasil produksi",
    href: "/divisions/production/forms/timbangan-hasil-produksi",
    keywords: ["timbangan", "zak", "palet", "hasil produksi"],
    group: "Halaman & Form",
  },
  {
    id: "form-ayakan",
    label: "Laporan Ayakan",
    subtitle: "Form merek, kanji/zak, staff ayakan, dan hasil ayakan",
    href: "/divisions/production/forms/laporan-ayakan",
    keywords: ["ayak", "ayakan", "kanji", "merek", "zak", "hasil ayakan"],
    group: "Halaman & Form",
  },
  {
    id: "form-benang",
    label: "Pemakaian Benang",
    subtitle: "Form stok benang 11 mesin & warna",
    href: "/divisions/production/forms/pemakaian-benang",
    keywords: ["benang", "mesin", "warna", "gudang"],
    group: "Halaman & Form",
  },
  {
    id: "form-karung",
    label: "Pemakaian Karung",
    subtitle: "Form stok karung 11 mesin",
    href: "/divisions/production/forms/pemakaian-karung",
    keywords: ["karung", "mesin", "gudang"],
    group: "Halaman & Form",
  },
  {
    id: "form-serah-terima",
    label: "Serah Terima Hasil Produksi",
    subtitle: "Form serah terima produksi ke gudang",
    href: "/divisions/production/forms/serah-terima-hasil-produksi",
    keywords: ["serah terima", "handover", "gudang"],
    group: "Halaman & Form",
  },
  {
    id: "form-perbaikan-kanji",
    label: "Serah Terima Kanji Perbaikan",
    subtitle: "Form repack kanji perbaikan ke gudang barang jadi",
    href: "/divisions/production/forms/perbaikan-kanji",
    keywords: ["kanji", "perbaikan", "rework", "repack"],
    group: "Halaman & Form",
  },
  {
    id: "form-plastik-kardus",
    label: "Laporan Plastik / Kardus Bekas",
    subtitle: "Form harian barang bekas (karung, kardus, plastik)",
    href: "/divisions/production/forms/laporan-plastik-kardus-bekas",
    keywords: ["plastik", "kardus", "bekas", "limbah", "waste"],
    group: "Halaman & Form",
  },
  {
    id: "absen-gudang",
    label: "Absensi Gudang",
    subtitle: "Form manual & barcode staf gudang",
    href: "/divisions/warehouse/attendance",
    keywords: ["absen", "absensi", "gudang", "hadir", "izin", "sakit"],
    group: "Halaman & Form",
  },
  {
    id: "absen-kebersihan",
    label: "Absensi Kebersihan",
    subtitle: "Form manual & barcode petugas kebersihan",
    href: "/divisions/cleaning/attendance",
    keywords: ["absen", "absensi", "kebersihan", "cleaning"],
    group: "Halaman & Form",
  },
  ...attendanceTerminals.map((terminal) => ({
    id: `terminal-${terminal.id}`,
    label: `Terminal ${terminal.location}`,
    subtitle: `${terminal.id} · Scan barcode masuk/pulang`,
    href: `/terminals/${encodeURIComponent(terminal.id)}`,
    keywords: ["terminal", "absen", "absensi", "barcode", "scan", terminal.id, terminal.location],
    group: "Terminal Absensi" as const,
  })),
];

const editableReportSlugs = [
  "pemakaian-benang",
  "pemakaian-karung",
  "pemakaian-bahan-baku-produksi",
  "timbangan-hasil-produksi",
  "laporan-ayakan",
  "serah-terima-hasil-produksi",
  "perbaikan-kanji",
  "laporan-plastik-kardus-bekas",
];

type OmniSearchItem =
  | {
      kind: "route";
      id: string;
      label: string;
      subtitle: string;
      href: string;
      group: string;
      allowed: boolean;
    }
  | {
      kind: "employee";
      id: string;
      label: string;
      subtitle: string;
      href: string;
      allowed: boolean;
    }
  | {
      kind: "report";
      id: string;
      label: string;
      subtitle: string;
      report: OperationsReport;
      allowed: boolean;
    };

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

export default function HomeLauncher({
  isPreview = true,
}: {
  isPreview?: boolean;
}) {
  const router = useRouter();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedReport, setSelectedReport] = useState<OperationsReport | null>(
    null,
  );
  const currentDate = useFormattedToday();

  const {
    authEnforced,
    authenticated,
    devManualToolsEnabled,
    role,
    shortLabel: roleShortLabel,
    refreshSession,
  } = useAuthSession();

  const activeRole = authenticated ? role : null;
  const activeRoleMeta = activeRole ? authRoleMeta[activeRole] : null;
  const isAdminStaff = activeRole === "admin_staff";
  const canAccessPayroll = canRoleAccessPath(activeRole, "/payroll");
  const canAccessNfcStudio = canRoleAccessPath(activeRole, "/nfc-studio");
  const showNfcStudioFooterLink = authenticated && canAccessNfcStudio;
  const canAccessAbsensiAwal = canRoleAccessPath(
    activeRole,
    "/terminals/TERM-GENERAL-01",
  );
  const showAbsensiAwalCard = canAccessAbsensiAwal;
  const showPenggajianCard = authenticated && canAccessPayroll;
  const visiblePortalCardCount =
    1 + (showAbsensiAwalCard ? 1 : 0) + (showPenggajianCard ? 1 : 0);
  const canEditReports = Boolean(
    activeRole && OPERATIONAL_ROLES.includes(activeRole),
  );
  const canDeleteReports = Boolean(activeRole);

  const { data, ready, deleteReport, deleteWasteReport } = useOperations();
  const today = getLocalDateString();

  const pendingApprovalCount = useMemo(
    () =>
      data.reports.filter(
        (report) =>
          report.status === "submitted" || report.status === "under_review",
      ).length,
    [data.reports],
  );

  const todayAttendanceCount = useMemo(
    () => data.attendance.filter((record) => record.workDate === today).length,
    [data.attendance, today],
  );

  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();

  const omniResults = useMemo<OmniSearchItem[]>(() => {
    if (!normalizedQuery) return [];

    const results: OmniSearchItem[] = [];
    const seenHrefs = new Set<string>();

    // 1. Pages, Forms & Terminals
    const shouldHideRoute = (href: string) => {
      if (
        href.startsWith("/payroll/manual-test") &&
        (!devManualToolsEnabled ||
          !authenticated ||
          !canRoleAccessPath(activeRole, href))
      ) {
        return true;
      }
      if ((!authenticated || !canAccessPayroll) && href.startsWith("/payroll")) {
        return true;
      }
      if ((!authenticated || !canAccessNfcStudio) && href.startsWith("/nfc-studio")) {
        return true;
      }
      if (
        isAdminStaff &&
        (href.startsWith("/attendance") ||
          href.startsWith("/terminals") ||
          href.endsWith("/attendance"))
      ) {
        return true;
      }
      return false;
    };

    for (const app of launcherApps) {
      if (shouldHideRoute(app.href)) continue;
      const haystack = [app.label, app.subtitle, app.href, ...app.keywords]
        .join(" ")
        .toLocaleLowerCase();
      if (haystack.includes(normalizedQuery) && !seenHrefs.has(app.href)) {
        seenHrefs.add(app.href);
        results.push({
          kind: "route",
          id: `app-${app.id}`,
          label: app.label,
          subtitle: app.subtitle,
          href: app.href,
          group: "Aplikasi Utama",
          allowed: canRoleAccessPath(activeRole, app.href),
        });
      }
    }

    for (const shortcut of quickFormShortcuts) {
      if (shouldHideRoute(shortcut.href)) continue;
      const haystack = [
        shortcut.label,
        shortcut.subtitle,
        shortcut.href,
        ...shortcut.keywords,
      ]
        .join(" ")
        .toLocaleLowerCase();
      if (haystack.includes(normalizedQuery) && !seenHrefs.has(shortcut.href)) {
        seenHrefs.add(shortcut.href);
        results.push({
          kind: "route",
          id: shortcut.id,
          label: shortcut.label,
          subtitle: shortcut.subtitle,
          href: shortcut.href,
          group: shortcut.group,
          allowed: canRoleAccessPath(activeRole, shortcut.href),
        });
      }
      if (results.length >= 8) break;
    }

    // 2. Employees (up to 4)
    const canOpenMasterData = canRoleAccessPath(activeRole, "/master-data");
    let employeeMatches = 0;
    for (const employee of data.employees) {
      const haystack = `${employee.name} ${employee.id} ${employee.barcode} ${employee.role}`
        .toLocaleLowerCase();
      if (haystack.includes(normalizedQuery)) {
        results.push({
          kind: "employee",
          id: `emp-${employee.id}`,
          label: employee.name,
          subtitle: `${employee.id} · ${employee.barcode} · ${employee.role}`,
          href: "/master-data",
          allowed: canOpenMasterData,
        });
        employeeMatches += 1;
        if (employeeMatches >= 4) break;
      }
    }

    // 3. Reports (up to 4)
    let reportMatches = 0;
    for (const report of data.reports) {
      const haystack = `${report.reportNumber} ${report.reportName} ${report.submittedBy} ${report.department} ${report.reportDate}`
        .toLocaleLowerCase();
      if (haystack.includes(normalizedQuery)) {
        results.push({
          kind: "report",
          id: `rep-${report.id}`,
          label: report.reportName,
          subtitle: `${report.reportNumber} · ${report.reportDate} · ${report.submittedBy}`,
          report,
          allowed: true,
        });
        reportMatches += 1;
        if (reportMatches >= 4) break;
      }
    }

    return results;
  }, [
    activeRole,
    authenticated,
    canAccessNfcStudio,
    canAccessPayroll,
    data.employees,
    data.reports,
    devManualToolsEnabled,
    isAdminStaff,
    normalizedQuery,
  ]);

  // Global keyboard shortcut: "/" or Ctrl+K focuses searchbar
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
        return;
      }
      if (
        event.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA" &&
        document.activeElement?.tagName !== "SELECT"
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  // Close omni-search dropdown on outside click
  useEffect(() => {
    if (!searchOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        event.target instanceof Node &&
        !searchContainerRef.current.contains(event.target)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [searchOpen]);

  function activateOmniItem(item: OmniSearchItem) {
    if (!item.allowed) return;
    setSearchOpen(false);
    if (item.kind === "report") {
      setSelectedReport(item.report);
      return;
    }
    router.push(item.href);
  }

  function handleSearchKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      if (searchQuery) {
        setSearchQuery("");
      } else {
        setSearchOpen(false);
        searchInputRef.current?.blur();
      }
      return;
    }
    if (!omniResults.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSearchOpen(true);
      setActiveIndex((prev) => (prev + 1) % omniResults.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSearchOpen(true);
      setActiveIndex((prev) => (prev - 1 + omniResults.length) % omniResults.length);
    } else if (event.key === "Enter" && searchOpen) {
      event.preventDefault();
      const target = omniResults[Math.min(activeIndex, omniResults.length - 1)];
      if (target) activateOmniItem(target);
    }
  }

  async function handleLogout() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Sesi gagal ditutup.");
      await refreshSession();
      router.refresh();
    } catch {
      window.alert("Tidak dapat keluar. Coba muat ulang halaman.");
    }
  }

  const safeActiveIndex =
    omniResults.length > 0 ? Math.min(activeIndex, omniResults.length - 1) : 0;

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-slate-50 via-white to-slate-50/90 text-slate-900">
      {/* Minimal Top Bar */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-navy-900 text-xs font-bold tracking-tight text-white shadow-xs">
            PGA
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-slate-900">
                PGA Operations
              </span>
              {isPreview && (
                <Badge tone="info" className="hidden sm:inline-flex">
                  Preview Home
                </Badge>
              )}
            </div>
            <p className="hidden truncate text-[11px] text-slate-500 sm:block">
              PT Pancaran Gemilang Abadi
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          {currentDate && (
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 md:inline-flex">
              <CalendarDays size={13} className="text-slate-400" aria-hidden="true" />
              {currentDate}
            </span>
          )}

          <Link
            href="/dashboard"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
          >
            <LayoutDashboard size={14} className="text-brand-600" aria-hidden="true" />
            <span className="hidden sm:inline">Dashboard</span>
          </Link>

          <InternalChatWidget triggerVariant="pill" />

          {authEnforced &&
            (authenticated && activeRoleMeta ? (
              <div className="flex items-center gap-1.5">
                <Badge tone={activeRoleMeta.badgeTone} className="hidden sm:inline-flex">
                  <ShieldCheck size={12} aria-hidden="true" />
                  {roleShortLabel ?? activeRoleMeta.shortLabel}
                </Badge>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                  title="Keluar sesi"
                >
                  <LogOut size={14} aria-hidden="true" />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login?next=%2Fhome"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition-colors hover:bg-brand-700"
              >
                <LogIn size={14} aria-hidden="true" />
                <span>Masuk</span>
              </Link>
            ))}
        </div>
      </header>

      {/* Main Centered Google-style Launcher */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center px-4 pb-12 pt-6 sm:px-6 sm:pt-12">
        {/* Centered Brand Hero */}
        <div className="text-center">
          <div className="mx-auto mb-3 inline-flex items-center gap-2 rounded-full border border-brand-100 bg-brand-50/70 px-3 py-1 text-[11px] font-semibold tracking-wide text-brand-700">
            <span className="h-1.5 w-1.5 rounded-full bg-brand-600" />
            PORTAL OPERASIONAL TERPADU
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-navy-900 sm:text-4xl">
            PT Pancaran Gemilang Abadi
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-500">
            Cari halaman operasional, form laporan, terminal absensi, pegawai, atau nomor laporan dalam satu tempat.
          </p>
        </div>

        {/* Google-style Omni-Search Bar */}
        <div
          ref={searchContainerRef}
          className="relative mt-7 w-full max-w-2xl"
        >
          <div
            className={`flex items-center gap-3 rounded-full border bg-white px-4 py-2.5 transition-all sm:px-5 sm:py-3 ${
              searchOpen
                ? "border-brand-400 shadow-lg shadow-brand-900/5 ring-4 ring-brand-500/10"
                : "border-slate-200/90 shadow-md shadow-slate-900/5 hover:border-slate-300 hover:shadow-lg"
            }`}
          >
            <Search
              size={19}
              className="shrink-0 text-slate-400"
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setSearchOpen(true);
                setActiveIndex(0);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Cari aplikasi, form (mis. sagu, benang), pegawai, atau nomor laporan..."
              aria-label="Pencarian cepat PGA Operations"
              className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-[15px]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setActiveIndex(0);
                  searchInputRef.current?.focus();
                }}
                aria-label="Hapus pencarian"
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
              >
                <X size={15} />
              </button>
            ) : (
              <kbd className="hidden shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-400 sm:inline-block">
                Ctrl K
              </kbd>
            )}
          </div>

          {/* Omni-Search Live Results Dropdown */}
          {searchOpen && normalizedQuery.length > 0 && (
            <div className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-900/10">
              {omniResults.length > 0 ? (
                <ul
                  role="listbox"
                  aria-label="Hasil pencarian cepat"
                  className="max-h-96 divide-y divide-slate-100 overflow-y-auto py-1.5"
                >
                  {omniResults.map((item, idx) => {
                    const isHighlighted = idx === safeActiveIndex;
                    return (
                      <li key={item.id}>
                        <button
                          type="button"
                          disabled={!item.allowed}
                          onMouseEnter={() => setActiveIndex(idx)}
                          onClick={() => activateOmniItem(item)}
                          className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                            !item.allowed
                              ? "cursor-not-allowed bg-slate-50/70 text-slate-400 hover:bg-slate-100"
                              : isHighlighted
                                ? "bg-brand-50/70 text-slate-900"
                                : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border text-xs ${
                                !item.allowed
                                  ? "border-slate-200 bg-slate-100 text-slate-400"
                                  : item.kind === "employee"
                                    ? "border-teal-100 bg-teal-50 text-teal-700"
                                    : item.kind === "report"
                                      ? "border-indigo-100 bg-indigo-50 text-indigo-700"
                                      : item.group === "Terminal Absensi"
                                        ? "border-emerald-100 bg-emerald-50 text-emerald-700"
                                        : "border-brand-100 bg-brand-50 text-brand-700"
                              }`}
                            >
                              {!item.allowed ? (
                                <Lock size={14} />
                              ) : item.kind === "employee" ? (
                                <Users size={14} />
                              ) : item.kind === "report" ? (
                                <FileText size={14} />
                              ) : item.group === "Terminal Absensi" ? (
                                <QrCode size={14} />
                              ) : (
                                <ArrowRight size={14} />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p
                                className={`truncate text-sm font-medium ${
                                  !item.allowed
                                    ? "line-through decoration-slate-400 text-slate-400"
                                    : "text-slate-900"
                                }`}
                              >
                                {item.label}
                              </p>
                              <p className="truncate text-xs text-slate-500">
                                {item.subtitle}
                              </p>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {item.kind === "report" ? (
                              <ReportStatusBadge status={item.report.status} />
                            ) : !item.allowed ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                                <Lock size={10} /> Terkunci
                              </span>
                            ) : (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                                {item.kind === "employee"
                                  ? "Pegawai"
                                  : item.group}
                              </span>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="px-5 py-7 text-center">
                  <p className="text-sm font-medium text-slate-700">
                    Tidak ada hasil untuk &ldquo;{searchQuery}&rdquo;
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Coba kata kunci lain seperti sagu, tapioka, benang, approval, atau nama pegawai.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Role-aware Portal Cards: Absensi Awal, Produksi & Penggajian */}
        <section
          aria-label="Pilih aplikasi utama PGA"
          className={`mt-8 grid w-full grid-cols-1 gap-4 ${
            visiblePortalCardCount === 3
              ? "max-w-3xl sm:grid-cols-3"
              : visiblePortalCardCount === 2
                ? "max-w-2xl sm:grid-cols-2"
                : "max-w-md"
          }`}
        >
          {/* Card 1: Absensi Awal (disembunyikan untuk Admin) */}
          {showAbsensiAwalCard && (
            <Link
              href="/terminals/TERM-GENERAL-01"
              className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-sky-300 hover:shadow-md"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sky-600 text-white shadow-xs transition-transform group-hover:scale-105">
                  <QrCode size={20} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-slate-900 group-hover:text-sky-700">
                    Absensi Awal
                  </h2>
                  <p className="truncate text-xs text-slate-500">
                    {authenticated
                      ? "Terminal absensi awal"
                      : "Scan langsung tanpa login"}
                  </p>
                </div>
              </div>
              <ArrowRight
                size={17}
                className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-1 group-hover:text-sky-600"
                aria-hidden="true"
              />
            </Link>
          )}

          {/* Card 2: Produksi */}
          <Link
            href="/dashboard"
            className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white shadow-xs transition-transform group-hover:scale-105">
                <Factory size={20} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-base font-semibold text-slate-900 group-hover:text-brand-700">
                  Produksi
                </h2>
                <p className="truncate text-xs text-slate-500">
                  Operasional &amp; laporan
                </p>
              </div>
            </div>
            <ArrowRight
              size={17}
              className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-1 group-hover:text-brand-600"
              aria-hidden="true"
            />
          </Link>

          {/* Card 3: Penggajian (hanya tampil setelah login sebagai HRD, Manajer, atau Developer) */}
          {showPenggajianCard && (
            <Link
              href="/payroll"
              className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-4 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white shadow-xs transition-transform group-hover:scale-105">
                  <Wallet size={20} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-base font-semibold text-slate-900 group-hover:text-emerald-700">
                    Penggajian
                  </h2>
                  <p className="truncate text-xs text-slate-500">
                    Gaji harian, borongan &amp; tarif
                  </p>
                </div>
              </div>
              <ArrowRight
                size={17}
                className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-1 group-hover:text-emerald-600"
                aria-hidden="true"
              />
            </Link>
          )}
        </section>

        {/* Compact Live Operational Pulse Strip */}
        <section
          aria-label="Ringkasan singkat hari ini"
          className="mt-6 flex w-full max-w-3xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/90 px-5 py-3 text-xs text-slate-600 shadow-2xs"
        >
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span>
              Hadir hari ini:{" "}
              <strong className="tabular font-semibold text-slate-900">
                {ready ? todayAttendanceCount : "—"}
              </strong>
            </span>
            <span className="hidden h-3.5 w-px bg-slate-200 sm:inline-block" />
            <span>
              Menunggu approval:{" "}
              <strong className="tabular font-semibold text-amber-700">
                {ready ? pendingApprovalCount : "—"}
              </strong>
            </span>
            <span className="hidden h-3.5 w-px bg-slate-200 sm:inline-block" />
            <span>
              Pegawai aktif:{" "}
              <strong className="tabular font-semibold text-slate-900">
                {ready ? data.employees.length : "—"}
              </strong>
            </span>
            <span className="hidden h-3.5 w-px bg-slate-200 sm:inline-block" />
            <span>
              Total laporan:{" "}
              <strong className="tabular font-semibold text-slate-900">
                {ready ? data.reports.length : "—"}
              </strong>
            </span>
          </div>

          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1 font-semibold text-brand-700 transition-colors hover:text-brand-800"
          >
            Buka Dashboard Lengkap
            <ArrowRight size={13} aria-hidden="true" />
          </Link>
        </section>
      </main>

      {/* Portal Home Footer with PGA NFC Studio */}
      <footer className="mt-auto border-t border-slate-200/80 bg-white/80 backdrop-blur-xs">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-slate-500 sm:px-6">
          <p className="font-medium text-slate-500">
            PT Pancaran Gemilang Abadi · PGA Operations System
          </p>

          <div className="flex flex-wrap items-center gap-3">
            {showNfcStudioFooterLink && (
              <Link
                href={
                  canAccessNfcStudio
                    ? "/nfc-studio"
                    : "/login?next=%2Fnfc-studio"
                }
                className="inline-flex min-h-9 items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-navy-900/30 hover:bg-navy-900 hover:text-white"
              >
                <Nfc size={14} aria-hidden="true" />
                <span>PGA NFC Studio</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </footer>

      {/* Report Detail Modal (opened when clicking a report from Omni-Search) */}
      <ReportDetail
        report={selectedReport}
        onClose={() => setSelectedReport(null)}
        onEdit={
          canEditReports &&
          selectedReport &&
          ["draft", "revision_requested"].includes(selectedReport.status) &&
          (selectedReport.productionTypeId !== undefined ||
            editableReportSlugs.includes(selectedReport.reportTypeSlug ?? ""))
            ? () => {
                if (!selectedReport) return;
                const editQuery = `edit=${encodeURIComponent(selectedReport.id)}`;
                const path = selectedReport.productionTypeId
                  ? `/divisions/production/${encodeURIComponent(selectedReport.productionTypeId)}/reports`
                  : `/reports/${encodeURIComponent(selectedReport.reportTypeSlug ?? "")}`;
                router.push(`${path}?${editQuery}`);
              }
            : undefined
        }
        onDelete={
          canDeleteReports &&
          selectedReport &&
          ["draft", "revision_requested"].includes(selectedReport.status)
            ? async () => {
                if (selectedReport.id.startsWith("legacy-waste-")) {
                  await deleteWasteReport(selectedReport.id);
                } else {
                  await deleteReport(selectedReport.id);
                }
                setSelectedReport(null);
              }
            : undefined
        }
      />
    </div>
  );
}
