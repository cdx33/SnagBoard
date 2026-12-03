import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { FinishFirstPassButton } from "./finish-first-pass";

/** First-pass progress (SPEC §8). Before it's complete it is the main thing on the page. */
export function FirstPassCard({
  slug,
  reviewed,
  total,
  done,
  continueHref,
  isTeam,
}: {
  slug: string;
  reviewed: number;
  total: number;
  done: boolean;
  continueHref: string | null;
  isTeam: boolean;
}) {
  return (
    <section aria-label="First pass" className="flex max-w-xl flex-col gap-3 rounded-xl border bg-white p-5">
      <h2 className="font-medium">
        {done ? "First pass complete" : "First pass"}: {reviewed} / {total} screens reviewed
      </h2>
      <Progress value={total ? (reviewed / total) * 100 : 0} aria-label="Screens reviewed" />
      <p className="text-muted-foreground text-sm">
        {done
          ? reviewed < total
            ? "The first pass was finished early. Screens left unreviewed are still open for review."
            : "Every screen was reviewed."
          : "Walk through every screen and mark it reviewed. The numbers, rounds and issue list open up once you're done."}
      </p>
      <div className="flex flex-wrap gap-2">
        {continueHref ? (
          <Button asChild variant={done ? "outline" : "default"}>
            <Link href={continueHref}>{done ? "Open the screens" : "Continue reviewing"}</Link>
          </Button>
        ) : null}
        {!done && isTeam ? <FinishFirstPassButton slug={slug} unreviewed={total - reviewed} /> : null}
      </div>
    </section>
  );
}
