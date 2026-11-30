import type { ButtonHTMLAttributes, ReactNode } from "react";

export type ButtonVariant =
  | "primary"
  | "success"
  | "secondary"
  | "danger"
  | "danger-outline"
  | "ghost";

export type ButtonSize = "xs" | "sm" | "md" | "lg";

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-brand-600 text-white border border-transparent hover:bg-brand-700 active:bg-brand-800 shadow-xs",
  success:
    "bg-emerald-600 text-white border border-transparent hover:bg-emerald-700 active:bg-emerald-800 shadow-xs",
  secondary:
    "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100 shadow-xs",
  danger:
    "bg-red-600 text-white border border-transparent hover:bg-red-700 active:bg-red-800 shadow-xs",
  "danger-outline":
    "bg-white text-red-700 border border-red-200 hover:bg-red-50 hover:border-red-300 active:bg-red-100",
  ghost:
    "bg-transparent text-slate-600 border border-transparent hover:bg-slate-100 hover:text-slate-900",
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: "min-h-8 px-2.5 py-1.5 text-xs gap-1.5 rounded-lg",
  sm: "min-h-9 px-3 py-1.5 text-xs gap-1.5 rounded-lg",
  md: "min-h-10 px-4 py-2 text-sm gap-2 rounded-lg",
  lg: "min-h-11 px-5 py-2.5 text-sm gap-2 rounded-lg",
};

export function buttonClasses({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
} = {}) {
  return [
    "inline-flex items-center justify-center font-semibold transition-colors duration-150",
    "disabled:cursor-not-allowed disabled:opacity-50",
    variantClasses[variant],
    sizeClasses[size],
    fullWidth ? "w-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  children: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
  type = "button",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses({ variant, size, fullWidth, className })}
      {...props}
    >
      {children}
    </button>
  );
}
