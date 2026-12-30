import { ALL_STAFF_ROLES, OPERATIONAL_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { validateWasteMaterialSubmission } from "@/lib/operationsValidation";
import { getDatabasePool, isPostgresErrorCode, query } from "@/lib/postgres/db";
import type {
  LegacyReportRow,
  WasteMaterialItemRow,
} from "@/lib/postgres/database.types";
import { getWasteReport } from "@/lib/wasteReports";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: OPERATIONAL_ROLES,
  });
  if (unavailable) return unavailable;

  const { id: rawId } = await params;
  if (!/^[1-9]\d*$/.test(rawId)) {
    return Response.json({ error: "ID laporan tidak valid." }, { status: 400 });
  }

  const reportId = Number(rawId);
  if (!Number.isSafeInteger(reportId)) {
    return Response.json({ error: "ID laporan tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Data laporan bukan JSON yang valid." }, { status: 400 });
  }

  const validation = validateWasteMaterialSubmission(body);
  if (!validation.ok) {
    return Response.json(
      { error: validation.message, details: validation.issues },
      { status: 400 },
    );
  }
  const submission = validation.submission;

  try {
    const current = await getWasteReport(reportId);
    if (current.error) {
      console.error("PostgreSQL waste report lookup failed", current.error);
      return Response.json({ error: "Laporan gagal dibaca dari database." }, { status: 503 });
    }
    if (!current.report) {
      return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    }
    if (!["draft", "revision_requested"].includes(current.report.status)) {
      return Response.json({ error: "Status laporan tidak mengizinkan pengeditan." }, { status: 409 });
    }

    const { rows } = await query<{ id: number }>(
      `select public.update_waste_material_report(
        $1, $2::date, $3, $4, $5, $6::jsonb
      ) as id`,
      [
        reportId,
        submission.reportDate,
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
    const updatedId = rows[0]?.id;
    if (updatedId === undefined) {
      console.error("PostgreSQL waste report update returned no ID.");
      return Response.json(
        { error: "Laporan berubah atau gagal diperbarui. Muat ulang sebelum mencoba lagi." },
        { status: 503 },
      );
    }

    const updated = await getWasteReport(updatedId);
    if (updated.error || !updated.report) {
      console.error("PostgreSQL waste report read after update failed", updated.error);
      return Response.json({ error: "Laporan diperbarui tetapi gagal dimuat kembali." }, { status: 503 });
    }
    return Response.json({ report: updated.report });
  } catch (error) {
    console.error("PostgreSQL waste report update failed", error);
    return Response.json(
      { error: "Laporan berubah atau gagal diperbarui. Muat ulang sebelum mencoba lagi." },
      { status: isPostgresErrorCode(error, "P0001") ? 409 : 503 },
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: ALL_STAFF_ROLES,
  });
  if (unavailable) return unavailable;

  const { id: rawId } = await params;
  if (!/^[1-9]\d*$/.test(rawId)) {
    return Response.json({ error: "ID laporan tidak valid." }, { status: 400 });
  }

  const reportId = Number(rawId);
  if (!Number.isSafeInteger(reportId)) {
    return Response.json({ error: "ID laporan tidak valid." }, { status: 400 });
  }

  const client = await getDatabasePool().connect();
  let transactionStarted = false;
  try {
    await client.query("begin");
    transactionStarted = true;
    const { rows: reportRows } = await client.query<LegacyReportRow>(
      `select * from public.reports
       where id = $1 and report_type = 'laporan-plastik-kardus-bekas'
       for update`,
      [reportId],
    );
    const report = reportRows[0];
    if (!report) {
      await client.query("rollback");
      transactionStarted = false;
      return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    }
    if (!["draft", "revision_requested"].includes(report.status)) {
      await client.query("rollback");
      transactionStarted = false;
      return Response.json({ error: "Status laporan tidak mengizinkan penghapusan." }, { status: 409 });
    }

    const { rows: materialRows } = await client.query<WasteMaterialItemRow>(
      `select * from public.waste_material_items
       where report_id = $1
       order by id`,
      [reportId],
    );
    const { rows: archived } = await client.query<{ id: string }>(
      `insert into public.operations_deleted_reports (
        source, original_report_id, report_type, report_name, report_number,
        report_date, submitted_by, status, snapshot
      ) values ('legacy_waste', $1, $2, $3, $4, $5, $6, $7, $8::jsonb)
      returning id`,
      [
        String(report.id),
        report.report_type,
        report.report_name,
        report.report_number,
        report.report_date,
        report.submitted_by,
        report.status,
        JSON.stringify({ report, items: materialRows }),
      ],
    );
    if (!archived[0]) {
      await client.query("rollback");
      transactionStarted = false;
      console.error("PostgreSQL legacy report vault insert returned no row.");
      return Response.json({ error: "Laporan gagal dipindahkan ke Vault." }, { status: 503 });
    }

    const { rows: deleted } = await client.query<{ id: number }>(
      `delete from public.reports
       where id = $1
         and report_type = 'laporan-plastik-kardus-bekas'
         and status in ('draft', 'revision_requested')
       returning id`,
      [reportId],
    );
    if (!deleted[0]) {
      await client.query("rollback");
      transactionStarted = false;
      return Response.json(
        { error: "Status laporan berubah. Muat ulang sebelum mencoba lagi." },
        { status: 409 },
      );
    }

    await client.query("commit");
    transactionStarted = false;
    return Response.json({ success: true });
  } catch (error) {
    if (transactionStarted) await client.query("rollback").catch(() => undefined);
    if (isPostgresErrorCode(error, "23505")) {
      return Response.json(
        { error: "Laporan ini sudah tersimpan di Vault." },
        { status: 409 },
      );
    }
    console.error("PostgreSQL waste report delete failed", error);
    return Response.json({ error: "Laporan gagal dihapus dari database." }, { status: 503 });
  } finally {
    client.release();
  }
}
