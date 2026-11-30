import { ReportStatus } from "@/types/report";
import { Badge, type BadgeTone } from "@/components/ui/Badge";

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

export function getReportStatusLabel(status: ReportStatus): string {
  return labelByStatus[status];
}

export default function ReportStatusBadge({ status }: { status: ReportStatus }) {
  return (
    <Badge tone={toneByStatus[status]} dot>
      {labelByStatus[status]}
    </Badge>
  );
}
