import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createOperationsSessionToken,
  getOperationsAuthenticationRequiredResponse,
  isOperationsAuthConfigured,
  isTrustedOperationsRequestOrigin,
  isValidOperationsSessionToken,
  operationsSessionCookie,
  operationsSessionMaxAge,
  verifyOperationsPassword,
} from "@/lib/operationsAuth";

const VALID_PASSWORD = "pga-super-secret-password-2026";
const VALID_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef";

describe("operationsAuth", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.OPERATIONS_LOGIN_PASSWORD = VALID_PASSWORD;
    process.env.OPERATIONS_AUTH_SECRET = VALID_SECRET;
    delete process.env.OPERATIONS_PUBLIC_ORIGIN;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("detects valid and invalid auth configuration lengths", () => {
    expect(isOperationsAuthConfigured()).toBe(true);

    process.env.OPERATIONS_LOGIN_PASSWORD = "too-short";
    expect(isOperationsAuthConfigured()).toBe(false);

    process.env.OPERATIONS_LOGIN_PASSWORD = VALID_PASSWORD;
    process.env.OPERATIONS_AUTH_SECRET = "short-secret";
    expect(isOperationsAuthConfigured()).toBe(false);
  });

  it("verifies passwords using exact matching and rejects non-strings", () => {
    expect(verifyOperationsPassword(VALID_PASSWORD)).toBe(true);
    expect(verifyOperationsPassword("wrong-password-123456")).toBe(false);
    expect(verifyOperationsPassword(null)).toBe(false);
    expect(verifyOperationsPassword(1234567890123456)).toBe(false);
  });

  it("creates and validates signed HMAC session tokens with expiration", () => {
    const issuedAtMs = 1_800_000_000_000;
    const token = createOperationsSessionToken(issuedAtMs);
    expect(token).not.toBeNull();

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

  it("rejects tampered, malformed, or empty session tokens", () => {
    const now = 1_800_000_000_000;
    const token = createOperationsSessionToken(now)!;
    const [payload, signature] = token.split(".");
    const tamperedSignature = `${signature.slice(0, -1)}${signature.endsWith("0") ? "1" : "0"}`;

    expect(isValidOperationsSessionToken(undefined, now)).toBe(false);
    expect(isValidOperationsSessionToken("", now)).toBe(false);
    expect(isValidOperationsSessionToken(`${payload}.${tamperedSignature}`, now)).toBe(false);
    expect(isValidOperationsSessionToken(`${payload}.${signature}.extra`, now)).toBe(false);
    expect(isValidOperationsSessionToken(`invalid.${signature}`, now)).toBe(false);
  });

  it("validates request origins and rejects missing or cross-site origins", () => {
    const noOrigin = new Request("https://ops.pga.local/api/auth/login", {
      method: "POST",
    });
    expect(isTrustedOperationsRequestOrigin(noOrigin)).toBe(false);

    const sameOrigin = new Request("https://ops.pga.local/api/auth/login", {
      method: "POST",
      headers: { origin: "https://ops.pga.local" },
    });
    expect(isTrustedOperationsRequestOrigin(sameOrigin)).toBe(true);

    const crossOrigin = new Request("https://ops.pga.local/api/auth/login", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(isTrustedOperationsRequestOrigin(crossOrigin)).toBe(false);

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

  it("returns 503 when unconfigured, 401 without valid cookie, and null with valid cookie", () => {
    const unauthenticated = new Request("https://ops.pga.local/api/operations");
    const unauthorizedRes = getOperationsAuthenticationRequiredResponse(unauthenticated);
    expect(unauthorizedRes?.status).toBe(401);

    const token = createOperationsSessionToken()!;
    const authenticated = new Request("https://ops.pga.local/api/operations", {
      headers: { cookie: `other=1; ${operationsSessionCookie}=${token}` },
    });
    expect(getOperationsAuthenticationRequiredResponse(authenticated)).toBeNull();

    delete process.env.OPERATIONS_AUTH_SECRET;
    const unconfiguredRes = getOperationsAuthenticationRequiredResponse(authenticated);
    expect(unconfiguredRes?.status).toBe(503);
  });
});
