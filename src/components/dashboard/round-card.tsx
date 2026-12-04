import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { plural } from "@/lib/format";
import type { RecheckSummary } from "@/lib/stats-types";
import { RECHECK_SEARCH } from "@/lib/step/recheck";
import { stepPath } from "@/lib/step/types";
import { StartRoundButton } from "./start-round-button";

/** Round card (SPEC §8): re-check progress, Start re-check, and (team) Start new round. */
export function RoundCard({
  slug,
  recheck,
  openCount,
  isTeam,
  readOnly = false,
}: {
  slug: string;
  recheck: RecheckSummary;
  openCount: number;
  isTeam: boolean;
  /** Archived project: no re-check or new round. */
  readOnly?: boolean;
}) {
  const { round, total, done, pending } = recheck;
  const firstPending = pending[0];
  const left = pending.reduce((n, p) => n + p.count, 0);
  return (
    <section aria-label="Round" className="flex flex-col gap-3 rounded-xl border bg-white p-5">
      <h2 className="font-medium" data-testid="round-title">
        Round {round}
        {round > 1 ? ` · re-checked ${done} / ${total} open issues` : " · first build"}
      </h2>
      {round > 1 && total > 0 ? <Progress value={(done / total) * 100} aria-label="Issues re-checked" /> : null}
      <p className="text-muted-foreground text-sm">
        {round === 1
          ? "When a new build is ready, start a new round. You then upload new build shots and re-check each open issue."
          : total === 0
            ? "No open issues from earlier rounds — nothing to re-check."
            : left === 0
              ? "Every issue from earlier rounds is re-checked."
              : `${plural(left, "issue")} from earlier rounds ${left === 1 ? "is" : "are"} waiting on ${plural(pending.length, "screen")}.`}
      </p>
      <div className="flex flex-wrap gap-2">
        {firstPending && !readOnly ? (
          <Button asChild>
            <Link href={`${stepPath(slug, firstPending.key)}${RECHECK_SEARCH}`}>Start re-check</Link>
          </Button>
        ) : null}
        {isTeam ? <StartRoundButton slug={slug} round={round} openCount={openCount} /> : null}
      </div>
    </section>
  );
}
