"use client";

import { cn } from "cn";
import { CheckIcon, RotateCcwIcon } from "lucide-react";
import { SeverityChip } from "@/components/issues/thread-popover";
import { Button } from "@/components/ui/button";
import { firstLine } from "@/lib/issues/rules";
import type { Platform } from "@shared/constants";
import { entryOn } from "@/lib/issues/platforms";
import type { IssueDto } from "@/lib/issues/types";

/**
 * Re-check list (SPEC §8): this screen's open issues from earlier rounds, each with big
 * **Still there** / **Fixed** buttons. "Fixed" resolves the issue (Undo toast); "Still there"
 * confirms it in the current round.
 */
export function RecheckPanel({
  platform,
  label,
  round,
  issues,
  openNumber,
  onSelect,
  onStillThere,
  onFixed,
}: {
  /** The platform being re-checked (SPEC §5: per platform). */
  platform: Platform;
  /** "iOS" when the project checks two platforms, else null. */
  label: string | null;
  round: number;
  /** Open issues of this screen created before `round`. */
  issues: readonly IssueDto[];
  openNumber: number | null;
  onSelect: (issue: IssueDto) => void;
  onStillThere: (issue: IssueDto) => void;
  onFixed: (issue: IssueDto) => void;
}) {
  const confirmedIn = (i: IssueDto) => entryOn(i, platform)?.lastConfirmedRound ?? null;
  const left = issues.filter((i) => confirmedIn(i) !== round).length;
  return (
    <section aria-label="Re-check" className="flex max-h-[55%] shrink-0 flex-col border-b bg-indigo-50/40">
      <div className="flex items-center gap-2 px-3 pt-2.5 pb-1.5">
        <RotateCcwIcon className="size-4 text-indigo-700" aria-hidden />
        <h2 className="text-sm font-semibold">
          Re-check · Round {round}
          {label ? ` · ${label}` : ""}
        </h2>
        <span className="text-muted-foreground ml-auto text-xs" aria-live="polite">
          {issues.length === 0 ? "Nothing to re-check here" : left === 0 ? "All checked" : `${left} to check`}
        </span>
      </div>
      {issues.length === 0 ? (
        <p className="text-muted-foreground px-3 pb-3 text-sm">No open issues from earlier rounds on this screen. Go to the next screen to re-check.</p>
      ) : (
        <ul className="flex flex-col gap-2 overflow-y-auto px-3 pb-3">
          {issues.map((issue) => {
            const confirmed = confirmedIn(issue) === round;
            return (
              <li
                key={issue.id}
                data-testid="recheck-item"
                aria-current={issue.number === openNumber ? "true" : undefined}
                className={cn("flex flex-col gap-2 rounded-lg border bg-white p-2.5", issue.number === openNumber && "border-indigo-400")}
              >
                <button
                  type="button"
                  aria-label={`Show issue #${issue.number}: ${issue.elementName}`}
                  onClick={() => onSelect(issue)}
                  className="flex flex-col gap-0.5 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                >
                  <span className="flex items-center gap-2 text-sm">
                    <span className="font-semibold tabular-nums">#{issue.number}</span>
                    <SeverityChip severity={issue.severity} />
                    <span className="min-w-0 truncate font-medium" title={issue.elementName}>
                      {issue.elementName}
                    </span>
                  </span>
                  <span className="text-muted-foreground line-clamp-2 text-sm">{firstLine(issue.body, 140)}</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    aria-pressed={confirmed}
                    aria-label={`Still there: #${issue.number}`}
                    onClick={() => onStillThere(issue)}
                    className="h-10 border-neutral-400 text-neutral-900 hover:bg-neutral-50 aria-pressed:bg-neutral-800 aria-pressed:text-white aria-pressed:hover:bg-neutral-900"
                  >
                    {confirmed ? <CheckIcon aria-hidden /> : null} Still there
                  </Button>
                  <Button
                    variant="outline"
                    aria-label={`Fixed: #${issue.number}`}
                    onClick={() => onFixed(issue)}
                    className="h-10 border-green-500 text-green-800 hover:bg-green-50"
                  >
                    Fixed
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Footer of the side panel in re-check mode: the primary action is the next screen to re-check. */
export function RecheckFooter({ leftHere, hasNext, onNext }: { leftHere: number; hasNext: boolean; onNext: () => void }) {
  return (
    <Button className="w-full" variant={leftHere === 0 ? "default" : "outline"} onClick={onNext} disabled={!hasNext}>
      {hasNext ? "Next screen to re-check" : "No other screens to re-check"}
    </Button>
  );
}
