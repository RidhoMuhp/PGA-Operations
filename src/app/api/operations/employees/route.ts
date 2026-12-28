import { MASTER_DATA_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { mapEmployeeRow } from "@/lib/operationsMappers";
import { getDatabasePool, isPostgresErrorCode } from "@/lib/postgres/db";
import type { EmployeeRow } from "@/lib/postgres/database.types";
import { isRecord } from "@/lib/operationsValidation";
import { isEmployeeGender, type EmployeeGender } from "@/types/operations";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: MASTER_DATA_ROLES,
  });
  if (unavailable) return unavailable;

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
      { error: "Nama pegawai wajib diisi dan role, jika ada, harus valid." },
      { status: 400 },
    );
  }
  const rawGender = body.gender;
  let gender: EmployeeGender | null = null;
  if (rawGender !== undefined && rawGender !== null && rawGender !== "") {
    if (!isEmployeeGender(rawGender)) {
      return Response.json(
        { error: "Jenis kelamin harus Laki-laki atau Perempuan." },
        { status: 400 },
      );
    }
    gender = rawGender;
  }
  const role =
    typeof body.role === "string" ? body.role.trim() : "Operator Produksi";

  const client = await getDatabasePool().connect();
  try {
    await client.query("begin");
    await client.query(
      "select pg_advisory_xact_lock(hashtext('operations_employee_registration'))",
    );

    const { rows } = await client.query<EmployeeRow>(
      "select * from public.operations_employees order by employee_id",
    );

    let nextSequence = 1;
    for (const employee of rows) {
      const employeeSequence = /^EMP-(\d+)$/i.exec(employee.employee_id);
      const barcodeSequence = /^PGA-(\d+)$/i.exec(employee.barcode);
      if (employeeSequence) {
        nextSequence = Math.max(nextSequence, Number(employeeSequence[1]) + 1);
      }
      if (barcodeSequence) {
        nextSequence = Math.max(nextSequence, Number(barcodeSequence[1]) + 1);
      }
    }

    const employeeId = `EMP-${String(nextSequence).padStart(3, "0")}`;
    const barcode = `PGA-${String(nextSequence).padStart(4, "0")}`;
    const { rows: insertedRows } = await client.query<EmployeeRow>(
      `insert into public.operations_employees (
        employee_id, barcode, full_name, role, gender, is_test_record
      ) values ($1, $2, $3, $4, $5, false)
      returning *`,
      [employeeId, barcode, body.name.trim(), role, gender],
    );

    await client.query("commit");
    const employee = insertedRows[0];
    if (!employee) {
      return Response.json({ error: "Pegawai gagal disimpan." }, { status: 503 });
    }

    return Response.json(
      { success: true, employee: mapEmployeeRow(employee) },
      { status: 201 },
    );
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    if (isPostgresErrorCode(error, "23505")) {
      return Response.json(
        { error: "Pegawai atau barcode sudah terdaftar." },
        { status: 409 },
      );
    }
    if (isPostgresErrorCode(error, "42703")) {
      return Response.json(
        {
          error:
            "Kolom jenis kelamin belum dimigrasi di database. Jalankan migrasi 20261228_employee_gender.sql terlebih dahulu.",
        },
        { status: 503 },
      );
    }
    console.error("PostgreSQL employee registration failed", error);
    return Response.json({ error: "Pendaftaran pegawai gagal disimpan." }, { status: 503 });
  } finally {
    client.release();
  }
}
