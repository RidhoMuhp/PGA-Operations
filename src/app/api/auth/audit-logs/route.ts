import {
  isAuthAuditEventType,
  type AuthAuditEventType,
  type AuthAuditLogItem,
} from "@/lib/authAudit";
import {
  authRoleMeta,
  FULL_ACCESS_ROLES,
  isAuthRole,
  type AuthRole,
} from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface AuditLogRow {
  id: string;
  event_type: string;
  role: string | null;
  role_label: string | null;
  ip_address: string | null;
  device_label: string | null;
  created_at: string | Date;
}

interface SummaryRow {
  today_total: number;
  today_success: number;
  today_failed: number;
  today_logout: number;
}

function toIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapAuditRow(row: AuditLogRow): AuthAuditLogItem {
  const role: AuthRole | null = isAuthRole(row.role) ? row.role : null;
  const eventType: AuthAuditEventType = isAuthAuditEventType(row.event_type)
    ? row.event_type
    : "login_success";
  return {
    id: row.id,
    eventType,
    role,
    roleLabel:
      row.role_label?.trim() ||
      (role ? authRoleMeta[role].label : "Tidak dikenali"),
    ipAddress: row.ip_address || null,
    deviceLabel: row.device_label?.trim() || "Perangkat tidak diketahui",
    createdAt: toIso(row.created_at),
  };
}

/**
 * GET /api/auth/audit-logs?eventType=all|login_success|login_failed|logout&role=all|...&limit=100
 * Restricted to full-access roles (Developer, Owner/Manager, IT).
 */
export async function GET(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: FULL_ACCESS_ROLES,
  });
  if (unavailable) return unavailable;

  const url = new URL(request.url);
  const rawEventType = url.searchParams.get("eventType")?.trim() || "all";
  const rawRole = url.searchParams.get("role")?.trim() || "all";
  const rawLimit = Number(url.searchParams.get("limit") ?? "100");
  const limit = Number.isFinite(rawLimit)
    ? Math.min(200, Math.max(10, Math.floor(rawLimit)))
    : 100;

  if (rawEventType !== "all" && !isAuthAuditEventType(rawEventType)) {
    return Response.json(
      { error: "Filter jenis aktivitas login tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (rawRole !== "all" && !isAuthRole(rawRole)) {
    return Response.json(
      { error: "Filter akun / role tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const conditions: string[] = [];
  const values: unknown[] = [];
  const pushParam = (val: unknown) => {
    values.push(val);
    return `$${values.length}`;
  };

  if (rawEventType !== "all") {
    conditions.push(`event_type = ${pushParam(rawEventType)}`);
  }
  if (rawRole !== "all") {
    conditions.push(`role = ${pushParam(rawRole)}`);
  }

  const whereClause =
    conditions.length > 0 ? `where ${conditions.join(" and ")}` : "";
  const limitParam = pushParam(limit);

  try {
    const [logsResult, summaryResult] = await Promise.all([
      query<AuditLogRow>(
        `select id, event_type, role, role_label, ip_address, device_label, created_at
         from public.operations_auth_audit_logs
         ${whereClause}
         order by created_at desc
         limit ${limitParam}`,
        values,
      ),
      query<SummaryRow>(
        `select
           count(*)::int as today_total,
           count(*) filter (where event_type = 'login_success')::int as today_success,
           count(*) filter (where event_type = 'login_failed')::int as today_failed,
           count(*) filter (where event_type = 'logout')::int as today_logout
         from public.operations_auth_audit_logs
         where (created_at at time zone 'Asia/Makassar')::date = (now() at time zone 'Asia/Makassar')::date`,
      ),
    ]);

    const summary = summaryResult.rows[0];
    return Response.json(
      {
        logs: logsResult.rows.map(mapAuditRow),
        summary: {
          todayTotal: summary?.today_total ?? 0,
          todaySuccess: summary?.today_success ?? 0,
          todayFailed: summary?.today_failed ?? 0,
          todayLogout: summary?.today_logout ?? 0,
        },
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isPostgresErrorCode(error, "42P01")) {
      return Response.json(
        {
          error:
            "Tabel catatan login belum dimigrasi di database. Jalankan supabase/migrations/20261211_auth_audit_logs.sql terlebih dahulu.",
          migrationRequired: true,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("PostgreSQL auth audit log read failed", error);
    return Response.json(
      { error: "Gagal memuat catatan login dari database." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
