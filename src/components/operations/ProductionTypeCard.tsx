import Link from "next/link";
import { History, Plus } from "lucide-react";
import ProductionLineIcon from "@/components/operations/ProductionLineIcon";
import { Badge } from "@/components/ui";
import { ProductionType } from "@/data/mockOperations";

export type DailyReportBadgeState = "submitted" | "draft" | "none" | "loading";

export default function ProductionTypeCard({
  type,
  attendanceCount,
  reportCount,
  todayStatus = "loading",
}: {
  type: ProductionType;
  attendanceCount: number | string;
  reportCount: number | string;
  todayStatus?: DailyReportBadgeState;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-brand-300">
      <div className="flex items-start justify-between gap-3">
        <ProductionLineIcon productionTypeId={type.id} size="lg" />
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {todayStatus === "submitted" && (
            <Badge tone="success" dot>
              Sudah diisi
            </Badge>
          )}
          {todayStatus === "draft" && (
            <Badge tone="warning" dot>
              Draft hari ini
            </Badge>
          )}
          {todayStatus === "none" && (
            <Badge tone="neutral">Belum diisi</Badge>
          )}
        </div>
      </div>

      <Link
        href={`/divisions/production/${type.id}/reports`}
        className="mt-4 block text-[15px] font-semibold text-slate-900 transition-colors hover:text-brand-700"
      >
        {type.name}
      </Link>
      <p className="mt-1 flex-1 text-sm leading-5 text-slate-500">
        {type.description}
      </p>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5">
        <div className="flex gap-4 text-xs">
          <div>
            <p className="tabular font-semibold text-slate-900">
              {attendanceCount}
            </p>
            <p className="text-[11px] text-slate-500">Hadir</p>
          </div>
          <div>
            <p className="tabular font-semibold text-slate-900">
              {reportCount}
            </p>
            <p className="text-[11px] text-slate-500">Laporan</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href={`/divisions/production/${type.id}/reports`}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            <History size={13} aria-hidden="true" />
            Riwayat
          </Link>
          <Link
            href={`/divisions/production/${type.id}/reports/new`}
            className="inline-flex min-h-8 items-center gap-1 rounded-lg bg-brand-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
          >
            <Plus size={13} aria-hidden="true" />
            Buat
          </Link>
        </div>
      </div>
    </div>
  );
}
