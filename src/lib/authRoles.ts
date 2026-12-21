export type AuthRole =
  | "developer"
  | "manager"
  | "hrd"
  | "admin_staff"
  | "production_spv"
  | "it";

export const AUTH_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "hrd",
  "admin_staff",
  "production_spv",
  "it",
] as const;

export const ALL_STAFF_ROLES: readonly AuthRole[] = AUTH_ROLES;
export const FULL_ACCESS_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "hrd",
  "it",
];
export const OPERATIONAL_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "hrd",
  "it",
  "production_spv",
];
export const REVIEW_ARCHIVE_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "it",
  "hrd",
  "admin_staff",
];
export const MASTER_DATA_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "it",
  "hrd",
  "admin_staff",
];
export const PAYROLL_ACCESS_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "hrd",
];
export const PAYROLL_MANAGE_RATES_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "hrd",
];
export const PAYROLL_APPROVE_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
];
export const PAYROLL_MANUAL_TEST_ROLES: readonly AuthRole[] = ["developer"];
export const NFC_STUDIO_ACCESS_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "hrd",
  "it",
];

export interface AuthRoleMeta {
  id: AuthRole;
  level: 1 | 2 | 3 | 4 | 5 | 6;
  label: string;
  shortLabel: string;
  badgeTone: "violet" | "brand" | "info" | "success" | "warning";
  description: string;
}

export const authRoleMeta: Record<AuthRole, AuthRoleMeta> = {
  developer: {
    id: "developer",
    level: 1,
    label: "Developer",
    shortLabel: "Dev",
    badgeTone: "violet",
    description: "Akses penuh seluruh modul operasional, penggajian, review, arsip, dan sistem.",
  },
  manager: {
    id: "manager",
    level: 2,
    label: "Owner / Manajer",
    shortLabel: "Manajer",
    badgeTone: "brand",
    description: "Akses penuh seluruh modul operasional, persetujuan penggajian, review, arsip, dan sistem.",
  },
  hrd: {
    id: "hrd",
    level: 3,
    label: "HRD",
    shortLabel: "HRD",
    badgeTone: "success",
    description: "Akses penuh seluruh modul operasional, penggajian, review, arsip, dan sistem.",
  },
  admin_staff: {
    id: "admin_staff",
    level: 4,
    label: "Staff Admin",
    shortLabel: "Staff Admin",
    badgeTone: "info",
    description: "Akses Dashboard, Review & Arsip (Approval, Riwayat, Vault), serta Master Data.",
  },
  production_spv: {
    id: "production_spv",
    level: 5,
    label: "SPV / Penanggung Jawab Produksi",
    shortLabel: "SPV Produksi",
    badgeTone: "success",
    description: "Akses Dashboard dan seluruh modul Operasional (Absensi & Laporan).",
  },
  it: {
    id: "it",
    level: 6,
    label: "IT",
    shortLabel: "IT",
    badgeTone: "warning",
    description:
      "Akses penuh seluruh modul operasional, review, arsip, dan sistem untuk pemantauan & dukungan trial (tanpa akses data gaji rahasia).",
  },
};

export function isAuthRole(value: unknown): value is AuthRole {
  return (
    typeof value === "string" &&
    (AUTH_ROLES as readonly string[]).includes(value)
  );
}

/**
 * Returns the canonical reporter display label derived from the logged-in account role.
 */
export function getReporterNameForRole(
  role: AuthRole | null | undefined,
): string {
  if (!role) return "Pengguna Terautentikasi";
  return authRoleMeta[role].label;
}

export function isPublicPagePath(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/home" ||
    pathname === "/dashboard" ||
    pathname === "/login" ||
    pathname === "/terminals/TERM-GENERAL-01"
  );
}

function matchesRoutePrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Single source of truth for page-level access control across proxy.ts,
 * AppShell navigation, and Login redirect validation.
 */
export function canRoleAccessPath(
  role: AuthRole | null,
  pathname: string,
): boolean {
  // Uji Input Manual Penggajian (Sandbox khusus Developer)
  if (matchesRoutePrefix(pathname, "/payroll/manual-test")) {
    return Boolean(role && PAYROLL_MANUAL_TEST_ROLES.includes(role));
  }

  // Penggajian (data gaji rahasia: hanya Developer, Manajer, dan HRD)
  if (matchesRoutePrefix(pathname, "/payroll")) {
    return Boolean(role && PAYROLL_ACCESS_ROLES.includes(role));
  }

  // PGA NFC Studio (hanya administrator berwenang: Developer, Manajer, HRD, IT)
  if (matchesRoutePrefix(pathname, "/nfc-studio")) {
    return Boolean(role && NFC_STUDIO_ACCESS_ROLES.includes(role));
  }

  // Staff Admin tidak memiliki akses fitur Absensi (termasuk terminal Absensi Awal)
  if (
    role === "admin_staff" &&
    (matchesRoutePrefix(pathname, "/attendance") ||
      matchesRoutePrefix(pathname, "/terminals"))
  ) {
    return false;
  }

  if (isPublicPagePath(pathname)) return true;
  if (!role) return false;

  // Developer, Manajer, HRD (dan IT di luar /payroll yang sudah dicek di atas)
  if (
    role === "developer" ||
    role === "manager" ||
    role === "hrd" ||
    role === "it"
  ) {
    return true;
  }

  // Review & Arsip (check /reports/history before /reports)
  if (
    matchesRoutePrefix(pathname, "/approvals") ||
    matchesRoutePrefix(pathname, "/reports/history") ||
    matchesRoutePrefix(pathname, "/vault")
  ) {
    return REVIEW_ARCHIVE_ROLES.includes(role);
  }

  // Master Data
  if (matchesRoutePrefix(pathname, "/master-data")) {
    return MASTER_DATA_ROLES.includes(role);
  }

  // Pengaturan (Dev, Owner/Manajer, HRD, IT)
  if (matchesRoutePrefix(pathname, "/settings")) {
    return FULL_ACCESS_ROLES.includes(role);
  }

  // Operasional (Absensi Center, Produksi, Divisi, Terminal Absensi, Input Laporan)
  if (
    matchesRoutePrefix(pathname, "/attendance") ||
    matchesRoutePrefix(pathname, "/divisions") ||
    matchesRoutePrefix(pathname, "/terminals") ||
    matchesRoutePrefix(pathname, "/reports")
  ) {
    return OPERATIONAL_ROLES.includes(role);
  }

  return FULL_ACCESS_ROLES.includes(role);
}
