"use client";

import { XIcon } from "lucide-react";
import { useSyncExternalStore } from "react";
import type { NextStep } from "@/lib/journey/types";
import { JourneyButton } from "./journey-actions";

const storageKey = (slug: string) => `snag:next:${slug}`;

/**
 * Next-step banner on project open (SPEC §6.1): one line with the primary button. × hides it for this browser session
 * until the rule or the round changes. The caller leaves it out in re-check.
 */
const EVENT = "snag:next-dismissed";
const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
function read(slug: string): string | null {
  try {
    return sessionStorage.getItem(storageKey(slug));
  } catch {
    return null;
  }
}

export function NextStepBanner({ slug, next, round }: { slug: string; next: NextStep | undefined; round: number }) {
  const id = next ? `${next.id}:${round}` : null;
  // The server render hides it ("ssr"); the browser reads this session's dismissal.
  const dismissed = useSyncExternalStore(subscribe, () => read(slug), () => "ssr");
  if (!next || !id || dismissed === "ssr" || dismissed === id) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(storageKey(slug), id);
    } catch {
      // Private mode: it just comes back next time.
    }
    window.dispatchEvent(new Event(EVENT));
  };

  return (
    <div
      role="status"
      data-testid="next-step-banner"
      className="flex flex-col gap-2 border-b bg-indigo-50/70 px-4 py-2.5 text-sm"
    >
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1">
          <span className="font-medium">Next step: </span>
          {next.sentence}
        </p>
        <button
          type="button"
          aria-label="Hide the next step"
          onClick={dismiss}
          className="text-muted-foreground -mr-1 shrink-0 rounded p-0.5 hover:bg-indigo-100"
        >
          <XIcon className="size-4" aria-hidden />
        </button>
      </div>
      <JourneyButton action={next.primary} size="sm" variant="outline" className="h-7 self-start bg-white" />
    </div>
  );
}
