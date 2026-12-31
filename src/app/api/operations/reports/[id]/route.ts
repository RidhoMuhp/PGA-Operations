import {
  ALL_STAFF_ROLES,
  OPERATIONAL_ROLES,
  REVIEW_ARCHIVE_ROLES,
  type AuthRole,
} from "@/lib/authRoles";
import { getOperationsApiUnavailableResponse } from "@/lib/operationsApiAccess";
import {
  getOperationsEffectiveRoleFromRequest,
  getOperationsReporterNameFromRequest,
} from "@/lib/operationsAuth";
import { mapOperationsReportRow, reportPayload } from "@/lib/operationsMappers";
import { getDatabasePool, isPostgresErrorCode, query } from "@/lib/postgres/db";
import type { OperationsReportRow } from "@/lib/postgres/database.types";
import { isRecord, validateReportSubmission } from "@/lib/operationsValidation";
import {
  attachLegacyApprovalsToNotes,
  getApprovalSlotForRole,
  getApprovalSlotLabel,
  hasDualApprovals,
  parseReportApprovals,
  serializeReportApprovals,
} from "@/lib/reportApprovals";
import { getWasteReport } from "@/lib/wasteReports";
import type { OperationsReport, ReportStatusAction } from "@/types/operations";
import type { ReportApprovals } from "@/types/report";

export const runtime = "nodejs";

const validActions: ReportStatusAction[] = ["approve", "request-revision", "collect"];
const legacyWasteReportPrefix = "legacy-waste-";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function updateOperationsReport(
  id: string,
  body: unknown,
  fallbackReporterName: string,
) {
  if (!uuidPattern.test(id)) {
    return Response.json({ error: "ID laporan tidak valid." }, { status: 400 });
  }

  const normalizedBody = isRecord(body)
    ? {
        ...body,
        submittedBy:
          typeof body.submittedBy === "string" && body.submittedBy.trim()
            ? body.submittedBy.trim()
            : fallbackReporterName,
      }
    : body;
  const validation = validateReportSubmission(normalizedBody);
  if (!validation.ok) {
    return Response.json(
      { error: validation.message, details: validation.issues },
      { status: 400 },
    );
  }
  const report = validation.report;

  try {
    const { rows: currentRows } = await query<OperationsReportRow>(
      "select * from public.operations_reports where id = $1",
      [id],
    );
    const current = currentRows[0];
    if (!current) return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    if (current.status !== "draft" && current.status !== "revision_requested") {
      return Response.json({ error: "Hanya draft atau laporan revisi yang dapat diedit." }, { status: 409 });
    }
    if (
      current.report_type_slug !== (report.reportTypeSlug ?? null) ||
      current.production_type_id !== (report.productionTypeId ?? null) ||
      current.division_id !== report.divisionId ||
      current.department !== report.department
    ) {
      return Response.json({ error: "Jenis dan divisi laporan tidak dapat diubah." }, { status: 400 });
    }

    const { rows: updatedRows } = await query<OperationsReportRow>(
      `update public.operations_reports
       set report_name = $1, report_date = $2, status = $3, notes = $4, payload = $5::jsonb
       where id = $6 and status = $7
       returning *`,
      [
        report.reportName,
        report.reportDate,
        report.status,
        report.notes ?? null,
        JSON.stringify(reportPayload(report)),
        id,
        current.status,
      ],
    );
    const updated = updatedRows[0];
    if (!updated) {
      return Response.json(
        { error: "Laporan berubah di perangkat lain. Muat ulang sebelum mencoba lagi." },
        { status: 409 },
      );
    }
    return Response.json({ report: mapOperationsReportRow(updated) });
  } catch (error) {
    console.error("PostgreSQL report update failed", error);
    if (
      isPostgresErrorCode(error, "23505") &&
      report.reportTypeSlug === "pemakaian-bahan-baku-produksi"
    ) {
      return Response.json(
        { error: "Tanggal tersebut sudah memiliki laporan pemakaian bahan baku." },
        { status: 409 },
      );
    }
    if (
      isPostgresErrorCode(error, "23505") &&
      report.reportTypeSlug === "timbangan-hasil-produksi"
    ) {
      return Response.json(
        { error: "Tanggal tersebut sudah memiliki laporan timbangan produksi." },
        { status: 409 },
      );
    }
    return Response.json({ error: "Laporan gagal diperbarui." }, { status: 503 });
  }
}

