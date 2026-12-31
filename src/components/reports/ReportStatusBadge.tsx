import { CheckCircle2 } from "lucide-react";
import type { ReportApprovals, ReportStatus } from "@/types/report";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import {
  formatReportApprovalSummary,
  hasAdminApproval,
  hasDualApprovals,
  hasManagerApproval,
} from "@/lib/reportApprovals";

const toneByStatus: Record<ReportStatus, BadgeTone> = {
  draft: "neutral",
  submitted: "info",
  under_review: "warning",
  revision_requested: "danger",
  approved: "success",
  collected: "violet",
};

const labelByStatus: Record<ReportStatus, string> = {
  draft: "Draft",
  submitted: "Disubmit",
  under_review: "Dalam Tinjauan",
  revision_requested: "Perlu Revisi",
  approved: "Disetujui",
  collected: "Diterima",
};

export function getReportStatusLabel(
  status: ReportStatus,
  approvals?: ReportApprovals,
): string {
  if (approvals) {
    return formatReportApprovalSummary(status, approvals);
  }
  return labelByStatus[status];
}

export default function ReportStatusBadge({
  status,
  approvals,
}: {
  status: ReportStatus;
  approvals?: ReportApprovals;
}) {
  const adminOk = hasAdminApproval(approvals);
  const managerOk = hasManagerApproval(approvals);
  const bothOk = hasDualApprovals(approvals);

  if (status === "approved" && bothOk) {
    return (
      <Badge tone="success">
        <CheckCircle2 size={12} aria-hidden="true" />
        Disetujui Admin &amp; Manajer
      </Badge>
    );
  }

  if (status === "collected" && bothOk) {
    return (
      <div className="inline-flex flex-wrap items-center gap-1">
        <Badge tone="violet" dot>
          {labelByStatus.collected}
        </Badge>
        <Badge tone="success">
          <CheckCircle2 size={11} aria-hidden="true" />
          Admin &amp; Manajer
        </Badge>
      </div>
    );
  }

  if (status === "under_review" && (adminOk || managerOk)) {
    return (
      <div className="inline-flex flex-wrap items-center gap-1">
        {adminOk && (
          <Badge tone="info">
            <CheckCircle2 size={11} aria-hidden="true" />
            Approve Admin
          </Badge>
        )}
        {managerOk && (
          <Badge tone="brand">
            <CheckCircle2 size={11} aria-hidden="true" />
            Approve Manajer
          </Badge>
        )}
        <Badge tone="warning" dot>
          {adminOk ? "Menunggu Manajer" : "Menunggu Admin"}
        </Badge>
      </div>
    );
  }

  return (
    <Badge tone={toneByStatus[status]} dot>
      {labelByStatus[status]}
    </Badge>
  );
}
