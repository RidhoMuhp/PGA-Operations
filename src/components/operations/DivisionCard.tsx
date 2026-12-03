import Link from "next/link";
import { ArrowUpRight, Factory, Lock, Package, Recycle, Sparkles } from "lucide-react";
import { DivisionDefinition } from "@/data/mockOperations";

const icons = {
  factory: Factory,
  warehouse: Package,
  recycle: Recycle,
  cleaning: Sparkles,
};

const accents = {
  emerald: {
    icon: "bg-brand-50 text-brand-700 border-brand-100",
    badge: "bg-brand-50 text-brand-700",
  },
  blue: {
    icon: "bg-blue-50 text-blue-700 border-blue-100",
    badge: "bg-blue-50 text-blue-700",
  },
  amber: {
    icon: "bg-amber-50 text-amber-700 border-amber-100",
    badge: "bg-amber-50 text-amber-800",
  },
  violet: {
    icon: "bg-violet-50 text-violet-700 border-violet-100",
    badge: "bg-violet-50 text-violet-700",
  },
};

export interface DivisionMetrics {
  attendanceToday: number | string;
  submittedReports: number | string;
  pendingApprovals: number | string;
}

export default function DivisionCard({
  division,
  metrics,
  locked = false,
}: {
  division: DivisionDefinition;
  metrics: DivisionMetrics;
  locked?: boolean;
}) {
  const Icon = icons[division.icon];
  const accent = accents[division.accent as keyof typeof accents] ?? accents.emerald;
  const hasPending =
    typeof metrics.pendingApprovals === "number" && metrics.pendingApprovals > 0;

  const cardInner = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg border ${
              locked
                ? "border-slate-200 bg-slate-100 text-slate-400"
                : accent.icon
            }`}
          >
            <Icon size={19} strokeWidth={1.9} />
          </div>
          <div className="min-w-0">
            <h3
              className={`text-[15px] font-semibold transition-colors ${
                locked
                  ? "text-slate-500 line-through decoration-slate-400"
                  : "text-slate-900 group-hover:text-brand-700"
              }`}
            >
              {division.name}
            </h3>
            <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-slate-500">
              {division.description}
            </p>
          </div>
        </div>
        {locked ? (
          <Lock
            size={15}
            className="mt-0.5 shrink-0 text-slate-400"
            aria-hidden="true"
          />
        ) : (
          <ArrowUpRight
            size={16}
            className="mt-0.5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-600"
            aria-hidden="true"
          />
        )}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3.5">
        <div>
          <p className="tabular text-lg font-semibold text-slate-900">
            {metrics.attendanceToday}
          </p>
          <p className="text-[11px] text-slate-500">Absensi</p>
        </div>
        <div>
          <p className="tabular text-lg font-semibold text-slate-900">
            {metrics.submittedReports}
          </p>
          <p className="text-[11px] text-slate-500">Laporan</p>
        </div>
        <div>
          <p
            className={`tabular text-lg font-semibold ${
              hasPending ? "text-amber-700" : "text-slate-900"
            }`}
          >
            {metrics.pendingApprovals}
          </p>
          <p className="text-[11px] text-slate-500">Pending</p>
        </div>
      </div>
    </>
  );

  if (locked) {
    return (
      <div
        aria-disabled="true"
        title="Workspace terkunci untuk level akses Anda"
        className="flex cursor-not-allowed select-none flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-4 opacity-80 shadow-xs transition-colors hover:border-slate-300 hover:bg-slate-100"
      >
        {cardInner}
      </div>
    );
  }

  return (
    <Link
      href={division.href}
      aria-label={`Buka workspace ${division.name}`}
      className="group flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50/15"
    >
      {cardInner}
    </Link>
  );
}
