import Link from "next/link";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { plural } from "@/lib/format";
import type { RecheckSummary } from "@/lib/stats-types";
import { RECHECK_SEARCH } from "@/lib/step/recheck";
import { stepPath } from "@/lib/step/types";
import { StartRoundButton } from "./start-round-button";

/** Round card (SPEC §8): one shared round; re-check progress and Start re-check per platform; (team) Start new round. */
export function RoundCard({
  slug,
  round,
  platforms,
  recheck,
  openCount,
  isTeam,
  readOnly = false,
}: {
  slug: string;
  round: number;
  platforms: readonly Platform[];
  recheck: Partial<Record<Platform, RecheckSummary>>;
  openCount: number;
  isTeam: boolean;
  /** Archived project: no re-check or new round. */
  readOnly?: boolean;
}) {
  const single = platforms.length === 1;
  return (
    <section aria-label="Round" className="flex flex-col gap-3 rounded-xl border bg-white p-5">
      <h2 className="font-medium" data-testid="round-title">
        Round {round}
        {round === 1 ? " · first build" : ""}
      </h2>
      {round === 1 ? (
        <p className="text-muted-foreground text-sm">
          When a new build is ready, start a new round. You then upload new build shots and re-check each open issue.
        </p>
      ) : (
        platforms.map((p) => {
          const r = recheck[p];
          if (!r) return null;
          return <RecheckLine key={p} slug={slug} summary={r} label={single ? null : PLATFORM_LABEL[p]} readOnly={readOnly} />;
        })
      )}
      {isTeam ? (
        <div className="flex flex-wrap gap-2">
          <StartRoundButton slug={slug} round={round} openCount={openCount} />
        </div>
      ) : null}
    </section>
  );
}

function RecheckLine({ slug, summary, label, readOnly }: { slug: string; summary: RecheckSummary; label: string | null; readOnly: boolean }) {
  const { total, done, pending, platform } = summary;
  const first = pending[0];
  const left = pending.reduce((n, p) => n + p.count, 0);
  const search = `${RECHECK_SEARCH}&platform=${platform}`;
  return (
    <div className="flex flex-col gap-2" data-testid={`recheck-${platform}`}>
      <p className="text-sm font-medium" data-testid={`recheck-title-${platform}`}>
        {label ? `${label} · ` : ""}re-checked {done} / {total} open issues
      </p>
      {total > 0 ? <Progress value={(done / total) * 100} aria-label={label ? `Issues re-checked on ${label}` : "Issues re-checked"} /> : null}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-muted-foreground flex-1 text-sm">
          {total === 0
            ? "No open issues from earlier rounds — nothing to re-check."
            : left === 0
              ? "Every issue from earlier rounds is re-checked."
              : `${plural(left, "issue")} from earlier rounds ${left === 1 ? "is" : "are"} waiting on ${plural(pending.length, "screen")}.`}
        </p>
        {first && !readOnly ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`${stepPath(slug, first.key)}${search}`}>{label ? `Start re-check on ${label}` : "Start re-check"}</Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
