import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  mapAttendanceRow,
  mapEmployeeRow,
  mapOperationsReportRow,
  mapTerminalRow,
} from "@/lib/operationsMappers";
import { query } from "@/lib/postgres/db";
import type {
  AttendanceRow,
  EmployeeRow,
  OperationsReportRow,
  TerminalRow,
} from "@/lib/postgres/database.types";
import type { OperationsReport } from "@/types/operations";
import { listWasteReports } from "@/lib/wasteReports";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowPublicRead: true,
  });
  if (unavailable) return unavailable;

  try {
    const [employees, terminals, attendance, reports, wasteReports] = await Promise.all([
      query<EmployeeRow>("select * from public.operations_employees order by employee_id"),
      query<TerminalRow>(
        "select * from public.operations_attendance_terminals where is_active = true order by id",
      ),
      query<AttendanceRow>(
        "select * from public.operations_attendance_records order by scanned_at desc",
      ),
      query<OperationsReportRow>(
        "select * from public.operations_reports order by created_at desc",
      ),
      listWasteReports(),
    ]);

    if (wasteReports.error || !wasteReports.reports) {
      console.error("PostgreSQL waste report read failed", wasteReports.error);
      return Response.json(
        { error: "Data laporan barang bekas gagal dimuat dari PostgreSQL." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const validOperationsReports: OperationsReport[] = [];
    for (const row of reports.rows) {
      try {
        validOperationsReports.push(mapOperationsReportRow(row));
      } catch (rowError) {
        console.error("Skipping operations report row with invalid payload", {
          id: row.id,
          reportNumber: row.report_number,
          reportName: row.report_name,
          reportTypeSlug: row.report_type_slug,
          productionTypeId: row.production_type_id,
          error: rowError instanceof Error ? rowError.message : String(rowError),
        });
      }
    }

    const mappedReports = [
      ...validOperationsReports,
      ...wasteReports.reports,
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return Response.json(
      {
        employees: employees.rows.map(mapEmployeeRow),
        terminals: terminals.rows.map(mapTerminalRow),
        attendance: attendance.rows.map(mapAttendanceRow),
        reports: mappedReports,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("PostgreSQL operations read failed", error);
    return Response.json(
      { error: "Koneksi ke database operasi gagal." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
