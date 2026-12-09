"use client";

import { cn } from "cn";
import { HistoryIcon, MessageSquareIcon, MessagesSquareIcon } from "lucide-react";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { Segmented } from "@/components/app/segmented";
import { groupDuplicates } from "@/lib/issues/duplicates";
import { statusOn } from "@/lib/issues/platforms";
import { firstLine, isOnOlderShot, matchesFilter, newestFirst, type ListFilter } from "@/lib/issues/rules";
import type { IssueDto } from "@/lib/issues/types";
import { IssueProgressChips } from "./progress-chips";
import { SeverityChip, StatusChip } from "./thread-popover";

const EMPTY: Record<ListFilter, string> = {
  open: "No open issues on this screen. Click the design or build shot to add one.",
  all: "No issues on this screen yet. Click the design or build shot to add one.",
  mine: "You haven't commented on this screen yet. Click the design or build shot to add one.",
};

/**
 * Issues tab of the side panel (SPEC §6.1): this screen's issues on the shown platform (incl. both), newest first,
 * Open / All / Mine, with the open count per platform. Duplicates sit indented under their original (SPEC §8).
 * Rows are buttons, so the issues are reachable with Tab + Enter (SPEC §12).
 */
export function IssueList({
  issues,
  all,
  platform,
  platforms,
  filter,
  onFilter,
  me,
  currentShotId,
  openNumber,
  onSelect,
  readOnly,
}: {
  /** Issues on the shown platform, as seen there. */
  issues: IssueDto[];
  /** Every issue of the screen (for the per-platform counts). */
  all: IssueDto[];
  platform: Platform;
  platforms: readonly Platform[];
  filter: ListFilter;
  onFilter: (filter: ListFilter) => void;
  me: string | null;
  currentShotId: string | null;
  openNumber: number | null;
  onSelect: (issue: IssueDto) => void;
  readOnly: boolean;
}) {
  const shown = newestFirst(issues.filter((i) => matchesFilter(i, filter, me)));
  return (
    <div className="flex flex-col">
      <div className="flex items-center gap-2 px-3 py-2">
        <Segmented
          label="Show issues"
          value={filter}
          onChange={onFilter}
          options={[
            { value: "open", label: "Open" },
            { value: "all", label: "All" },
            { value: "mine", label: "Mine" },
          ]}
        />
        <span className="text-muted-foreground ml-auto text-xs tabular-nums">{shown.length}</span>
      </div>
      {platforms.length > 1 ? (
        <p className="text-muted-foreground px-3 pb-2 text-xs tabular-nums" data-testid="platform-counts">
          {platforms
            .map((p) => {
              const n = all.filter((i) => {
                if (i.duplicateOf !== null) return false;
                const st = statusOn(i, p);
                return st === "open" || (st === "suggested" && i.status === "suggested");
              }).length;
              return `${PLATFORM_LABEL[p]} ${n}`;
            })
            .join(" · ")}{" "}
          open
        </p>
      ) : null}
      {shown.length === 0 ? (
        <div className="text-muted-foreground flex flex-col items-center gap-2 px-6 py-10 text-center text-sm">
          <MessageSquareIcon className="size-6" />
          {readOnly
            ? "No issues to show."
            : filter === "mine" && !me
              ? "Set your name (top right) to see the issues you added."
              : EMPTY[filter]}
        </div>
      ) : (
        <ul aria-label="Issues on this screen" className="flex flex-col gap-px border-t">
          {groupDuplicates(shown).flatMap((g) => [g.issue, ...g.duplicates].map((issue, k) => {
            const nested = k > 0;
            const older = isOnOlderShot(issue, platform, currentShotId);
            const both = platforms.length > 1 && issue.platforms.length > 1;
            return (
              <li key={issue.id} className={cn(nested && "border-l-4 border-l-neutral-200 pl-3")}>
                <button
                  type="button"
                  aria-current={issue.number === openNumber ? "true" : undefined}
                  aria-label={`Issue #${issue.number}: ${issue.elementName}${issue.duplicateOf !== null ? ` (duplicate of #${issue.duplicateOf})` : ""}`}
                  disabled={issue.number === 0}
                  onClick={() => onSelect(issue)}
                  className={cn(
                    "flex w-full flex-col gap-1 border-b px-3 py-2.5 text-left outline-none hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-inset aria-[current]:bg-indigo-50",
                    issue.status === "suggested" && "bg-purple-50/50",
                    issue.duplicateOf !== null && "opacity-75",
                  )}
                >
                  <span className="flex items-center gap-2 text-sm">
                    <span className="font-semibold tabular-nums">{issue.number === 0 ? "…" : `#${issue.number}`}</span>
                    <SeverityChip severity={issue.severity} />
                    <span className="min-w-0 truncate font-medium" title={issue.elementName}>
                      {issue.elementName}
                    </span>
                    <span className="ml-auto shrink-0">
                      <StatusChip status={issue.status} />
                    </span>
                  </span>
                  <span className="text-muted-foreground line-clamp-1 text-sm">{firstLine(issue.body)}</span>
                  <IssueProgressChips issue={issue} split={platforms.length > 1} />
                  <span className="text-muted-foreground flex items-center gap-2 text-xs">
                    {issue.authorName}
                    {issue.duplicateOf !== null ? <span className="font-medium text-neutral-700">· Duplicate of #{issue.duplicateOf}</span> : null}
                    {issue.target === "build" ? <span>· Build</span> : null}
                    {both ? <span>· {issue.platforms.map((p) => PLATFORM_LABEL[p.platform]).join(" + ")}</span> : null}
                    {issue.assignee ? <span>· → {issue.assignee}</span> : null}
                    {issue.replyCount > 0 ? (
                      <span className="flex items-center gap-0.5">
                        · <MessagesSquareIcon className="size-3" /> {issue.replyCount}
                      </span>
                    ) : null}
                  </span>
                  {older ? (
                    <span className="flex items-center gap-1 text-xs text-amber-800">
                      <HistoryIcon className="size-3" /> On an older build shot · <span className="underline underline-offset-2">View it</span>
                    </span>
                  ) : null}
                </button>
              </li>
            );
          }))}
        </ul>
      )}
    </div>
  );
}
