import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "success" | "warning" | "error" | "info" | "neutral";

export type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone;
};

const tones: Record<BadgeTone, string> = {
  success: "bg-success/10 text-success-text",
  warning: "bg-warning/15 text-warning-text",
  error: "bg-error/10 text-error-text",
  info: "bg-info/10 text-info-text",
  neutral: "bg-border text-foreground",
};

/** Status label. The text carries the meaning; colour is secondary. */
export function Badge({ tone = "neutral", className, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold",
        tones[tone],
        className,
      )}
      {...rest}
    />
  );
}
