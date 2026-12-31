import type { AuthRole } from "@/lib/authRoles";
import type { Json } from "@/types/database";
import type {
  ReportApprovalRecord,
  ReportApprovalRole,
  ReportApprovals,
  ReportStatus,
} from "@/types/report";

const LEGACY_APPROVAL_MARKER_REGEX =
  /\n?<!--PGA_APPROVALS:(\{[\s\S]*?\})-->\s*$/;

export const REPORT_APPROVAL_ACCOUNT_ROLES: readonly AuthRole[] = [
  "admin_staff",
  "manager",
] as const;

export function getApprovalSlotForRole(
  role: AuthRole | null | undefined,
): ReportApprovalRole | null {
  if (role === "admin_staff") return "admin";
  if (role === "manager") return "manager";
  return null;
}

export function getApprovalSlotLabel(slot: ReportApprovalRole): string {
  return slot === "admin" ? "Staff Admin" : "Owner / Manajer";
}

export function getApprovalSlotShortLabel(slot: ReportApprovalRole): string {
  return slot === "admin" ? "Admin" : "Manajer";
}

function parseApprovalRecord(value: unknown): ReportApprovalRecord | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record.approvedAt !== "string" ||
    !record.approvedAt.trim() ||
    typeof record.approvedBy !== "string" ||
    !record.approvedBy.trim()
  ) {
    return undefined;
  }
  return {
    approvedAt: record.approvedAt.trim(),
    approvedBy: record.approvedBy.trim(),
  };
}

export function parseReportApprovals(
  value: unknown,
): ReportApprovals | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const admin = parseApprovalRecord(record.admin);
  const manager = parseApprovalRecord(record.manager);
  if (!admin && !manager) return undefined;
  return {
    ...(admin ? { admin } : {}),
    ...(manager ? { manager } : {}),
  };
}

export function isValidReportApprovalsValue(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (record.admin !== undefined && !parseApprovalRecord(record.admin)) {
    return false;
  }
  if (record.manager !== undefined && !parseApprovalRecord(record.manager)) {
    return false;
  }
  return true;
}

export function serializeReportApprovals(
  approvals: ReportApprovals | undefined,
): Json | undefined {
  const parsed = parseReportApprovals(approvals);
  if (!parsed) return undefined;
  return {
    ...(parsed.admin
      ? {
          admin: {
            approvedAt: parsed.admin.approvedAt,
            approvedBy: parsed.admin.approvedBy,
          },
        }
      : {}),
    ...(parsed.manager
      ? {
          manager: {
            approvedAt: parsed.manager.approvedAt,
            approvedBy: parsed.manager.approvedBy,
          },
        }
      : {}),
  };
}

export function hasAdminApproval(approvals?: ReportApprovals): boolean {
  return Boolean(approvals?.admin);
}

export function hasManagerApproval(approvals?: ReportApprovals): boolean {
  return Boolean(approvals?.manager);
}

export function hasDualApprovals(approvals?: ReportApprovals): boolean {
  return Boolean(approvals?.admin && approvals?.manager);
}

export function hasRoleApprovedReport(
  approvals: ReportApprovals | undefined,
  role: AuthRole | null | undefined,
): boolean {
  const slot = getApprovalSlotForRole(role);
  if (!slot) return false;
  return Boolean(approvals?.[slot]);
}

export function extractLegacyApprovalsFromNotes(
  rawNotes: string | null | undefined,
): { notes?: string; approvals?: ReportApprovals } {
  if (!rawNotes) return {};
  const match = LEGACY_APPROVAL_MARKER_REGEX.exec(rawNotes);
  if (!match) {
    const trimmed = rawNotes.trim();
    return trimmed ? { notes: trimmed } : {};
  }

  let approvals: ReportApprovals | undefined;
  try {
    approvals = parseReportApprovals(JSON.parse(match[1]));
  } catch {
    approvals = undefined;
  }

  const cleanNotes = rawNotes.slice(0, match.index).trim();
  return {
    ...(cleanNotes ? { notes: cleanNotes } : {}),
    ...(approvals ? { approvals } : {}),
  };
}

export function attachLegacyApprovalsToNotes(
  notes: string | null | undefined,
  approvals: ReportApprovals | undefined,
): string | null {
  const cleanNotes = extractLegacyApprovalsFromNotes(notes).notes ?? "";
  const parsed = parseReportApprovals(approvals);
  if (!parsed) {
    return cleanNotes || null;
  }
  const marker = `<!--PGA_APPROVALS:${JSON.stringify(parsed)}-->`;
  return cleanNotes ? `${cleanNotes}\n${marker}` : marker;
}

export function formatReportApprovalSummary(
  status: ReportStatus,
  approvals?: ReportApprovals,
): string {
  const adminOk = hasAdminApproval(approvals);
  const managerOk = hasManagerApproval(approvals);

  if (status === "approved") {
    if (adminOk && managerOk) return "Disetujui Admin & Manajer";
    return "Disetujui";
  }
  if (status === "collected") {
    if (adminOk && managerOk) return "Diterima (Admin & Manajer)";
    return "Diterima";
  }
  if (status === "under_review") {
    if (adminOk && !managerOk) return "Disetujui Admin · Menunggu Manajer";
    if (managerOk && !adminOk) return "Disetujui Manajer · Menunggu Admin";
    return "Dalam Tinjauan";
  }
  if (status === "submitted") return "Disubmit";
  if (status === "revision_requested") return "Perlu Revisi";
  return "Draft";
}
