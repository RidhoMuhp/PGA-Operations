export type AuthRole =
  | "developer"
  | "manager"
  | "admin_staff"
  | "production_spv";

export const AUTH_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "admin_staff",
  "production_spv",
] as const;

export const ALL_STAFF_ROLES: readonly AuthRole[] = AUTH_ROLES;
export const FULL_ACCESS_ROLES: readonly AuthRole[] = ["developer", "manager"];
export const OPERATIONAL_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "production_spv",
];
export const REVIEW_ARCHIVE_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "admin_staff",
];
export const MASTER_DATA_ROLES: readonly AuthRole[] = [
  "developer",
  "manager",
  "admin_staff",
];

export interface AuthRoleMeta {
  id: AuthRole;
  level: 1 | 2 | 3 | 4;
  label: string;
  shortLabel: string;
  badgeTone: "violet" | "brand" | "info" | "success";
  description: string;
}

export const authRoleMeta: Record<AuthRole, AuthRoleMeta> = {
  developer: {
    id: "developer",
    level: 1,
    label: "Developer",
    shortLabel: "Dev",
    badgeTone: "violet",
    description: "Akses penuh seluruh modul operasional, review, arsip, dan sistem.",
  },
  manager: {
    id: "manager",
    level: 2,
    label: "Owner / Manajer",
    shortLabel: "Manajer",
    badgeTone: "brand",
    description: "Akses penuh seluruh modul operasional, review, arsip, dan sistem.",
  },
  admin_staff: {
    id: "admin_staff",
    level: 3,
    label: "Staff Admin",
    shortLabel: "Staff Admin",
    badgeTone: "info",
    description: "Akses Dashboard, Review & Arsip (Approval, Riwayat, Vault), serta Master Data.",
  },
  production_spv: {
    id: "production_spv",
    level: 4,
    label: "SPV / Penanggung Jawab Produksi",
    shortLabel: "SPV Produksi",
    badgeTone: "success",
    description: "Akses Dashboard dan seluruh modul Operasional (Absensi & Laporan).",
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
    pathname === "/login"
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
  if (isPublicPagePath(pathname)) return true;
  if (!role) return false;
  if (role === "developer" || role === "manager") return true;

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

  // Pengaturan (Dev & Owner/Manajer only)
  if (matchesRoutePrefix(pathname, "/settings")) {
    return FULL_ACCESS_ROLES.includes(role);
  }

  // Operasional (Produksi, Divisi, Terminal Absensi, Input Laporan)
  if (
    matchesRoutePrefix(pathname, "/divisions") ||
    matchesRoutePrefix(pathname, "/terminals") ||
    matchesRoutePrefix(pathname, "/reports")
  ) {
    return OPERATIONAL_ROLES.includes(role);
  }

  return FULL_ACCESS_ROLES.includes(role);
}
