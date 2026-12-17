import { createHmac, timingSafeEqual } from "node:crypto";
import {
  AUTH_ROLES,
  getReporterNameForRole,
  isAuthRole,
  type AuthRole,
} from "@/lib/authRoles";

export const operationsSessionCookie = "pga_operations_session";
export const operationsSessionMaxAge = 60 * 60 * 12;
export const operationsMinPasswordLength = 8;

export interface OperationsSession {
  role: AuthRole;
  expiresAt: number;
}

interface RolePasswordEntry {
  role: AuthRole;
  password: string;
}

interface AuthConfiguration {
  secret: string;
  passwords: RolePasswordEntry[];
}

export function isOperationsAuthEnforced(): boolean {
  return process.env.NODE_ENV === "production" || isOperationsAuthConfigured();
}

export type AuthConfigStatus =
  | "ok"
  | "missing_secret"
  | "missing_passwords"
  | "password_too_short"
  | "duplicate_passwords";

export function getOperationsAuthConfigStatus(): AuthConfigStatus {
  const secret = process.env.OPERATIONS_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    return "missing_secret";
  }

  const rawByRole: Record<AuthRole, string | undefined> = {
    developer:
      process.env.OPERATIONS_PASSWORD_DEV ||
      process.env.OPERATIONS_LOGIN_PASSWORD,
    manager: process.env.OPERATIONS_PASSWORD_MANAGER,
    hrd: process.env.OPERATIONS_PASSWORD_HRD,
    admin_staff: process.env.OPERATIONS_PASSWORD_ADMIN,
    production_spv: process.env.OPERATIONS_PASSWORD_SPV,
    it: process.env.OPERATIONS_PASSWORD_IT,
  };

  let configuredCount = 0;
  const seenPasswords = new Set<string>();

  for (const role of AUTH_ROLES) {
    const raw = rawByRole[role];
    if (raw === undefined || raw === "") continue;
    if (raw.length < operationsMinPasswordLength) {
      return "password_too_short";
    }
    if (seenPasswords.has(raw)) {
      return "duplicate_passwords";
    }
    seenPasswords.add(raw);
    configuredCount += 1;
  }

  return configuredCount > 0 ? "ok" : "missing_passwords";
}

