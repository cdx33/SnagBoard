import { cn } from "cn";
import { CheckCheckIcon, CheckIcon, CircleHelpIcon, SendIcon, type LucideIcon } from "lucide-react";
import { progressChips, type ProgressChip } from "@/lib/issues/progress-chips";
import type { IssueDto } from "@/lib/issues/types";

const ICON: Record<ProgressChip["kind"], LucideIcon> = { unconfirmed: CircleHelpIcon, sent: SendIcon, fixed: CheckIcon, verified: CheckCheckIcon };
const TONE: Record<ProgressChip["kind"], string> = {
  unconfirmed: "bg-white text-neutral-700 ring-neutral-400",
  sent: "bg-neutral-100 text-neutral-700 ring-neutral-300",
  fixed: "bg-green-50 text-green-800 ring-green-200",
  verified: "bg-green-100 text-green-800 ring-green-200",
};

/** Compact progress chips for issue lists (SPEC §6.2): Severity? · Sent · Fixed iOS · Verified. Icon + text. */
export function IssueProgressChips({ issue, split, className }: { issue: IssueDto; split: boolean; className?: string }) {
  return <ProgressChips chips={progressChips(issue, { split })} className={className} />;
}

export function ProgressChips({ chips, className }: { chips: readonly ProgressChip[]; className?: string }) {
  if (chips.length === 0) return null;
  return (
    <span className={cn("flex flex-wrap items-center gap-1", className)} data-testid="progress-chips">
      {chips.map((c) => {
        const Icon = ICON[c.kind];
        return (
          <span key={c.kind} title={c.title} data-chip={c.kind} className={cn("inline-flex items-center gap-0.5 rounded px-1 py-px text-[11px] font-medium ring-1", TONE[c.kind])}>
            <Icon className="size-3" aria-hidden />
            {c.label}
          </span>
        );
      })}
    </span>
  );
}
