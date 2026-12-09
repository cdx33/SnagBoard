import { cn } from "cn";
import { CheckIcon, CircleDotIcon, CircleIcon, RedoIcon } from "lucide-react";
import type { StageStatus } from "@/lib/journey/types";

/** Stage status as an icon (✓ done · ● current · ○ to do · ⤼ skipped); the text label always sits next to it. */
export function StageMark({
  status,
  className,
}: {
  status: StageStatus;
  className?: string;
}) {
  const cls = cn("size-4 shrink-0", className);
  switch (status) {
    case "done":
      return <CheckIcon aria-hidden className={cn(cls, "text-green-700")} />;
    case "current":
      return (
        <CircleDotIcon aria-hidden className={cn(cls, "text-indigo-600")} />
      );
    case "skipped":
      return (
        <RedoIcon aria-hidden className={cn(cls, "text-muted-foreground")} />
      );
    case "todo":
      return <CircleIcon aria-hidden className={cn(cls, "text-neutral-400")} />;
  }
}

/** The 8-segment bar of the compact journey. */
export function StageBar({
  statuses,
  className,
}: {
  statuses: StageStatus[];
  className?: string;
}) {
  return (
    <span aria-hidden className={cn("flex gap-0.5", className)}>
      {statuses.map((s, i) => (
        <span
          key={i}
          className={cn(
            "h-1.5 w-2 rounded-full",
            s === "done" && "bg-green-600",
            s === "skipped" && "bg-neutral-300",
            s === "current" && "bg-indigo-600",
            s === "todo" && "bg-neutral-200",
          )}
        />
      ))}
    </span>
  );
}