function getAuthConfiguration(): AuthConfiguration | null {
  if (getOperationsAuthConfigStatus() !== "ok") {
    return null;
  }

  const secret = process.env.OPERATIONS_AUTH_SECRET!;
  const rawByRole: Record<AuthRole, string | undefined> = {
    developer:
      process.env.OPERATIONS_PASSWORD_DEV ||
      process.env.OPERATIONS_LOGIN_PASSWORD,
    manager: process.env.OPERATIONS_PASSWORD_MANAGER,
    hrd: process.env.OPERATIONS_PASSWORD_HRD,
    admin_staff: process.env.OPERATIONS_PASSWORD_ADMIN,
    production_spv: process.env.OPERATIONS_PASSWORD_SPV,
    it: process.env.OPERATIONS_PASSWORD_IT,
  };

  const passwords: RolePasswordEntry[] = [];
  for (const role of AUTH_ROLES) {
    const raw = rawByRole[role];
    if (raw) {
      passwords.push({ role, password: raw });
    }
  }

  return { secret, passwords };
}

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return (
    leftBuffer.length === rightBuffer.length &&
    timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export function isOperationsAuthConfigured(): boolean {
  return getAuthConfiguration() !== null;
}

/**
 * Identifies the staff level directly from the submitted password.
 * Evaluates all configured role passwords using constant-time comparison.
 */
export function authenticateOperationsPassword(
  candidate: unknown,
): AuthRole | null {
  const config = getAuthConfiguration();
  if (!config || typeof candidate !== "string") {
    return null;
  }

  let matchedRole: AuthRole | null = null;
  for (const entry of config.passwords) {
    if (safeEqual(candidate, entry.password)) {
      matchedRole = entry.role;
    }
  }
  return matchedRole;
}

export function verifyOperationsPassword(candidate: unknown): boolean {
  return authenticateOperationsPassword(candidate) !== null;
}

export function isTrustedOperationsRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;
  if (fetchSite === "same-origin") return true;

  try {
    const configuredOrigin = process.env.OPERATIONS_PUBLIC_ORIGIN;
    if (configuredOrigin) {
      return origin === new URL(configuredOrigin).origin;
    }
    const parsedOrigin = new URL(origin);
    const requestHost = request.headers.get("host");
    if (requestHost && parsedOrigin.host === requestHost) {
      return true;
    }
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function createOperationsSessionToken(
  roleOrNow: AuthRole | number = "developer",
  maybeNow?: number,
): string | null {
  const config = getAuthConfiguration();
  if (!config) return null;

  const role: AuthRole =
    typeof roleOrNow === "number" ? "developer" : roleOrNow;
  const now = typeof roleOrNow === "number" ? roleOrNow : (maybeNow ?? Date.now());

  const expiresAt = Math.floor(now / 1000) + operationsSessionMaxAge;
  const payload = `${role}.${expiresAt}`;
  const signature = createHmac("sha256", config.secret)
    .update(payload)
    .digest("hex");
  return `${payload}.${signature}`;
}

export function parseOperationsSessionToken(
  token: string | undefined,
  now = Date.now(),
): OperationsSession | null {
  const config = getAuthConfiguration();
  if (!config || !token) return null;

  const parts = token.split(".");

  // Current 3-part format: <role>.<expiresAt>.<hmac>
  if (parts.length === 3) {
    const [rolePart, expiresPart, signature] = parts;
    if (
      !isAuthRole(rolePart) ||
      !/^\d{10}$/.test(expiresPart ?? "") ||
      !/^[a-f0-9]{64}$/.test(signature ?? "") ||
      Number(expiresPart) <= Math.floor(now / 1000)
    ) {
      return null;
    }

    const payload = `${rolePart}.${expiresPart}`;
    const expected = createHmac("sha256", config.secret)
      .update(payload)
      .digest("hex");
    if (!safeEqual(signature, expected)) return null;

    return { role: rolePart, expiresAt: Number(expiresPart) };
  }

  // Legacy 2-part format (<expiresAt>.<hmac>) retained for rolling transition -> developer
  if (parts.length === 2) {
    const [expiresPart, signature] = parts;
    if (
      !/^\d{10}$/.test(expiresPart ?? "") ||
      !/^[a-f0-9]{64}$/.test(signature ?? "") ||
      Number(expiresPart) <= Math.floor(now / 1000)
    ) {
      return null;
    }

    const expected = createHmac("sha256", config.secret)
      .update(expiresPart)
      .digest("hex");
    if (!safeEqual(signature, expected)) return null;

    return { role: "developer", expiresAt: Number(expiresPart) };
  }

  return null;
}

export function isValidOperationsSessionToken(
  token: string | undefined,
  now = Date.now(),
): boolean {
  return parseOperationsSessionToken(token, now) !== null;
}

export function extractSessionTokenFromRequest(
  request: Request,
): string | undefined {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${operationsSessionCookie}=`));
  return cookie?.slice(operationsSessionCookie.length + 1);
}

export function getOperationsSessionFromRequest(
  request: Request,
): OperationsSession | null {
  return parseOperationsSessionToken(extractSessionTokenFromRequest(request));
}

export function getOperationsEffectiveRoleFromRequest(
  request: Request,
): AuthRole | null {
  const session = getOperationsSessionFromRequest(request);
  if (session) return session.role;
  if (!isOperationsAuthEnforced()) return "developer";
  return null;
}

export function getOperationsReporterNameFromRequest(request: Request): string {
  return getReporterNameForRole(getOperationsEffectiveRoleFromRequest(request));
}

export function getOperationsAuthenticationRequiredResponse(
  request: Request,
  allowedRoles?: readonly AuthRole[],
): Response | null {
  if (!isOperationsAuthConfigured()) {
    return Response.json(
      { error: "Autentikasi belum dikonfigurasi pada server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const session = getOperationsSessionFromRequest(request);
  if (!session) {
    return Response.json(
      { error: "Sesi tidak valid atau sudah berakhir. Silakan login kembali." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (allowedRoles && !allowedRoles.includes(session.role)) {
    return Response.json(
      { error: "Level akun Anda tidak memiliki izin untuk aksi ini." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  return null;
}
