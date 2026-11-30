import type { ReactNode } from "react";

export type BadgeTone =
  | "neutral"
  | "brand"
  | "info"
  | "warning"
  | "danger"
  | "success"
  | "violet";

const toneStyles: Record<BadgeTone, { wrapper: string; dot: string }> = {
  neutral: {
    wrapper: "border-slate-200 bg-slate-100 text-slate-700",
    dot: "bg-slate-400",
  },
  brand: {
    wrapper: "border-brand-200 bg-brand-50 text-brand-700",
    dot: "bg-brand-600",
  },
  info: {
    wrapper: "border-blue-200 bg-blue-50 text-blue-700",
    dot: "bg-blue-500",
  },
  warning: {
    wrapper: "border-amber-200 bg-amber-50 text-amber-800",
    dot: "bg-amber-500",
  },
  danger: {
    wrapper: "border-red-200 bg-red-50 text-red-700",
    dot: "bg-red-500",
  },
  success: {
    wrapper: "border-emerald-200 bg-emerald-50 text-emerald-800",
    dot: "bg-emerald-500",
  },
  violet: {
    wrapper: "border-violet-200 bg-violet-50 text-violet-700",
    dot: "bg-violet-500",
  },
};

export function Badge({
  tone = "neutral",
  dot = false,
  className = "",
  children,
}: {
  tone?: BadgeTone;
  dot?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const styles = toneStyles[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${styles.wrapper} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`} aria-hidden="true" />}
      {children}
    </span>
  );
}
