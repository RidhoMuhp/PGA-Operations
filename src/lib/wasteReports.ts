import "server-only";

import { mapLegacyWasteReportRow } from "@/lib/operationsMappers";
import { query } from "@/lib/postgres/db";
import type {
  LegacyReportRow,
  WasteMaterialItemRow,
} from "@/lib/postgres/database.types";
import type { OperationsReport } from "@/types/operations";

const wasteReportType = "laporan-plastik-kardus-bekas";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Database query gagal.";
}

export async function listWasteReports(): Promise<{
  reports: OperationsReport[] | null;
  error: string | null;
}> {
  try {
    const { rows: reportRows } = await query<LegacyReportRow>(
      `select * from public.reports
       where report_type = $1
       order by created_at desc`,
      [wasteReportType],
    );
    if (!reportRows.length) return { reports: [], error: null };

    const { rows: itemRows } = await query<WasteMaterialItemRow>(
      `select * from public.waste_material_items
       where report_id = any($1::bigint[])
       order by id`,
      [reportRows.map((report) => report.id)],
    );

    const itemsByReportId = new Map<number, WasteMaterialItemRow[]>();
    for (const item of itemRows) {
      const reportItems = itemsByReportId.get(item.report_id) ?? [];
      reportItems.push(item);
      itemsByReportId.set(item.report_id, reportItems);
    }

    return {
      reports: reportRows.map((report) =>
        mapLegacyWasteReportRow(report, itemsByReportId.get(report.id) ?? []),
      ),
      error: null,
    };
  } catch (error) {
    return { reports: null, error: errorMessage(error) };
  }
}

export async function getWasteReport(id: number): Promise<{
  report: OperationsReport | null;
  error: string | null;
}> {
  try {
    const { rows: reportRows } = await query<LegacyReportRow>(
      `select * from public.reports
       where id = $1 and report_type = $2`,
      [id, wasteReportType],
    );
    const reportRow = reportRows[0];
    if (!reportRow) return { report: null, error: null };

    const { rows: itemRows } = await query<WasteMaterialItemRow>(
      `select * from public.waste_material_items
       where report_id = $1
       order by id`,
      [id],
    );
    return { report: mapLegacyWasteReportRow(reportRow, itemRows), error: null };
  } catch (error) {
    return { report: null, error: errorMessage(error) };
  }
}

export async function getEmployeeName(employeeId: string): Promise<{
  name: string | null;
  error: string | null;
}> {
  try {
    const { rows } = await query<{ full_name: string }>(
      `select full_name
       from public.operations_employees
       where employee_id = $1`,
      [employeeId],
    );
    return { name: rows[0]?.full_name ?? null, error: null };
  } catch (error) {
    return { name: null, error: errorMessage(error) };
  }
}
