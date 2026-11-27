import { createHmac, timingSafeEqual } from "node:crypto";

export const operationsSessionCookie = "pga_operations_session";
export const operationsSessionMaxAge = 60 * 60 * 12;

function getAuthConfiguration() {
  const password = process.env.OPERATIONS_LOGIN_PASSWORD;
  const secret = process.env.OPERATIONS_AUTH_SECRET;

  if (!password || password.length < 16 || !secret || secret.length < 32) {
    return null;
  }

  return { password, secret };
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

export function verifyOperationsPassword(candidate: unknown): boolean {
  const config = getAuthConfiguration();
  return (
    config !== null &&
    typeof candidate === "string" &&
    safeEqual(candidate, config.password)
  );
}

export function isTrustedOperationsRequestOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;
  if (fetchSite === "same-origin") return true;

  try {
    const configuredOrigin = process.env.OPERATIONS_PUBLIC_ORIGIN;
    const expectedOrigin = configuredOrigin
      ? new URL(configuredOrigin).origin
      : new URL(request.url).origin;
    return origin === expectedOrigin;
  } catch {
    return false;
  }
}

export function createOperationsSessionToken(now = Date.now()): string | null {
  const config = getAuthConfiguration();
  if (!config) return null;

  const expiresAt = Math.floor(now / 1000) + operationsSessionMaxAge;
  const payload = String(expiresAt);
  const signature = createHmac("sha256", config.secret)
    .update(payload)
    .digest("hex");
  return `${payload}.${signature}`;
}

export function isValidOperationsSessionToken(
  token: string | undefined,
  now = Date.now(),
): boolean {
  const config = getAuthConfiguration();
  if (!config || !token) return false;

  const [payload, signature, extra] = token.split(".");
  if (
    extra !== undefined ||
    !/^\d{10}$/.test(payload ?? "") ||
    !/^[a-f0-9]{64}$/.test(signature ?? "") ||
    Number(payload) <= Math.floor(now / 1000)
  ) {
    return false;
  }

  const expected = createHmac("sha256", config.secret)
    .update(payload)
    .digest("hex");
  return safeEqual(signature, expected);
}

export function getOperationsAuthenticationRequiredResponse(
  request: Request,
): Response | null {
  if (!isOperationsAuthConfigured()) {
    return Response.json(
      { error: "Autentikasi belum dikonfigurasi pada server." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${operationsSessionCookie}=`));
  const token = cookie?.slice(operationsSessionCookie.length + 1);

  if (!isValidOperationsSessionToken(token)) {
    return Response.json(
      { error: "Sesi tidak valid atau sudah berakhir. Silakan login kembali." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  return null;
}
