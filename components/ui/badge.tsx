import * as React from "react";
import { cn } from "@/lib/utils/cn";

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: "default" | "violet" | "cyan" | "emerald" | "amber" | "rose";
}) {
  const styles = {
    default: "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]",
    violet: "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]",
    cyan: "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    emerald: "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    amber: "border-amber-500/25 bg-amber-500/10 text-amber-600 dark:text-amber-400",
    rose: "border-rose-500/25 bg-rose-500/10 text-rose-600 dark:text-rose-400",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium tracking-tight",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}
