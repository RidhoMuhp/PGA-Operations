import type { ReactNode } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";

export type AlertTone = "info" | "success" | "warning" | "danger";

const toneConfig: Record<
  AlertTone,
  { container: string; iconColor: string; Icon: typeof Info }
> = {
  info: {
    container: "border-blue-200 bg-blue-50/80 text-blue-900",
    iconColor: "text-blue-600",
    Icon: Info,
  },
  success: {
    container: "border-emerald-200 bg-emerald-50/90 text-emerald-900",
    iconColor: "text-emerald-600",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-amber-200 bg-amber-50/90 text-amber-900",
    iconColor: "text-amber-600",
    Icon: AlertTriangle,
  },
  danger: {
    container: "border-red-200 bg-red-50/90 text-red-900",
    iconColor: "text-red-600",
    Icon: AlertCircle,
  },
};

export function Alert({
  tone = "info",
  title,
  children,
  className = "",
}: {
  tone?: AlertTone;
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  const { container, iconColor, Icon } = toneConfig[tone];
  const role = tone === "danger" || tone === "warning" ? "alert" : "status";

  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${container} ${className}`}
    >
      <Icon size={18} className={`mt-0.5 shrink-0 ${iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 leading-relaxed">
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

export function FormErrorAlert({
  message,
  details = [],
  className = "",
}: {
  message: string;
  details?: string[];
  className?: string;
}) {
  if (!message && details.length === 0) return null;
  return (
    <Alert tone="danger" className={className}>
      {message && (
        <p className={details.length > 0 ? "font-semibold" : undefined}>
          {message}
        </p>
      )}
      {details.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
          {details.map((item, index) => (
            <li key={`${index}-${item}`}>{item}</li>
          ))}
        </ul>
      )}
    </Alert>
  );
}
