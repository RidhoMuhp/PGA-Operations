import type { QueryResultRow } from "pg";
import { REVIEW_ARCHIVE_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  mapLegacyWasteReportRow,
  mapOperationsReportRow,
} from "@/lib/operationsMappers";
import { getDatabasePool, isPostgresErrorCode } from "@/lib/postgres/db";
import type {
  LegacyReportRow,
  OperationsReportRow,
  WasteMaterialItemRow,
} from "@/lib/postgres/database.types";
import { isRecord } from "@/lib/operationsValidation";

export const runtime = "nodejs";

interface VaultRow extends QueryResultRow {
  id: string;
  source: "operations" | "legacy_waste";
  expires_at: string;
  is_active: boolean;
  snapshot: unknown;
}

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: REVIEW_ARCHIVE_ROLES,
  });
  if (unavailable) return unavailable;

  const { id } = await params;
  if (!uuidPattern.test(id)) {
    return Response.json({ error: "ID arsip Vault tidak valid." }, { status: 400 });
  }

  const client = await getDatabasePool().connect();
  let transactionStarted = false;
  try {
    await client.query("begin");
    transactionStarted = true;

    const { rows } = await client.query<VaultRow>(
      `select *, expires_at > now() as is_active
       from public.operations_deleted_reports
       where id = $1
       for update`,
      [id],
    );
    const archived = rows[0];
    if (!archived) {
      await client.query("rollback");
      transactionStarted = false;
      return Response.json({ error: "Arsip tidak ditemukan di Vault." }, { status: 404 });
    }
    if (!archived.is_active) {
      await client.query(
        "delete from public.operations_deleted_reports where id = $1",
        [id],
      );
      await client.query("commit");
      transactionStarted = false;
      return Response.json(
        { error: "Masa pemulihan laporan ini sudah berakhir dan arsip telah dihapus permanen." },
        { status: 410 },
      );
    }

    let restoredReport;
    if (archived.source === "operations") {
      if (!isRecord(archived.snapshot)) {
        await client.query("rollback");
        transactionStarted = false;
        console.error("Stored operations report vault snapshot is invalid.");
        return Response.json({ error: "Data arsip laporan tidak valid." }, { status: 500 });
      }

      const { rows: reportRows } = await client.query<OperationsReportRow>(
        `insert into public.operations_reports (
          id, report_number, report_name, department, division_id, report_type_slug,
          production_type_id, report_date, submitted_by, status, created_at, notes, payload
        )
        select
          (snapshot->>'id')::uuid,
          snapshot->>'report_number',
          snapshot->>'report_name',
          snapshot->>'department',
          snapshot->>'division_id',
          snapshot->>'report_type_slug',
          snapshot->>'production_type_id',
          (snapshot->>'report_date')::date,
          snapshot->>'submitted_by',
          snapshot->>'status',
          (snapshot->>'created_at')::timestamptz,
          snapshot->>'notes',
          snapshot->'payload'
        from (select $1::jsonb as snapshot) as archived
        returning *`,
        [JSON.stringify(archived.snapshot)],
      );
      if (!reportRows[0]) {
        await client.query("rollback");
        transactionStarted = false;
        console.error("PostgreSQL report restore returned no row.");
        return Response.json({ error: "Laporan gagal dipulihkan." }, { status: 503 });
      }
      restoredReport = mapOperationsReportRow(reportRows[0]);
    } else {
      if (
        !isRecord(archived.snapshot) ||
        !isRecord(archived.snapshot.report) ||
        !Array.isArray(archived.snapshot.items)
      ) {
        await client.query("rollback");
        transactionStarted = false;
        console.error("Stored legacy report vault snapshot is invalid.");
        return Response.json({ error: "Data arsip laporan tidak valid." }, { status: 500 });
      }

      const { rows: insertedRows } = await client.query<LegacyReportRow>(
        `insert into public.reports (
          id, report_number, report_type, report_name, department,
          report_date, submitted_by, status, created_at, updated_at, notes
        )
        select
          (snapshot->'report'->>'id')::bigint,
          snapshot->'report'->>'report_number',
          snapshot->'report'->>'report_type',
          snapshot->'report'->>'report_name',
          snapshot->'report'->>'department',
          (snapshot->'report'->>'report_date')::date,
          snapshot->'report'->>'submitted_by',
          snapshot->'report'->>'status',
          (snapshot->'report'->>'created_at')::timestamptz,
          (snapshot->'report'->>'updated_at')::timestamptz,
          snapshot->'report'->>'notes'
        from (select $1::jsonb as snapshot) as archived
        returning *`,
        [JSON.stringify(archived.snapshot)],
      );
      const insertedReport = insertedRows[0];
      if (!insertedReport) {
        await client.query("rollback");
        transactionStarted = false;
        console.error("PostgreSQL legacy report restore returned no row.");
        return Response.json({ error: "Laporan gagal dipulihkan." }, { status: 503 });
      }

      const { rows: reportRows } = await client.query<LegacyReportRow>(
        `update public.reports
         set report_number = $1
         where id = $2
         returning *`,
        [archived.snapshot.report.report_number, insertedReport.id],
      );
      const restoredLegacyReport = reportRows[0];
      if (!restoredLegacyReport) {
        await client.query("rollback");
        transactionStarted = false;
        console.error("PostgreSQL legacy report number restore returned no row.");
        return Response.json({ error: "Laporan gagal dipulihkan." }, { status: 503 });
      }

      await client.query(
        `insert into public.waste_material_items (
          report_id, item_name, weight_kg, quantity, quantity_unit
        )
        select $1, item.item_name, item.weight_kg, item.quantity, item.quantity_unit
        from jsonb_to_recordset($2::jsonb) as item(
          item_name text,
          weight_kg numeric,
          quantity numeric,
          quantity_unit text
        )`,
        [restoredLegacyReport.id, JSON.stringify(archived.snapshot.items)],
      );
      const { rows: materialRows } = await client.query<WasteMaterialItemRow>(
        `select * from public.waste_material_items
         where report_id = $1
         order by id`,
        [restoredLegacyReport.id],
      );
      restoredReport = mapLegacyWasteReportRow(restoredLegacyReport, materialRows);
    }

    await client.query(
      "delete from public.operations_deleted_reports where id = $1",
      [id],
    );
    await client.query("commit");
    transactionStarted = false;
    return Response.json({ success: true, report: restoredReport });
  } catch (error) {
    if (transactionStarted) await client.query("rollback").catch(() => undefined);
    if (isPostgresErrorCode(error, "23505")) {
      return Response.json(
        { error: "Laporan tidak dapat dipulihkan karena ID atau nomor laporannya sudah digunakan." },
        { status: 409 },
      );
    }
    console.error("PostgreSQL report vault restore failed", error);
    return Response.json({ error: "Laporan gagal dipulihkan dari Vault." }, { status: 503 });
  } finally {
    client.release();
  }
}
