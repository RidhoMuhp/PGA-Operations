import "server-only";

import {
  getReporterNameForRole,
  PAYROLL_ACCESS_ROLES,
  type AuthRole,
} from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  getOperationsEffectiveRoleFromRequest,
  isOperationsAuthEnforced,
  isTrustedOperationsRequestOrigin,
} from "@/lib/operationsAuth";
import { isPostgresErrorCode } from "@/lib/postgres/db";

export interface PayrollActor {
  role: AuthRole;
  label: string;
}

/**
 * Enforces strict server-side authentication, RBAC, and same-origin protection
 * on every /api/payroll/** endpoint. Never allows unauthenticated public reads.
 */
export function guardPayrollApiRequest(
  request: Request,
  allowedRoles: readonly AuthRole[] = PAYROLL_ACCESS_ROLES,
): { error: Response; actor: null } | { error: null; actor: PayrollActor } {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles,
    allowPublicRead: false,
  });
  if (unavailable) {
    return { error: unavailable, actor: null };
  }

  if (
    request.method !== "GET" &&
    request.method !== "HEAD" &&
    isOperationsAuthEnforced() &&
    !isTrustedOperationsRequestOrigin(request)
  ) {
    return {
      error: Response.json(
        { error: "Permintaan lintas origin ditolak demi keamanan data penggajian." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      ),
      actor: null,
    };
  }

  const role = getOperationsEffectiveRoleFromRequest(request);
  if (!role || !allowedRoles.includes(role)) {
    return {
      error: Response.json(
        { error: "Anda tidak memiliki izin untuk mengakses modul Penggajian." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      ),
      actor: null,
    };
  }

  return {
    error: null,
    actor: {
      role,
      label: getReporterNameForRole(role),
    },
  };
}

export function payrollJson(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function handlePayrollApiError(error: unknown): Response {
  if (isPostgresErrorCode(error, "42P01")) {
    return payrollJson(
      {
        error:
          "Tabel modul Penggajian belum dimigrasi ke database. Jalankan file migrasi supabase/migrations/20261214_payroll_module.sql terlebih dahulu.",
        code: "PAYROLL_MIGRATION_REQUIRED",
      },
      503,
    );
  }

  if (isPostgresErrorCode(error, "23505")) {
    return payrollJson(
      { error: "Data duplikat terdeteksi. Periksa kode, periode, atau tanggal berlaku tarif." },
      409,
    );
  }

  if (isPostgresErrorCode(error, "23503")) {
    return payrollJson(
      { error: "Referensi data karyawan, periode, atau laporan tidak ditemukan." },
      400,
    );
  }

  if (error instanceof PayrollDomainError) {
    return payrollJson({ error: error.message }, error.status);
  }

  console.error("[payroll_api_error]", error instanceof Error ? error.message : "Unknown error");
  return payrollJson(
    { error: "Terjadi kesalahan saat memproses data penggajian." },
    500,
  );
}

export class PayrollDomainError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "PayrollDomainError";
    this.status = status;
  }
}
