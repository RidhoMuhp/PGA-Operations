"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  ArchiveRestore,
  ArrowRight,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Database,
  Factory,
  FileClock,
  FileText,
  Files,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  QrCode,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  Warehouse,
  X,
} from "lucide-react";
import { useAuthSession } from "@/components/auth/AuthSessionProvider";
import InternalChatWidget from "@/components/operations/InternalChatDrawer";
import { useOperations } from "@/components/operations/OperationsProvider";
import ProductionLineIcon from "@/components/operations/ProductionLineIcon";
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
import type { OperationsReport, ProductionTypeId } from "@/types/operations";

type LauncherCategory = "all" | "operations" | "reports" | "system";

interface LauncherApp {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  category: Exclude<LauncherCategory, "all">;
  keywords: string[];
  icon?: ComponentType<{ size?: number; className?: string }>;
  productionTypeId?: ProductionTypeId;
  iconBgClass: string;
  iconColorClass: string;
  badgeKey?: "pendingApprovals";
}

interface SearchShortcut {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  keywords: string[];
  group: "Halaman & Form" | "Terminal Absensi";
}

const launcherApps: LauncherApp[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    subtitle: "KPI & ringkasan harian",
    href: "/dashboard",
    category: "operations",
    keywords: ["dashboard", "kpi", "ringkasan", "grafik", "overview", "home"],
    icon: LayoutDashboard,
    iconBgClass: "bg-brand-50 border-brand-100",
    iconColorClass: "text-brand-700",
  },
  {
    id: "sagu",
    label: "Sagu Mutiara",
    subtitle: "Absensi & laporan Sagu",
    href: "/divisions/production/sagu",
    category: "operations",
    keywords: ["sagu", "mutiara", "produksi", "merpati"],
    productionTypeId: "sagu",
    iconBgClass: "bg-rose-50/80 border-rose-100",
    iconColorClass: "text-rose-700",
  },
  {
    id: "tapioka",
    label: "Tepung Tapioka",
    subtitle: "Produksi & absensi Tapioka",
    href: "/divisions/production/tapioka-1kg",
    category: "operations",
    keywords: ["tapioka", "tepung", "kanji", "1kg", "500gr", "200gr", "2kg"],
    productionTypeId: "tapioka-1kg",
    iconBgClass: "bg-amber-50/80 border-amber-100",
    iconColorClass: "text-amber-700",
  },
  {
    id: "maizena",
    label: "Tepung Maizena",
    subtitle: "Produksi Maizena & RK",
    href: "/divisions/production/maizena-rk",
    category: "operations",
    keywords: ["maizena", "rk", "rumah kelinci", "jagung"],
    productionTypeId: "maizena-rk",
    iconBgClass: "bg-yellow-50/90 border-yellow-200/80",
    iconColorClass: "text-amber-700",
  },
  {
    id: "production-hub",
    label: "Workspace Produksi",
    subtitle: "Semua lini produksi",
    href: "/divisions/production",
    category: "operations",
    keywords: ["produksi", "lini", "pabrik", "workspace"],
    icon: Factory,
    iconBgClass: "bg-sky-50 border-sky-100",
    iconColorClass: "text-sky-700",
  },
  {
    id: "warehouse",
    label: "Gudang",
    subtitle: "Benang, karung & serah terima",
    href: "/divisions/warehouse",
    category: "operations",
    keywords: ["gudang", "warehouse", "benang", "karung", "serah terima", "stok"],
    icon: Warehouse,
    iconBgClass: "bg-amber-50 border-amber-100",
    iconColorClass: "text-amber-700",
  },
  {
    id: "cleaning",
    label: "Kebersihan",
    subtitle: "Absensi & area kebersihan",
    href: "/divisions/cleaning",
    category: "operations",
    keywords: ["kebersihan", "cleaning", "sanitasi"],
    icon: Sparkles,
    iconBgClass: "bg-emerald-50 border-emerald-100",
    iconColorClass: "text-emerald-700",
  },
  {
    id: "operations-div",
    label: "Operasional",
    subtitle: "Barang bekas & pengawasan",
    href: "/divisions/operations",
    category: "operations",
    keywords: ["operasional", "plastik", "kardus", "bekas", "limbah"],
    icon: ClipboardList,
    iconBgClass: "bg-cyan-50 border-cyan-100",
    iconColorClass: "text-cyan-700",
  },
  {
    id: "all-reports",
    label: "Semua Laporan",
    subtitle: "Daftar lintas divisi",
    href: "/reports",
    category: "reports",
    keywords: ["laporan", "semua laporan", "report", "export"],
    icon: Files,
    iconBgClass: "bg-indigo-50 border-indigo-100",
    iconColorClass: "text-indigo-700",
  },
  {
    id: "approvals",
    label: "Approval",
    subtitle: "Tinjau & setujui laporan",
    href: "/approvals",
    category: "reports",
    keywords: ["approval", "persetujuan", "review", "revisi", "setujui"],
    icon: ClipboardCheck,
    iconBgClass: "bg-orange-50 border-orange-100",
    iconColorClass: "text-orange-700",
    badgeKey: "pendingApprovals",
  },
  {
    id: "report-history",
    label: "Riwayat Laporan",
    subtitle: "Arsip laporan operasional",
    href: "/reports/history",
    category: "reports",
    keywords: ["riwayat", "arsip", "history", "export"],
    icon: FileClock,
    iconBgClass: "bg-slate-100 border-slate-200",
    iconColorClass: "text-slate-700",
  },
  {
    id: "vault",
    label: "Vault Laporan",
    subtitle: "Pulihkan laporan terhapus",
    href: "/vault",
    category: "reports",
    keywords: ["vault", "hapus", "pulihkan", "restore", "trash"],
    icon: ArchiveRestore,
    iconBgClass: "bg-violet-50 border-violet-100",
    iconColorClass: "text-violet-700",
  },
  {
    id: "master-data",
    label: "Master Data",
    subtitle: "Pegawai & barcode Code 128",
    href: "/master-data",
    category: "system",
    keywords: ["master", "pegawai", "karyawan", "staff", "teknisi", "barcode"],
    icon: Database,
    iconBgClass: "bg-teal-50 border-teal-100",
    iconColorClass: "text-teal-700",
  },
  {
    id: "settings",
    label: "Pengaturan",
    subtitle: "Konfigurasi sistem PGA",
    href: "/settings",
    category: "system",
    keywords: ["pengaturan", "settings", "sistem", "konfigurasi"],
    icon: Settings,
    iconBgClass: "bg-slate-100 border-slate-200",
    iconColorClass: "text-slate-700",
  },
];

