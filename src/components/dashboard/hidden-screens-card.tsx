"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { postJson } from "@/lib/api-client";
import type { HiddenScreen } from "@/lib/step/duplicates";
import { stepPath } from "@/lib/step/types";

/** Dashboard card 9 (SPEC §8): screens hidden as duplicates — View · Unhide. Rendered only when there are any. */
export function HiddenScreensCard({ slug, screens, readOnly }: { slug: string; screens: HiddenScreen[]; readOnly: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function unhide(key: string) {
    setBusy(key);
    try {
      await postJson(`/api/p/${slug}/s/${key}/unhide`, { undoMove: false });
      toast.success("Screen is visible again. Moved issues stay on the original.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't unhide the screen.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Hidden duplicate screens" className="flex flex-col gap-3 rounded-xl border bg-white p-5" data-testid="hidden-screens-card">
      <div className="flex items-center gap-2">
        <EyeOffIcon className="text-muted-foreground size-4" aria-hidden />
        <h2 className="font-medium">Hidden duplicate screens</h2>
        <span className="text-muted-foreground text-sm">{screens.length}</span>
      </div>
      <p className="text-muted-foreground text-sm">Left out of counts, navigation and exports. Unhide puts a screen back; issues moved to the original stay there.</p>
      <ul className="flex flex-col divide-y">
        {screens.map((s) => (
          <li key={s.key} className="flex items-center gap-3 py-2" data-testid="hidden-screen" data-key={s.key}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.thumbUrl} alt="" className="h-12 w-8 shrink-0 rounded border object-cover object-top" loading="lazy" />
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm">
                <span className="font-medium">{s.displayName}</span>
                {s.stateLabel ? <span className="text-muted-foreground"> ({s.stateLabel})</span> : null}
                <span className="text-muted-foreground"> → duplicate of </span>
                <Link className="underline underline-offset-2" href={stepPath(slug, s.duplicateOf)}>
                  {s.duplicateOfName}
                </Link>
              </span>
              <span className="text-muted-foreground truncate text-xs">
                {[s.markedBy ? `by ${s.markedBy}` : null, s.markedAt ? new Date(s.markedAt).toLocaleDateString() : null, s.issueCount ? `${s.issueCount} issue${s.issueCount === 1 ? "" : "s"} kept` : null, s.note]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href={stepPath(slug, s.key)}>
                <EyeIcon aria-hidden /> View
              </Link>
            </Button>
            {readOnly ? null : (
              <Button variant="outline" size="sm" disabled={busy === s.key} onClick={() => void unhide(s.key)} data-testid="hidden-screen-unhide">
                Unhide
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
