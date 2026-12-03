import { MASTER_DATA_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { mapEmployeeRow } from "@/lib/operationsMappers";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";
import type { EmployeeRow } from "@/lib/postgres/database.types";
import { isRecord } from "@/lib/operationsValidation";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: MASTER_DATA_ROLES,
  });
  if (unavailable) return unavailable;

  const { id } = await params;
  if (!id.trim() || id.length > 100) {
    return Response.json({ error: "ID pegawai tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Data pegawai bukan JSON yang valid." }, { status: 400 });
  }

  if (
    !isRecord(body) ||
    typeof body.name !== "string" ||
    !body.name.trim() ||
    body.name.trim().length > 100
  ) {
    return Response.json({ error: "Nama pegawai wajib diisi (maksimal 100 karakter)." }, { status: 400 });
  }

  try {
    const { rows } = await query<EmployeeRow>(
      `update public.operations_employees
       set full_name = $1
       where employee_id = $2
       returning *`,
      [body.name.trim(), id],
    );
    const employee = rows[0];
    if (!employee) {
      return Response.json({ error: "Pegawai tidak ditemukan." }, { status: 404 });
    }

    return Response.json({ success: true, employee: mapEmployeeRow(employee) });
  } catch (error) {
    console.error("PostgreSQL employee update failed", error);
    return Response.json({ error: "Perubahan pegawai gagal disimpan." }, { status: 503 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: MASTER_DATA_ROLES,
  });
  if (unavailable) return unavailable;

  const { id } = await params;
  if (!id.trim() || id.length > 100) {
    return Response.json({ error: "ID pegawai tidak valid." }, { status: 400 });
  }

  try {
    const { rows } = await query<{ employee_id: string }>(
      `delete from public.operations_employees
       where employee_id = $1
       returning employee_id`,
      [id],
    );
    if (!rows[0]) {
      return Response.json({ error: "Pegawai tidak ditemukan." }, { status: 404 });
    }

    return Response.json({ success: true });
  } catch (error) {
    if (isPostgresErrorCode(error, "23503")) {
      return Response.json(
        {
          error:
            "Pegawai memiliki riwayat absensi sehingga tidak dapat dihapus. Nama pegawai masih dapat diedit.",
        },
        { status: 409 },
      );
    }
    console.error("PostgreSQL employee deletion failed", error);
    return Response.json({ error: "Pegawai gagal dihapus." }, { status: 503 });
  }
}
