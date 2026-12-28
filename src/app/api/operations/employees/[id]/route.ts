import { MASTER_DATA_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { mapEmployeeRow } from "@/lib/operationsMappers";
import {
  getDatabasePool,
  isPostgresErrorCode,
  query,
} from "@/lib/postgres/db";
import type { EmployeeRow } from "@/lib/postgres/database.types";
import { isRecord } from "@/lib/operationsValidation";
import { isEmployeeGender, type EmployeeGender } from "@/types/operations";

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
    body.name.trim().length > 100 ||
    (body.role !== undefined &&
      (typeof body.role !== "string" ||
        !body.role.trim() ||
        body.role.trim().length > 100))
  ) {
    return Response.json(
      { error: "Nama pegawai wajib diisi (maksimal 100 karakter) dan posisi, jika diubah, harus valid." },
      { status: 400 },
    );
  }

  const nextRole = typeof body.role === "string" ? body.role.trim() : null;
  const hasGenderField = body.gender !== undefined;
  let nextGender: EmployeeGender | null = null;
  if (hasGenderField && body.gender !== null && body.gender !== "") {
    if (!isEmployeeGender(body.gender)) {
      return Response.json(
        { error: "Jenis kelamin harus Laki-laki atau Perempuan." },
        { status: 400 },
      );
    }
    nextGender = body.gender;
  }

  try {
    const { rows } = await query<EmployeeRow>(
      `update public.operations_employees
       set full_name = $1,
           role = coalesce($2, role),
           gender = case when $3::boolean then $4 else gender end
       where employee_id = $5
       returning *`,
      [body.name.trim(), nextRole, hasGenderField, nextGender, id],
    );
    const employee = rows[0];
    if (!employee) {
      return Response.json({ error: "Pegawai tidak ditemukan." }, { status: 404 });
    }

    return Response.json({ success: true, employee: mapEmployeeRow(employee) });
  } catch (error) {
    if (isPostgresErrorCode(error, "42703")) {
      return Response.json(
        {
          error:
            "Kolom jenis kelamin belum dimigrasi di database. Jalankan migrasi 20261228_employee_gender.sql terlebih dahulu.",
        },
        { status: 503 },
      );
    }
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
  const trimmedId = id.trim();
  if (!trimmedId || trimmedId.length > 100) {
    return Response.json({ error: "ID pegawai tidak valid." }, { status: 400 });
  }

  const client = await getDatabasePool().connect();
  let transactionStarted = false;
  try {
    await client.query("begin");
    transactionStarted = true;

    const { rows: employeeRows } = await client.query<{
      employee_id: string;
    }>(
      `select employee_id
       from public.operations_employees
       where employee_id = $1
       for update`,
      [trimmedId],
    );
    const employee = employeeRows[0];
    if (!employee) {
      await client.query("rollback");
      transactionStarted = false;
      return Response.json({ error: "Pegawai tidak ditemukan." }, { status: 404 });
    }

    const { rows: deletedAttendance } = await client.query<{ id: string }>(
      `delete from public.operations_attendance_records
       where employee_id = $1
       returning id`,
      [employee.employee_id],
    );
    const deletedAttendanceCount = deletedAttendance.length;

    const { rows: deletedEmployee } = await client.query<{ employee_id: string }>(
      `delete from public.operations_employees
       where employee_id = $1
       returning employee_id`,
      [employee.employee_id],
    );
    if (!deletedEmployee[0]) {
      await client.query("rollback");
      transactionStarted = false;
      return Response.json({ error: "Pegawai tidak ditemukan." }, { status: 404 });
    }

    await client.query("commit");
    transactionStarted = false;
    return Response.json({ success: true, deletedAttendanceCount });
  } catch (error) {
    if (transactionStarted) await client.query("rollback").catch(() => undefined);
    console.error("PostgreSQL employee deletion failed", error);
    return Response.json({ error: "Pegawai gagal dihapus." }, { status: 503 });
  } finally {
    client.release();
  }
}