const quickFormShortcuts: SearchShortcut[] = [
  {
    id: "form-bahan-baku",
    label: "Pemakaian Bahan Baku Produksi",
    subtitle: "Form harian SPM, CAM, Mekar Mas, Sagu, Tereos",
    href: "/reports/pemakaian-bahan-baku-produksi",
    keywords: ["bahan baku", "spm", "cam", "mekar mas", "tereos", "palet"],
    group: "Halaman & Form",
  },
  {
    id: "form-timbangan",
    label: "Timbangan Hasil Produksi",
    subtitle: "Form pencatatan palet & zak hasil produksi",
    href: "/reports/timbangan-hasil-produksi",
    keywords: ["timbangan", "zak", "palet", "hasil produksi"],
    group: "Halaman & Form",
  },
  {
    id: "form-ayakan",
    label: "Laporan Ayakan",
    subtitle: "Form merek, kanji/zak, staff ayakan, dan hasil ayakan",
    href: "/reports/laporan-ayakan",
    keywords: ["ayak", "ayakan", "kanji", "merek", "zak", "hasil ayakan"],
    group: "Halaman & Form",
  },
  {
    id: "form-benang",
    label: "Pemakaian Benang",
    subtitle: "Form stok benang 11 mesin & warna",
    href: "/reports/pemakaian-benang",
    keywords: ["benang", "mesin", "warna", "gudang"],
    group: "Halaman & Form",
  },
  {
    id: "form-karung",
    label: "Pemakaian Karung",
    subtitle: "Form stok karung 11 mesin",
    href: "/reports/pemakaian-karung",
    keywords: ["karung", "mesin", "gudang"],
    group: "Halaman & Form",
  },
  {
    id: "form-serah-terima",
    label: "Serah Terima Hasil Produksi",
    subtitle: "Form serah terima produksi ke gudang",
    href: "/reports/serah-terima-hasil-produksi",
    keywords: ["serah terima", "handover", "gudang"],
    group: "Halaman & Form",
  },
  {
    id: "form-perbaikan-kanji",
    label: "Serah Terima Kanji Perbaikan",
    subtitle: "Form repack kanji perbaikan ke gudang barang jadi",
    href: "/reports/perbaikan-kanji",
    keywords: ["kanji", "perbaikan", "rework", "repack"],
    group: "Halaman & Form",
  },
  {
    id: "form-plastik-kardus",
    label: "Laporan Plastik / Kardus Bekas",
    subtitle: "Form harian barang bekas (karung, kardus, plastik)",
    href: "/reports/laporan-plastik-kardus-bekas",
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

const categoryTabs: { id: LauncherCategory; label: string }[] = [
  { id: "all", label: "Semua Aplikasi" },
  { id: "operations", label: "Produksi & Divisi" },
  { id: "reports", label: "Laporan & Review" },
  { id: "system", label: "Sistem" },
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
  const [category, setCategory] = useState<LauncherCategory>("all");
  const [selectedReport, setSelectedReport] = useState<OperationsReport | null>(
    null,
  );
  const currentDate = useFormattedToday();

  const {
    authEnforced,
    authenticated,
    role,
    shortLabel: roleShortLabel,
    refreshSession,
  } = useAuthSession();

  const activeRole = authenticated ? role : null;
  const activeRoleMeta = activeRole ? authRoleMeta[activeRole] : null;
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

  const visibleApps = useMemo(() => {
    return launcherApps.filter((app) => {
      if (category !== "all" && app.category !== category) return false;
      if (!normalizedQuery) return true;
      const haystack = [app.label, app.subtitle, ...app.keywords]
        .join(" ")
        .toLocaleLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [category, normalizedQuery]);

  const omniResults = useMemo<OmniSearchItem[]>(() => {
    if (!normalizedQuery) return [];

    const results: OmniSearchItem[] = [];
    const seenHrefs = new Set<string>();

    // 1. Pages, Forms & Terminals
    for (const app of launcherApps) {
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
  }, [activeRole, data.employees, data.reports, normalizedQuery]);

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
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50/90 text-slate-900">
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
      <main className="mx-auto flex w-full max-w-5xl flex-col items-center px-4 pb-16 pt-6 sm:px-6 sm:pt-12">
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

        {/* Category Filter Pills */}
        <div
          className="mt-6 flex flex-wrap items-center justify-center gap-1.5"
          role="tablist"
          aria-label="Filter kategori aplikasi"
        >
          {categoryTabs.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-navy-900 text-white shadow-xs"
                    : "border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Google-style App Tiles Grid */}
        <section
          aria-label="Daftar aplikasi dan halaman operasional PGA"
          className="mt-6 w-full"
        >
          {visibleApps.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
              {visibleApps.map((app) => {
                const allowed = canRoleAccessPath(activeRole, app.href);
                const Icon = app.icon;
                const badgeCount =
                  app.badgeKey === "pendingApprovals" && ready
                    ? pendingApprovalCount
                    : 0;

                const tileBody = (
                  <>
                    {/* Top-right indicator (Lock when frozen, or live counter badge) */}
                    {!allowed ? (
                      <span
                        className="absolute right-3 top-3 grid h-6 w-6 place-items-center rounded-full bg-slate-200/90 text-slate-500"
                        title="Terkunci untuk level akun saat ini"
                      >
                        <Lock size={12} aria-hidden="true" />
                      </span>
                    ) : badgeCount > 0 ? (
                      <span className="tabular absolute right-3 top-3 inline-flex min-w-6 items-center justify-center rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                        {badgeCount}
                      </span>
                    ) : null}

                    {/* App Icon */}
                    <div
                      className={`grid h-14 w-14 place-items-center rounded-2xl border transition-transform duration-200 ${
                        !allowed
                          ? "border-slate-200 bg-slate-100 grayscale opacity-60"
                          : `${app.iconBgClass} group-hover:scale-105`
                      }`}
                    >
                      {app.productionTypeId ? (
                        <ProductionLineIcon
                          productionTypeId={app.productionTypeId}
                          size="sm"
                        />
                      ) : Icon ? (
                        <Icon
                          size={24}
                          className={!allowed ? "text-slate-400" : app.iconColorClass}
                          aria-hidden="true"
                        />
                      ) : null}
                    </div>

                    {/* App Label & Subtitle */}
                    <div className="mt-3 text-center">
                      <p
                        className={`text-sm font-semibold leading-snug ${
                          !allowed
                            ? "line-through decoration-slate-400 text-slate-400"
                            : "text-slate-900 group-hover:text-brand-700"
                        }`}
                      >
                        {app.label}
                      </p>
                      <p
                        className={`mt-0.5 line-clamp-1 text-[11px] ${
                          !allowed ? "text-slate-400" : "text-slate-500"
                        }`}
                      >
                        {!allowed ? "Akses dibatasi" : app.subtitle}
                      </p>
                    </div>
                  </>
                );

                if (!allowed) {
                  return (
                    <div
                      key={app.id}
                      aria-disabled="true"
                      title={
                        authenticated
                          ? "Menu ini terkunci untuk level akun Anda"
                          : "Masuk dengan password level staff yang sesuai untuk membuka"
                      }
                      className="relative flex cursor-not-allowed flex-col items-center rounded-2xl border border-slate-200/80 bg-slate-100/70 p-4 transition-colors hover:bg-slate-200/75"
                    >
                      {tileBody}
                    </div>
                  );
                }

                return (
                  <Link
                    key={app.id}
                    href={app.href}
                    className="group relative flex flex-col items-center rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md hover:shadow-slate-900/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  >
                    {tileBody}
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-8 text-center">
              <p className="text-sm font-medium text-slate-700">
                Tidak ada ikon aplikasi yang cocok dengan &ldquo;{searchQuery}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setCategory("all");
                }}
                className="mt-3 text-xs font-semibold text-brand-700 hover:underline"
              >
                Tampilkan semua aplikasi
              </button>
            </div>
          )}
        </section>

        {/* Compact Live Operational Pulse Strip */}
        <section
          aria-label="Ringkasan singkat hari ini"
          className="mt-10 flex w-full flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/90 px-5 py-3.5 text-xs text-slate-600 shadow-2xs"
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
