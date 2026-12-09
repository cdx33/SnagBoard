import { cn } from "cn";
import { CheckCheckIcon, CheckIcon, CircleAlertIcon, CircleIcon, type LucideIcon } from "lucide-react";
import { SCREEN_STATUS_LABEL, type ScreenStatus } from "@/lib/step/screen-status";

const ICON: Record<ScreenStatus, LucideIcon> = {
  not_reviewed: CircleIcon,
  reviewed: CheckIcon,
  open: CircleAlertIcon,
  fixed: CheckCheckIcon,
};

const TONE: Record<ScreenStatus, string> = {
  not_reviewed: "text-muted-foreground",
  reviewed: "text-green-700",
  open: "text-foreground",
  fixed: "text-green-700",
};

/** Screen status as icon + text (SPEC §7), never colour alone. `tag` prefixes the platform when there are two. */
export function ScreenStatusBadge({
  status,
  open,
  tag,
  className,
  labelClassName,
}: {
  status: ScreenStatus;
  /** Open count, shown after "Has open issues". */
  open?: number;
  tag?: string | null;
  className?: string;
  /** E.g. `sr-only 2xl:not-sr-only` where space is tight: the icon stays, the text is still read out. */
  labelClassName?: string;
}) {
  const Icon = ICON[status];
  const label = `${SCREEN_STATUS_LABEL[status]}${status === "open" && open ? ` (${open})` : ""}${status === "fixed" ? " ✓" : ""}`;
  return (
    <span data-testid="screen-status" data-status={status} className={cn("inline-flex items-center gap-1 text-[11px] leading-4 whitespace-nowrap", TONE[status], className)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      {tag ? <span className="font-medium">{tag}</span> : null}
      <span className={labelClassName}>{label}</span>
    </span>
  );
}
