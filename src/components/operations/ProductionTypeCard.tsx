import Link from "next/link";
import { ArrowRight, Factory, Package } from "lucide-react";
import { ProductionType } from "@/data/mockOperations";

const toneStyles: Record<string, string> = {
  amber: "bg-amber-50 text-amber-700 border-amber-100",
  blue: "bg-blue-50 text-blue-700 border-blue-100",
  violet: "bg-violet-50 text-violet-700 border-violet-100",
  cyan: "bg-cyan-50 text-cyan-700 border-cyan-100",
  orange: "bg-orange-50 text-orange-700 border-orange-100",
  green: "bg-emerald-50 text-emerald-700 border-emerald-100",
  rose: "bg-brand-50 text-brand-700 border-brand-100",
};

export default function ProductionTypeCard({
  type,
  attendanceCount,
  reportCount,
}: {
  type: ProductionType;
  attendanceCount: number | string;
  reportCount: number | string;
}) {
  const iconTone = toneStyles[type.tone] ?? toneStyles.rose;
  const Icon = type.icon === "factory" ? Factory : Package;

  return (
    <Link
      href={`/divisions/production/${type.id}`}
      className="group flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50/15"
    >
      <div className="flex items-start justify-between gap-3">
        <div
          className={`grid h-10 w-10 place-items-center rounded-lg border ${iconTone}`}
        >
          <Icon size={19} />
        </div>
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
          Lini produksi
        </span>
      </div>
      <h3 className="mt-4 text-[15px] font-semibold text-slate-900 transition-colors group-hover:text-brand-700">
        {type.name}
      </h3>
      <p className="mt-1 flex-1 text-sm leading-5 text-slate-500">
        {type.description}
      </p>
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3.5">
        <div className="flex gap-5">
          <div>
            <p className="tabular text-sm font-semibold text-slate-900">
              {attendanceCount}
            </p>
            <p className="text-[11px] text-slate-500">Absensi hari ini</p>
          </div>
          <div>
            <p className="tabular text-sm font-semibold text-slate-900">
              {reportCount}
            </p>
            <p className="text-[11px] text-slate-500">Laporan</p>
          </div>
        </div>
        <span className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-slate-50 text-slate-500 transition-colors group-hover:border-brand-600 group-hover:bg-brand-600 group-hover:text-white">
          <ArrowRight size={15} />
        </span>
      </div>
    </Link>
  );
}
