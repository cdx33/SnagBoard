import { cn } from "cn";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * One empty-state pattern (SPEC §11): icon, an optional title, one sentence saying what to do next, and one button.
 * `size="sm"` for panels and cards, `"lg"` for whole pages.
 */
export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
  size = "sm",
  className,
}: {
  icon: LucideIcon;
  title?: string;
  text: ReactNode;
  action?: ReactNode;
  size?: "sm" | "lg";
  className?: string;
}) {
  return (
    <div
      data-testid="empty-state"
      className={cn(
        "flex flex-col items-center gap-2 text-center",
        size === "lg" ? "rounded-xl border border-dashed bg-white p-12" : "px-4 py-6 text-sm",
        className,
      )}
    >
      <Icon className={cn("text-muted-foreground", size === "lg" ? "size-8" : "size-5")} aria-hidden />
      {title ? <p className="font-medium">{title}</p> : null}
      <p className="text-muted-foreground max-w-sm">{text}</p>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
