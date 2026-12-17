import "server-only";

import {
  getReporterNameForRole,
  NFC_STUDIO_ACCESS_ROLES,
  type AuthRole,
} from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  getOperationsEffectiveRoleFromRequest,
  isOperationsAuthEnforced,
  isTrustedOperationsRequestOrigin,
} from "@/lib/operationsAuth";
import { isPostgresErrorCode } from "@/lib/postgres/db";

export interface NfcActor {
  role: AuthRole;
  label: string;
}

export class NfcDomainError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "NfcDomainError";
    this.status = status;
  }
}

export function guardNfcApiRequest(
  request: Request,
  allowedRoles: readonly AuthRole[] = NFC_STUDIO_ACCESS_ROLES,
): { error: Response; actor: null } | { error: null; actor: NfcActor } {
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
        { error: "Permintaan lintas origin ditolak demi keamanan PGA NFC Studio." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      ),
      actor: null,
    };
  }

  const role = getOperationsEffectiveRoleFromRequest(request);
  if (!role || !allowedRoles.includes(role)) {
    return {
      error: Response.json(
        { error: "Anda tidak memiliki izin untuk mengakses PGA NFC Studio." },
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

export function nfcJson(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function handleNfcApiError(error: unknown): Response {
  if (isPostgresErrorCode(error, "42P01")) {
    return nfcJson(
      {
        error:
          "Tabel PGA NFC Studio belum dimigrasi ke PostgreSQL. Jalankan supabase/migrations/20261216_nfc_studio.sql terlebih dahulu.",
        code: "NFC_MIGRATION_REQUIRED",
      },
      503,
    );
  }

  if (isPostgresErrorCode(error, "23505")) {
    const detail =
      typeof error === "object" && error !== null && "constraint" in error
        ? String((error as { constraint?: string }).constraint ?? "")
        : "";
    if (detail.includes("active_attendance_employee")) {
      return nfcJson(
        {
          error:
            "Pegawai ini sudah memiliki kartu Absensi Pegawai berstatus Aktif. Nonaktifkan/cabut kartu lama sebelum mengaktifkan kartu baru.",
        },
        409,
      );
    }
    return nfcJson(
      {
        error:
          "UID kartu NFC sudah terdaftar di registry. Duplikasi registrasi kartu tidak diperbolehkan.",
      },
      409,
    );
  }

  if (isPostgresErrorCode(error, "23503")) {
    return nfcJson(
      { error: "Referensi pegawai, kartu, atau perangkat reader tidak ditemukan." },
      400,
    );
  }

  if (error instanceof NfcDomainError) {
    return nfcJson({ error: error.message }, error.status);
  }

  console.error(
    "[nfc_api_error]",
    error instanceof Error ? error.message : "Unknown error",
  );
  return nfcJson(
    { error: "Terjadi kesalahan saat memproses data PGA NFC Studio." },
    500,
  );
}
