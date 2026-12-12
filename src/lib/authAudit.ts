import { authRoleMeta, type AuthRole } from "@/lib/authRoles";
import { query } from "@/lib/postgres/db";

export type AuthAuditEventType = "login_success" | "login_failed" | "logout";

export interface AuthAuditLogItem {
  id: string;
  eventType: AuthAuditEventType;
  role: AuthRole | null;
  roleLabel: string;
  ipAddress: string | null;
  deviceLabel: string;
  createdAt: string;
}

export function isAuthAuditEventType(
  value: unknown,
): value is AuthAuditEventType {
  return (
    value === "login_success" ||
    value === "login_failed" ||
    value === "logout"
  );
}

/**
 * Extracts a concise, human-readable OS & browser summary from a User-Agent header.
 */
export function parseDeviceLabel(userAgent: string | null | undefined): string {
  const ua = (userAgent ?? "").trim();
  if (!ua) return "Perangkat tidak diketahui";

  let os = "Lainnya";
  if (/android/i.test(ua)) os = "Android";
  else if (/iphone/i.test(ua)) os = "iPhone";
  else if (/ipad/i.test(ua)) os = "iPad";
  else if (/windows/i.test(ua)) os = "Windows";
  else if (/mac os x|macintosh/i.test(ua)) os = "macOS";
  else if (/linux/i.test(ua)) os = "Linux";

  let browser = "Browser";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\/|opera/i.test(ua)) browser = "Opera";
  else if (/samsungbrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/safari/i.test(ua)) browser = "Safari";
  else if (/curl|powershell|postman/i.test(ua)) browser = "CLI / API";

  return `${os} · ${browser}`;
}

/**
 * Extracts the best-effort client IP from reverse proxy headers (Cloudflare / Nginx / IIS).
 */
export function extractClientIp(request: Request): string | null {
  const cfIp = request.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp.slice(0, 64);

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);

  return null;
}

/**
 * Persists a login/logout audit entry asynchronously and non-blockingly.
 * Never logs or stores passwords, secrets, or session tokens, and never blocks
 * authentication if the audit table has not been migrated yet.
 */
export async function recordAuthAuditEvent({
  request,
  eventType,
  role,
}: {
  request: Request;
  eventType: AuthAuditEventType;
  role: AuthRole | null;
}): Promise<void> {
  const userAgent = request.headers.get("user-agent")?.trim().slice(0, 300) || null;
  const deviceLabel = parseDeviceLabel(userAgent);
  const ipAddress = extractClientIp(request);
  const roleLabel = role ? authRoleMeta[role].label : null;

  try {
    await query(
      `insert into public.operations_auth_audit_logs (
        event_type, role, role_label, ip_address, device_label, user_agent
      ) values ($1, $2, $3, $4, $5, $6)`,
      [eventType, role, roleLabel, ipAddress, deviceLabel, userAgent],
    );
  } catch (error) {
    // Non-blocking: never fail login/logout if audit table is missing or busy
    console.warn("Auth audit log insert skipped", {
      eventType,
      role,
      code:
        typeof error === "object" && error !== null && "code" in error
          ? String((error as { code?: unknown }).code)
          : "unknown",
    });
  }
}
