import { ALL_STAFF_ROLES, FULL_ACCESS_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { getOperationsEffectiveRoleFromRequest } from "@/lib/operationsAuth";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: ALL_STAFF_ROLES,
  });
  if (unavailable) return unavailable;

  const effectiveRole = getOperationsEffectiveRoleFromRequest(request);
  if (!effectiveRole) {
    return Response.json(
      { error: "Sesi tidak valid. Silakan login kembali." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return Response.json(
      { error: "ID pesan tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const { rows } = await query<{ id: string; sender_role: string }>(
      `select id, sender_role
       from public.operations_internal_messages
       where id = $1`,
      [id],
    );
    const existing = rows[0];
    if (!existing) {
      return Response.json(
        { error: "Pesan tidak ditemukan." },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }

    const canDelete =
      existing.sender_role === effectiveRole ||
      FULL_ACCESS_ROLES.includes(effectiveRole);
    if (!canDelete) {
      return Response.json(
        { error: "Anda hanya dapat menghapus pesan dari level akun sendiri." },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    await query(
      `delete from public.operations_internal_messages
       where id = $1`,
      [id],
    );

    return Response.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isPostgresErrorCode(error, "42P01")) {
      return Response.json(
        {
          error:
            "Tabel chat internal belum tersedia di database. Jalankan migrasi supabase/migrations/20261204_internal_chat.sql terlebih dahulu.",
          migrationRequired: true,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("PostgreSQL internal chat delete failed", error);
    return Response.json(
      { error: "Pesan gagal dihapus." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
