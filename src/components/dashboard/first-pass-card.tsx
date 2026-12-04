import Link from "next/link";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { FinishFirstPassButton } from "./finish-first-pass";

/** First-pass progress (SPEC §8): one bar per enabled platform. Before it's complete it is the main thing on the page. */
export function FirstPassCard({
  slug,
  reviewed,
  platforms,
  total,
  complete,
  done,
  continueHref,
  isTeam,
}: {
  slug: string;
  /** Screens reviewed per platform. */
  reviewed: Partial<Record<Platform, number>>;
  platforms: readonly Platform[];
  total: number;
  /** Screens reviewed on every platform. */
  complete: number;
  done: boolean;
  continueHref: string | null;
  isTeam: boolean;
}) {
  const single = platforms.length === 1;
  const summary = platforms.map((p) => `${single ? "" : `${PLATFORM_LABEL[p]} `}${reviewed[p] ?? 0} / ${total}`).join(" · ");
  return (
    <section aria-label="First pass" className="flex max-w-xl flex-col gap-3 rounded-xl border bg-white p-5">
      <h2 className="font-medium" data-testid="first-pass-title">
        {done ? "First pass complete" : "First pass"}: {summary} screens reviewed
      </h2>
      {platforms.map((p) => (
        <div key={p} className="flex items-center gap-3">
          {single ? null : <span className="w-16 shrink-0 text-sm font-medium">{PLATFORM_LABEL[p]}</span>}
          <Progress
            value={total ? ((reviewed[p] ?? 0) / total) * 100 : 0}
            aria-label={single ? "Screens reviewed" : `Screens reviewed on ${PLATFORM_LABEL[p]}`}
            data-testid={`first-pass-${p}`}
          />
        </div>
      ))}
      <p className="text-muted-foreground text-sm">
        {done
          ? complete < total
            ? "The first pass was finished early. Screens left unreviewed are still open for review."
            : "Every screen was reviewed."
          : single
            ? "Walk through every screen and mark it reviewed. The numbers, rounds and issue list open up once you're done."
            : "Walk through every screen and mark it reviewed on each platform. The numbers, rounds and issue list open up once you're done."}
      </p>
      <div className="flex flex-wrap gap-2">
        {continueHref ? (
          <Button asChild variant={done ? "outline" : "default"}>
            <Link href={continueHref}>{done ? "Open the screens" : "Continue reviewing"}</Link>
          </Button>
        ) : null}
        {!done && isTeam ? <FinishFirstPassButton slug={slug} unreviewed={total - complete} /> : null}
      </div>
    </section>
  );
}
