import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  canRoleAccessPath,
  MASTER_DATA_ROLES,
  OPERATIONAL_ROLES,
  REVIEW_ARCHIVE_ROLES,
} from "@/lib/authRoles";
import {
  authenticateOperationsPassword,
  createOperationsSessionToken,
  getOperationsAuthenticationRequiredResponse,
  isOperationsAuthConfigured,
  isOperationsAuthEnforced,
  isTrustedOperationsRequestOrigin,
  isValidOperationsSessionToken,
  operationsSessionCookie,
  operationsSessionMaxAge,
  parseOperationsSessionToken,
  verifyOperationsPassword,
} from "@/lib/operationsAuth";

const DEV_PASSWORD = "dev-password-2026";
const MANAGER_PASSWORD = "mgr-password-2026";
const ADMIN_PASSWORD = "adm-password-2026";
const SPV_PASSWORD = "spv-password-2026";
const IT_PASSWORD = "it-password-2026";
const VALID_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

describe("operationsAuth & 5-level RBAC", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.OPERATIONS_LOGIN_PASSWORD;
    delete process.env.OPERATIONS_PASSWORD_DEV;
    delete process.env.OPERATIONS_PASSWORD_MANAGER;
    delete process.env.OPERATIONS_PASSWORD_ADMIN;
    delete process.env.OPERATIONS_PASSWORD_SPV;
    delete process.env.OPERATIONS_PASSWORD_IT;
    delete process.env.OPERATIONS_ENFORCE_AUTH_IN_DEV;
    delete process.env.OPERATIONS_PUBLIC_ORIGIN;

    process.env.OPERATIONS_PASSWORD_DEV = DEV_PASSWORD;
    process.env.OPERATIONS_PASSWORD_MANAGER = MANAGER_PASSWORD;
    process.env.OPERATIONS_PASSWORD_ADMIN = ADMIN_PASSWORD;
    process.env.OPERATIONS_PASSWORD_SPV = SPV_PASSWORD;
    process.env.OPERATIONS_PASSWORD_IT = IT_PASSWORD;
    process.env.OPERATIONS_AUTH_SECRET = VALID_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("validates minimum 8-char passwords, 32-char secret, legacy fallback, and rejects duplicate passwords", () => {
    expect(isOperationsAuthConfigured()).toBe(true);

    // Reject passwords shorter than 8 characters
    process.env.OPERATIONS_PASSWORD_SPV = "short77";
    expect(isOperationsAuthConfigured()).toBe(false);

    // Reject duplicate passwords across different levels
    process.env.OPERATIONS_PASSWORD_SPV = ADMIN_PASSWORD;
    expect(isOperationsAuthConfigured()).toBe(false);

    // Reject short signing secret
    process.env.OPERATIONS_PASSWORD_SPV = SPV_PASSWORD;
    process.env.OPERATIONS_AUTH_SECRET = "short-secret";
    expect(isOperationsAuthConfigured()).toBe(false);

    // Support legacy OPERATIONS_LOGIN_PASSWORD as Developer fallback
    process.env.OPERATIONS_AUTH_SECRET = VALID_SECRET;
    delete process.env.OPERATIONS_PASSWORD_DEV;
    delete process.env.OPERATIONS_PASSWORD_MANAGER;
    delete process.env.OPERATIONS_PASSWORD_ADMIN;
    delete process.env.OPERATIONS_PASSWORD_SPV;
    delete process.env.OPERATIONS_PASSWORD_IT;
    process.env.OPERATIONS_LOGIN_PASSWORD = "legacy-dev-pass";
    expect(isOperationsAuthConfigured()).toBe(true);
    expect(authenticateOperationsPassword("legacy-dev-pass")).toBe("developer");
  });

  it("identifies all 5 staff levels (including IT) automatically from the submitted password", () => {
    expect(authenticateOperationsPassword(DEV_PASSWORD)).toBe("developer");
    expect(authenticateOperationsPassword(MANAGER_PASSWORD)).toBe("manager");
    expect(authenticateOperationsPassword(ADMIN_PASSWORD)).toBe("admin_staff");
    expect(authenticateOperationsPassword(SPV_PASSWORD)).toBe("production_spv");
    expect(authenticateOperationsPassword(IT_PASSWORD)).toBe("it");

    expect(verifyOperationsPassword(IT_PASSWORD)).toBe(true);
    expect(verifyOperationsPassword(SPV_PASSWORD)).toBe(true);
    expect(authenticateOperationsPassword("wrong-password-123")).toBeNull();
    expect(verifyOperationsPassword(null)).toBe(false);
    expect(verifyOperationsPassword(12345678)).toBe(false);
  });

  it("creates and validates signed 3-part HMAC session tokens with role and expiration", () => {
    const issuedAtMs = 1_800_000_000_000;
    const token = createOperationsSessionToken("admin_staff", issuedAtMs);
    expect(token).not.toBeNull();

    const parsed = parseOperationsSessionToken(token ?? undefined, issuedAtMs);
    expect(parsed?.role).toBe("admin_staff");
    expect(isValidOperationsSessionToken(token ?? undefined, issuedAtMs)).toBe(true);
    expect(
      isValidOperationsSessionToken(
        token ?? undefined,
        issuedAtMs + (operationsSessionMaxAge - 1) * 1000,
      ),
    ).toBe(true);
    expect(
      isValidOperationsSessionToken(
        token ?? undefined,
        issuedAtMs + operationsSessionMaxAge * 1000,
      ),
    ).toBe(false);
  });

  it("rejects tampered roles, tampered signatures, or malformed session tokens", () => {
    const now = 1_800_000_000_000;
    const token = createOperationsSessionToken("production_spv", now)!;
    const [rolePart, expiresPart, signature] = token.split(".");
    const tamperedSignature = `${signature.slice(0, -1)}${signature.endsWith("0") ? "1" : "0"}`;

    expect(isValidOperationsSessionToken(undefined, now)).toBe(false);
    expect(isValidOperationsSessionToken("", now)).toBe(false);
    // Attempting to escalate role inside cookie must fail HMAC check
    expect(
      isValidOperationsSessionToken(`developer.${expiresPart}.${signature}`, now),
    ).toBe(false);
    expect(
      isValidOperationsSessionToken(
        `${rolePart}.${expiresPart}.${tamperedSignature}`,
        now,
      ),
    ).toBe(false);
    expect(
      isValidOperationsSessionToken(
        `${rolePart}.${expiresPart}.${signature}.extra`,
        now,
      ),
    ).toBe(false);
  });

  it("enforces path-level RBAC matrix across Public, SPV, Admin Staff, Manager, and Developer", () => {
    // Public (unauthenticated): Home, Dashboard, Login, and Absensi Awal (TERM-GENERAL-01)
    expect(canRoleAccessPath(null, "/")).toBe(true);
    expect(canRoleAccessPath(null, "/home")).toBe(true);
    expect(canRoleAccessPath(null, "/dashboard")).toBe(true);
    expect(canRoleAccessPath(null, "/terminals/TERM-GENERAL-01")).toBe(true);
    expect(canRoleAccessPath(null, "/terminals/TERM-SAGU-01")).toBe(false);
    expect(canRoleAccessPath(null, "/attendance")).toBe(false);
    expect(canRoleAccessPath(null, "/divisions/production")).toBe(false);
    expect(canRoleAccessPath(null, "/approvals")).toBe(false);
    expect(canRoleAccessPath(null, "/master-data")).toBe(false);

    // Level 5: SPV Produksi -> Dashboard + Operasional (tanpa Penggajian)
    expect(canRoleAccessPath("production_spv", "/home")).toBe(true);
    expect(canRoleAccessPath("production_spv", "/dashboard")).toBe(true);
    expect(canRoleAccessPath("production_spv", "/attendance")).toBe(true);
    expect(canRoleAccessPath("production_spv", "/terminals/TERM-GENERAL-01")).toBe(true);
    expect(canRoleAccessPath("production_spv", "/divisions/production")).toBe(true);
    expect(canRoleAccessPath("production_spv", "/terminals/TERM-SAGU-01")).toBe(true);
    expect(canRoleAccessPath("production_spv", "/reports")).toBe(true);
    expect(canRoleAccessPath("production_spv", "/reports/pemakaian-benang")).toBe(true);
    expect(canRoleAccessPath("production_spv", "/payroll")).toBe(false);
    expect(canRoleAccessPath("production_spv", "/approvals")).toBe(false);
    expect(canRoleAccessPath("production_spv", "/reports/history")).toBe(false);
    expect(canRoleAccessPath("production_spv", "/vault")).toBe(false);
    expect(canRoleAccessPath("production_spv", "/master-data")).toBe(false);
    expect(canRoleAccessPath("production_spv", "/settings")).toBe(false);

    // Level 4: Staff Admin -> Dashboard + Review & Arsip + Master Data (tanpa Penggajian & tanpa Absensi)
    expect(canRoleAccessPath("admin_staff", "/home")).toBe(true);
    expect(canRoleAccessPath("admin_staff", "/dashboard")).toBe(true);
    expect(canRoleAccessPath("admin_staff", "/approvals")).toBe(true);
    expect(canRoleAccessPath("admin_staff", "/reports/history")).toBe(true);
    expect(canRoleAccessPath("admin_staff", "/vault")).toBe(true);
    expect(canRoleAccessPath("admin_staff", "/master-data")).toBe(true);
    expect(canRoleAccessPath("admin_staff", "/payroll")).toBe(false);
    expect(canRoleAccessPath("admin_staff", "/attendance")).toBe(false);
    expect(canRoleAccessPath("admin_staff", "/terminals/TERM-GENERAL-01")).toBe(false);
    expect(canRoleAccessPath("admin_staff", "/terminals/TERM-SAGU-01")).toBe(false);
    expect(canRoleAccessPath("admin_staff", "/divisions/production")).toBe(false);
    expect(canRoleAccessPath("admin_staff", "/reports")).toBe(false);
    expect(canRoleAccessPath("admin_staff", "/settings")).toBe(false);

    // Full access accounts: Developer, Owner/Manager, and HRD -> akses semua fitur termasuk Penggajian
    for (const fullRole of ["developer", "manager", "hrd"] as const) {
      expect(canRoleAccessPath(fullRole, "/home")).toBe(true);
      expect(canRoleAccessPath(fullRole, "/dashboard")).toBe(true);
      expect(canRoleAccessPath(fullRole, "/attendance")).toBe(true);
      expect(canRoleAccessPath(fullRole, "/terminals/TERM-GENERAL-01")).toBe(true);
      expect(canRoleAccessPath(fullRole, "/divisions/production")).toBe(true);
      expect(canRoleAccessPath(fullRole, "/approvals")).toBe(true);
      expect(canRoleAccessPath(fullRole, "/vault")).toBe(true);
      expect(canRoleAccessPath(fullRole, "/master-data")).toBe(true);
      expect(canRoleAccessPath(fullRole, "/settings")).toBe(true);
      expect(canRoleAccessPath(fullRole, "/payroll")).toBe(true);
    }

    // IT: akses operasional/review/sistem tanpa Penggajian
    expect(canRoleAccessPath("it", "/dashboard")).toBe(true);
    expect(canRoleAccessPath("it", "/divisions/production")).toBe(true);
    expect(canRoleAccessPath("it", "/payroll")).toBe(false);
  });

  it("validates request origins and auto-enforces auth whenever configured", () => {
    // Auto-active in Development when passwords & secret are configured
    expect(isOperationsAuthEnforced()).toBe(true);

    // Inactive in Development only when auth env vars are not configured
    delete process.env.OPERATIONS_AUTH_SECRET;
    expect(isOperationsAuthEnforced()).toBe(false);
    process.env.OPERATIONS_AUTH_SECRET = VALID_SECRET;

    const noOrigin = new Request("https://ops.pga.local/api/auth/login", {
      method: "POST",
    });
    expect(isTrustedOperationsRequestOrigin(noOrigin)).toBe(false);

    const sameOrigin = new Request("https://ops.pga.local/api/auth/login", {
      method: "POST",
      headers: { origin: "https://ops.pga.local" },
    });
    expect(isTrustedOperationsRequestOrigin(sameOrigin)).toBe(true);

    const crossSiteFetch = new Request("https://ops.pga.local/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://ops.pga.local",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(isTrustedOperationsRequestOrigin(crossSiteFetch)).toBe(false);

    process.env.OPERATIONS_PUBLIC_ORIGIN = "https://public.pga.id/path";
    const publicOriginRequest = new Request("http://127.0.0.1:3000/api/auth/login", {
      method: "POST",
      headers: { origin: "https://public.pga.id" },
    });
    expect(isTrustedOperationsRequestOrigin(publicOriginRequest)).toBe(true);
  });

  it("returns 503 when unconfigured, 401 without cookie, 403 for unauthorized role, and null for allowed role", () => {
    const unauthenticated = new Request("https://ops.pga.local/api/operations/vault");
    expect(
      getOperationsAuthenticationRequiredResponse(unauthenticated, REVIEW_ARCHIVE_ROLES)
        ?.status,
    ).toBe(401);

    const spvToken = createOperationsSessionToken("production_spv")!;
    const spvRequest = new Request("https://ops.pga.local/api/operations/vault", {
      headers: { cookie: `other=1; ${operationsSessionCookie}=${spvToken}` },
    });
    expect(
      getOperationsAuthenticationRequiredResponse(spvRequest, OPERATIONAL_ROLES),
    ).toBeNull();
    expect(
      getOperationsAuthenticationRequiredResponse(spvRequest, REVIEW_ARCHIVE_ROLES)
        ?.status,
    ).toBe(403);
    expect(
      getOperationsAuthenticationRequiredResponse(spvRequest, MASTER_DATA_ROLES)
        ?.status,
    ).toBe(403);

    const adminToken = createOperationsSessionToken("admin_staff")!;
    const adminRequest = new Request("https://ops.pga.local/api/operations/employees", {
      headers: { cookie: `${operationsSessionCookie}=${adminToken}` },
    });
    expect(
      getOperationsAuthenticationRequiredResponse(adminRequest, MASTER_DATA_ROLES),
    ).toBeNull();
    expect(
      getOperationsAuthenticationRequiredResponse(adminRequest, REVIEW_ARCHIVE_ROLES),
    ).toBeNull();
    expect(
      getOperationsAuthenticationRequiredResponse(adminRequest, OPERATIONAL_ROLES)
        ?.status,
    ).toBe(403);

    delete process.env.OPERATIONS_AUTH_SECRET;
    expect(
      getOperationsAuthenticationRequiredResponse(adminRequest)?.status,
    ).toBe(503);
  });
});
