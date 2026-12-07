import { authRoleMeta } from "@/lib/authRoles";
import { buildCsvBuffer } from "@/lib/export/csv-export";
import { exportModuleRegistry } from "@/lib/export/export-config";
import {
  buildExportWorkbookPayload,
  ExportLimitExceededError,
} from "@/lib/export/export-data";
import { buildExcelBuffer } from "@/lib/export/excel-export";
import {
  buildExportFilename,
  parseExportQueryParams,
} from "@/lib/export/export-utils";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  getOperationsSessionFromRequest,
  isOperationsAuthEnforced,
} from "@/lib/operationsAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const parsed = parseExportQueryParams(url.searchParams);
  if (!parsed.ok) {
    return Response.json(
      { error: parsed.error },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { params } = parsed;
  const moduleConfig = exportModuleRegistry[params.module];

  // Enforce strict per-module RBAC on every export request
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: moduleConfig.allowedRoles,
  });
  if (unavailable) return unavailable;

  const session = getOperationsSessionFromRequest(request);
  const effectiveRole =
    session?.role ?? (isOperationsAuthEnforced() ? null : "developer");
  const exportedByLabel = effectiveRole
    ? authRoleMeta[effectiveRole].label
    : "Internal PGA";

  try {
    const now = new Date();
    const workbookPayload = await buildExportWorkbookPayload(
      params,
      exportedByLabel,
      now,
    );

    const filename = workbookPayload.filenameHint
      ? `${workbookPayload.filenameHint.replace(/[^a-zA-Z0-9-_]/g, "-")}.${params.format}`
      : buildExportFilename(
          moduleConfig.filePrefix,
          params.format,
          params.dateFrom,
          params.dateTo,
          now,
        );

    let buffer: Buffer;
    let contentType: string;

    if (params.format === "csv") {
      const sheetIndex = workbookPayload.csvSheetIndex ?? 0;
      const primarySheet = workbookPayload.sheets[sheetIndex];
      buffer = buildCsvBuffer(primarySheet);
      contentType = "text/csv; charset=utf-8";
    } else {
      buffer = await buildExcelBuffer(workbookPayload);
      contentType =
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    }

    const totalExportedRows = workbookPayload.sheets.reduce(
      (sum, sheet) => sum + sheet.rows.length,
      0,
    );

    // Structured non-sensitive audit log
    console.info(
      JSON.stringify({
        event: "operations_report_export",
        timestamp: now.toISOString(),
        role: effectiveRole ?? "unknown",
        module: params.module,
        format: params.format,
        sheets: workbookPayload.sheets.length,
        rows: totalExportedRows,
        dateFrom: params.dateFrom ?? null,
        dateTo: params.dateTo ?? null,
        division: params.division ?? null,
        status: params.status ?? null,
      }),
    );

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "no-store",
        "X-Export-Row-Count": String(totalExportedRows),
      },
    });
  } catch (error) {
    if (error instanceof ExportLimitExceededError) {
      return Response.json(
        { error: error.message },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    console.error("Operations export failed", {
      module: params.module,
      format: params.format,
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json(
      { error: "Gagal membuat file export. Silakan coba lagi." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