async function deleteOperationsReport(id: string) {
  if (!uuidPattern.test(id)) {
    return Response.json({ error: "ID laporan tidak valid." }, { status: 400 });
  }

  const client = await getDatabasePool().connect();
  let transactionStarted = false;
  try {
    await client.query("begin");
    transactionStarted = true;
    const { rows } = await client.query<OperationsReportRow>(
      "select * from public.operations_reports where id = $1 for update",
      [id],
    );
    const current = rows[0];
    if (!current) {
      await client.query("rollback");
      transactionStarted = false;
      return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
    }
    if (current.status !== "draft" && current.status !== "revision_requested") {
      await client.query("rollback");
      transactionStarted = false;
      return Response.json({ error: "Hanya draft atau laporan revisi yang dapat dihapus." }, { status: 409 });
    }

    const { rows: archived } = await client.query<{ id: string }>(
      `insert into public.operations_deleted_reports (
        source, original_report_id, report_type, report_name, report_number,
        report_date, submitted_by, status, snapshot
      ) values ('operations', $1, $2, $3, $4, $5, $6, $7, $8::jsonb)
      returning id`,
      [
        current.id,
        current.report_type_slug ?? current.production_type_id ?? current.division_id,
        current.report_name,
        current.report_number,
        current.report_date,
        current.submitted_by,
        current.status,
        JSON.stringify(current),
      ],
    );
    if (!archived[0]) {
      await client.query("rollback");
      transactionStarted = false;
      console.error("PostgreSQL report vault insert returned no row.");
      return Response.json({ error: "Laporan gagal dipindahkan ke Vault." }, { status: 503 });
    }

    const { rows: deleted } = await client.query<{ id: string }>(
      `delete from public.operations_reports
       where id = $1 and status = $2
       returning id`,
      [id, current.status],
    );
    if (!deleted[0]) {
      await client.query("rollback");
      transactionStarted = false;
      return Response.json(
        { error: "Laporan berubah di perangkat lain. Muat ulang sebelum mencoba lagi." },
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
    console.error("PostgreSQL report delete failed", error);
    return Response.json({ error: "Laporan gagal dihapus." }, { status: 503 });
  } finally {
    client.release();
  }
}

function buildApprovalSuccessMessage(approvals: ReportApprovals): string {
  if (hasDualApprovals(approvals)) {
    return "Laporan telah disetujui lengkap oleh Staff Admin & Owner / Manajer.";
  }
  if (approvals.admin && !approvals.manager) {
    return "Laporan disetujui oleh Staff Admin. Menunggu persetujuan Owner / Manajer.";
  }
  if (approvals.manager && !approvals.admin) {
    return "Laporan disetujui oleh Owner / Manajer. Menunggu persetujuan Staff Admin.";
  }
  return "Status laporan berhasil diperbarui.";
}

async function updateLegacyWasteReportStatus(
  reportId: number,
  action: ReportStatusAction,
  notes: string,
  callerRole: AuthRole | null,
) {
  const existing = await getWasteReport(reportId);
  if (existing.error) {
    console.error("PostgreSQL waste report lookup failed", existing.error);
    return Response.json({ error: "Laporan gagal dibaca dari database." }, { status: 503 });
  }
  if (!existing.report) {
    return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });
  }

  const currentStatus = existing.report.status;
  const allowed =
    action === "collect"
      ? currentStatus === "approved"
      : currentStatus === "submitted" || currentStatus === "under_review";
  if (!allowed) {
    return Response.json({ error: "Status laporan tidak memungkinkan untuk aksi ini." }, { status: 409 });
  }

  let nextStatus: OperationsReport["status"];
  let nextNotes: string | null = attachLegacyApprovalsToNotes(
    existing.report.notes,
    existing.report.approvals,
  );
  let successMessage = "Status laporan berhasil diperbarui.";

  if (action === "approve") {
    const slot = getApprovalSlotForRole(callerRole);
    if (!slot) {
      return Response.json(
        {
          error:
            "Approval laporan hanya dapat dilakukan oleh akun Staff Admin atau Owner / Manajer.",
        },
        { status: 403 },
      );
    }
    const existingApprovals = existing.report.approvals ?? {};
    if (existingApprovals[slot]) {
      return Response.json(
        {
          error: `Laporan ini sudah Anda setujui sebagai ${getApprovalSlotLabel(slot)}.`,
        },
        { status: 409 },
      );
    }
    const nextApprovals: ReportApprovals = {
      ...existingApprovals,
      [slot]: {
        approvedAt: new Date().toISOString(),
        approvedBy: getApprovalSlotLabel(slot),
      },
    };
    nextStatus = hasDualApprovals(nextApprovals) ? "approved" : "under_review";
    nextNotes = attachLegacyApprovalsToNotes(existing.report.notes, nextApprovals);
    successMessage = buildApprovalSuccessMessage(nextApprovals);
  } else if (action === "request-revision") {
    const slot = getApprovalSlotForRole(callerRole);
    if (!slot) {
      return Response.json(
        {
          error:
            "Permintaan revisi hanya dapat dilakukan oleh akun Staff Admin atau Owner / Manajer.",
        },
        { status: 403 },
      );
    }
    nextStatus = "revision_requested";
    nextNotes = notes;
    successMessage = "Permintaan revisi laporan telah dikirim.";
  } else {
    nextStatus = "collected";
    successMessage = "Laporan telah ditandai diterima.";
  }

  const { rows } = await query<{ id: number }>(
    `update public.reports
     set status = $1, updated_at = now(), notes = $2
     where id = $3 and report_type = 'laporan-plastik-kardus-bekas' and status = $4
     returning id`,
    [nextStatus, nextNotes, reportId, currentStatus],
  );
  if (!rows[0]) {
    return Response.json({ error: "Laporan berubah di perangkat lain. Muat ulang sebelum mencoba lagi." }, { status: 409 });
  }

  const result = await getWasteReport(reportId);
  if (result.error || !result.report) {
    console.error("PostgreSQL waste report reload after status update failed", result.error);
    return Response.json({ error: "Status diperbarui tetapi laporan gagal dimuat kembali." }, { status: 503 });
  }

  return Response.json({
    success: true,
    message: successMessage,
    report: result.report,
  });
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const unavailable = getOperationsApiUnavailableResponse(request, {
    allowedRoles: ALL_STAFF_ROLES,
  });
  if (unavailable) return unavailable;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Data perubahan status bukan JSON yang valid." }, { status: 400 });
  }

  if (!isRecord(body)) {
    return Response.json({ error: "Data perubahan laporan tidak valid." }, { status: 400 });
  }
  if (body.action === undefined) {
    const editGuard = getOperationsApiUnavailableResponse(request, {
      allowedRoles: OPERATIONAL_ROLES,
    });
    if (editGuard) return editGuard;
    return await updateOperationsReport(
      id,
      body,
      getOperationsReporterNameFromRequest(request),
    );
  }
  const reviewGuard = getOperationsApiUnavailableResponse(request, {
    allowedRoles: REVIEW_ARCHIVE_ROLES,
  });
  if (reviewGuard) return reviewGuard;
  if (typeof body.action !== "string" || !validActions.includes(body.action as ReportStatusAction)) {
    return Response.json({ error: "Aksi approval tidak valid." }, { status: 400 });
  }

  const action = body.action as ReportStatusAction;
  const callerRole = getOperationsEffectiveRoleFromRequest(request);
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  if (action === "request-revision" && notes.length < 3) {
    return Response.json({ error: "Catatan revisi minimal 3 karakter." }, { status: 400 });
  }

  if (id.startsWith(legacyWasteReportPrefix)) {
    const rawId = id.slice(legacyWasteReportPrefix.length);
    if (!/^[1-9]\d*$/.test(rawId)) {
      return Response.json({ error: "ID laporan tidak valid." }, { status: 400 });
    }
    const reportId = Number(rawId);
    if (!Number.isSafeInteger(reportId)) {
      return Response.json({ error: "ID laporan tidak valid." }, { status: 400 });
    }
    try {
      return await updateLegacyWasteReportStatus(reportId, action, notes, callerRole);
    } catch (error) {
      console.error("PostgreSQL waste report status request failed", error);
      return Response.json({ error: "Koneksi database laporan gagal." }, { status: 503 });
    }
  }

  if (!uuidPattern.test(id)) {
    return Response.json({ error: "ID laporan tidak valid." }, { status: 400 });
  }

  try {
    const { rows: currentRows } = await query<OperationsReportRow>(
      "select * from public.operations_reports where id = $1",
      [id],
    );
    const current = currentRows[0];
    if (!current) return Response.json({ error: "Laporan tidak ditemukan." }, { status: 404 });

    const allowed =
      action === "collect"
        ? current.status === "approved"
        : current.status === "submitted" || current.status === "under_review";
    if (!allowed) {
      return Response.json({ error: "Status laporan tidak memungkinkan untuk aksi ini." }, { status: 409 });
    }

    const basePayload: Record<string, unknown> = isRecord(current.payload)
      ? { ...current.payload }
      : {};
    let nextStatus: OperationsReport["status"];
    let successMessage = "Status laporan berhasil diperbarui.";

    if (action === "approve") {
      const slot = getApprovalSlotForRole(callerRole);
      if (!slot) {
        return Response.json(
          {
            error:
              "Approval laporan hanya dapat dilakukan oleh akun Staff Admin atau Owner / Manajer.",
          },
          { status: 403 },
        );
      }
      const existingApprovals = parseReportApprovals(basePayload.approvals) ?? {};
      if (existingApprovals[slot]) {
        return Response.json(
          {
            error: `Laporan ini sudah Anda setujui sebagai ${getApprovalSlotLabel(slot)}.`,
          },
          { status: 409 },
        );
      }
      const nextApprovals: ReportApprovals = {
        ...existingApprovals,
        [slot]: {
          approvedAt: new Date().toISOString(),
          approvedBy: getApprovalSlotLabel(slot),
        },
      };
      const serialized = serializeReportApprovals(nextApprovals);
      if (serialized) {
        basePayload.approvals = serialized;
      }
      nextStatus = hasDualApprovals(nextApprovals) ? "approved" : "under_review";
      successMessage = buildApprovalSuccessMessage(nextApprovals);
    } else if (action === "request-revision") {
      const slot = getApprovalSlotForRole(callerRole);
      if (!slot) {
        return Response.json(
          {
            error:
              "Permintaan revisi hanya dapat dilakukan oleh akun Staff Admin atau Owner / Manajer.",
          },
          { status: 403 },
        );
      }
      delete basePayload.approvals;
      nextStatus = "revision_requested";
      successMessage = "Permintaan revisi laporan telah dikirim.";
    } else {
      nextStatus = "collected";
      successMessage = "Laporan telah ditandai diterima.";
    }

    const { rows: updatedRows } = await query<OperationsReportRow>(
      `update public.operations_reports
       set status = $1,
           notes = case when $2 then $3 else notes end,
           payload = $4::jsonb
       where id = $5 and status = $6
       returning *`,
      [
        nextStatus,
        action === "request-revision",
        notes,
        JSON.stringify(basePayload),
        id,
        current.status,
      ],
    );
    const updated = updatedRows[0];
    if (!updated) {
      return Response.json({ error: "Laporan berubah di perangkat lain. Muat ulang sebelum mencoba lagi." }, { status: 409 });
    }

    return Response.json({
      success: true,
      message: successMessage,
      report: mapOperationsReportRow(updated),
    });
  } catch (error) {
    console.error("PostgreSQL report status request failed", error);
    return Response.json({ error: "Status laporan gagal diperbarui." }, { status: 503 });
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

  const { id } = await params;
  return await deleteOperationsReport(id);
}
