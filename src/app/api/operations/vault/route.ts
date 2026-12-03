import type { QueryResultRow } from "pg";
import { REVIEW_ARCHIVE_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { query } from "@/lib/postgres/db";
import type { ReportStatus } from "@/types/report";

export const runtime = "nodejs";

interface DeletedReportRow extends QueryResultRow {
  id: string;
  source: "operations" | "legacy_waste";
  report_type: string;
  report_name: string;
  report_number: string;
  report_date: string;
  submitted_by: string;
  status: ReportStatus;
  deleted_at: string;
  expires_at: string;
}

export async function GET(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: REVIEW_ARCHIVE_ROLES,
  });
  if (unavailable) return unavailable;

  try {
    await query(
      `delete from public.operations_deleted_reports
       where expires_at <= now()`,
    );
    const { rows } = await query<DeletedReportRow>(
      `select id, source, report_type, report_name, report_number, report_date,
              submitted_by, status, deleted_at, expires_at
       from public.operations_deleted_reports
       where expires_at > now()
       order by report_type, deleted_at desc`,
    );

    return Response.json(
      {
        entries: rows.map((row) => ({
          id: row.id,
          source: row.source,
          reportType: row.report_type,
          reportName: row.report_name,
          reportNumber: row.report_number,
          reportDate: row.report_date,
          submittedBy: row.submitted_by,
          status: row.status,
          deletedAt: row.deleted_at,
          expiresAt: row.expires_at,
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("PostgreSQL report vault read failed", error);
    return Response.json({ error: "Vault laporan gagal dimuat dari database." }, { status: 503 });
  }
}
