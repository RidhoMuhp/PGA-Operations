import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export type StatTone = "brand" | "success" | "info" | "warning" | "violet" | "neutral";

const iconTones: Record<StatTone, string> = {
  brand: "bg-brand-50 text-brand-700 border-brand-100",
  success: "bg-emerald-50 text-emerald-700 border-emerald-100",
  info: "bg-blue-50 text-blue-700 border-blue-100",
  warning: "bg-amber-50 text-amber-700 border-amber-100",
  violet: "bg-violet-50 text-violet-700 border-violet-100",
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
};

export function StatCard({
  label,
  value,
  unit,
  note,
  icon,
  tone = "neutral",
  href,
}: {
  label: string;
  value: number | string;
  unit?: string;
  note?: string;
  icon: ReactNode;
  tone?: StatTone;
  href?: string;
}) {
  const content = (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500">{label}</p>
        <p className="tabular mt-2 text-2xl font-semibold tracking-tight text-slate-900">
          {value}
          {unit && (
            <span className="ml-1 text-xs font-medium text-slate-500">
              {unit}
            </span>
          )}
        </p>
        {note && (
          <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
            <span className="truncate">{note}</span>
            {href && (
              <ArrowUpRight
                size={13}
                className="shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-600"
                aria-hidden="true"
              />
            )}
          </p>
        )}
      </div>
      <span
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg border ${iconTones[tone]}`}
      >
        {icon}
      </span>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="group block rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-brand-300 hover:bg-brand-50/20"
      >
        {content}
      </Link>
    );
  }

  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      {content}
    </article>
  );
}
