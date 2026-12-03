import { OPERATIONAL_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { parseWasteMaterialSubmission } from "@/lib/operationsValidation";
import { getEmployeeName, getWasteReport } from "@/lib/wasteReports";
import { query } from "@/lib/postgres/db";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: OPERATIONAL_ROLES,
  });
  if (unavailable) return unavailable;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Data laporan bukan JSON yang valid." }, { status: 400 });
  }

  const submission = parseWasteMaterialSubmission(body);
  if (!submission?.submittedBy) {
    return Response.json({ error: "Tanggal, petugas, dan detail barang wajib valid." }, { status: 400 });
  }

  try {
    const employee = await getEmployeeName(submission.submittedBy);
    if (employee.error) {
      console.error("PostgreSQL waste report employee lookup failed", employee.error);
      return Response.json({ error: "Identitas petugas gagal diperiksa." }, { status: 503 });
    }
    if (!employee.name) {
      return Response.json({ error: "Petugas tidak ditemukan di daftar pegawai." }, { status: 400 });
    }

    const { rows } = await query<{ id: number }>(
      `select public.create_waste_material_report(
        $1::date, $2, $3, $4, $5, $6::jsonb
      ) as id`,
      [
        submission.reportDate,
        employee.name,
        submission.department,
        submission.status,
        submission.notes ?? null,
        JSON.stringify(
          submission.materials.map((item) => ({
            item_name: item.itemName,
            quantity: item.quantity,
            quantity_unit: item.quantityUnit,
          })),
        ),
      ],
    );
    const reportId = rows[0]?.id;
    if (reportId === undefined) {
      console.error("PostgreSQL waste report create returned no ID.");
      return Response.json({ error: "Laporan gagal disimpan ke database." }, { status: 503 });
    }

    const saved = await getWasteReport(reportId);
    if (saved.error || !saved.report) {
      console.error("PostgreSQL waste report read after create failed", saved.error);
      return Response.json({ error: "Laporan tersimpan tetapi gagal dimuat kembali." }, { status: 503 });
    }
    return Response.json({ report: saved.report }, { status: 201 });
  } catch (error) {
    console.error("PostgreSQL waste report request failed", error);
    return Response.json({ error: "Koneksi database laporan gagal." }, { status: 503 });
  }
}
