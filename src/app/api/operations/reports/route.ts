import { OPERATIONAL_ROLES } from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import { getOperationsReporterNameFromRequest } from "@/lib/operationsAuth";
import { mapOperationsReportRow, reportPayload } from "@/lib/operationsMappers";
import { isPostgresErrorCode, query } from "@/lib/postgres/db";
import type { OperationsReportRow } from "@/lib/postgres/database.types";
import { isRecord, validateReportSubmission } from "@/lib/operationsValidation";

export const runtime = "nodejs";

function reportPrefix(divisionId: string): string {
  if (divisionId === "production") return "PRD";
  if (divisionId === "warehouse") return "GDG";
  if (divisionId === "operations") return "OPS";
  return "CLN";
}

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

  const reporterName = getOperationsReporterNameFromRequest(request);
  const normalizedBody = isRecord(body)
    ? { ...body, submittedBy: reporterName }
    : body;
  const validation = validateReportSubmission(normalizedBody);
  if (!validation.ok) {
    return Response.json(
      { error: validation.message, details: validation.issues },
      { status: 400 },
    );
  }
  const report = validation.report;

  const datePart = report.reportDate.replaceAll("-", "");
  const uniquePart = globalThis.crypto.randomUUID().slice(0, 8).toUpperCase();
  const reportNumber = `${reportPrefix(report.divisionId)}-${datePart}-${uniquePart}`;

  try {
    const { rows } = await query<OperationsReportRow>(
      `insert into public.operations_reports (
        report_number, report_name, department, division_id, report_type_slug,
        production_type_id, report_date, submitted_by, status, notes, payload
      ) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
      returning *`,
      [
        reportNumber,
        report.reportName,
        report.department,
        report.divisionId,
        report.reportTypeSlug ?? null,
        report.productionTypeId ?? null,
        report.reportDate,
        report.submittedBy,
        report.status,
        report.notes ?? null,
        JSON.stringify(reportPayload(report)),
      ],
    );
    const row = rows[0];
    if (!row) {
      console.error("PostgreSQL report insert returned no row.");
      return Response.json({ error: "Laporan gagal disimpan ke database." }, { status: 503 });
    }

    return Response.json({ report: mapOperationsReportRow(row) }, { status: 201 });
  } catch (error) {
    console.error("PostgreSQL report insert failed", error);
    if (
      isPostgresErrorCode(error, "23505") &&
      report.reportTypeSlug === "pemakaian-bahan-baku-produksi"
    ) {
      return Response.json(
        { error: "Laporan pemakaian bahan baku untuk tanggal ini sudah ada." },
        { status: 409 },
      );
    }
    if (
      isPostgresErrorCode(error, "23505") &&
      report.reportTypeSlug === "timbangan-hasil-produksi"
    ) {
      return Response.json(
        { error: "Laporan timbangan hasil produksi untuk tanggal ini sudah ada." },
        { status: 409 },
      );
    }
    return Response.json({ error: "Laporan gagal disimpan ke database." }, { status: 503 });
  }
}
