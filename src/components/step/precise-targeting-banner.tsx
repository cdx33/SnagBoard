"use client";

import { CrosshairIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { RefreshDesignDialog } from "@/components/features/refresh-design-dialog";
import { Button } from "@/components/ui/button";

const storageKey = (slug: string) => `snag:precise-banner:${slug}`;
const EVENT = "snag:precise-banner-dismissed";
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

export interface RefreshTarget {
  projectId: string;
  figmaFileKey: string;
  screenKeys: readonly string[];
}

/**
 * Packages made before B16 have no element tree (SPEC §6.1 Banner): targeting falls back to texts and named layers.
 * The team gets Refresh design data; link holders are told to ask. × hides it for this browser session.
 */
export function PreciseTargetingBanner({
  slug,
  refresh,
  onRefreshed,
  className,
}: {
  slug: string;
  /** Team only (not archived): opens Refresh design data. */
  refresh: RefreshTarget | null;
  /** After a refresh (default: reload the server data). */
  onRefreshed?: () => void;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // The server render hides it ("ssr"); the browser reads this session's dismissal.
  const dismissed = useSyncExternalStore(subscribe, () => read(slug), () => "ssr");
  if (dismissed !== null) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(storageKey(slug), "1");
    } catch {
      // Private mode: it just comes back next time.
    }
    window.dispatchEvent(new Event(EVENT));
  };

  return (
    <div role="status" data-testid="precise-targeting-banner" className={className ?? "flex items-center gap-2 border-b bg-sky-50 px-4 py-2 text-sm text-sky-950"}>
      <CrosshairIcon className="size-4 shrink-0 text-sky-700" aria-hidden />
      <p className="min-w-0 flex-1">
        Re-make the package and Refresh design data for precise element targeting
        {refresh ? null : <span className="text-sky-800"> — ask your team to do it.</span>}
      </p>
      {refresh ? (
        <Button size="sm" variant="outline" className="h-7 bg-white" onClick={() => setOpen(true)}>
          Refresh design data
        </Button>
      ) : null}
      <button type="button" aria-label="Hide this tip" onClick={dismiss} className="-mr-1 shrink-0 rounded p-0.5 text-sky-800 hover:bg-sky-100">
        <XIcon className="size-4" aria-hidden />
      </button>
      {refresh ? (
        <RefreshDesignDialog
          open={open}
          onOpenChange={setOpen}
          slug={slug}
          projectId={refresh.projectId}
          figmaFileKey={refresh.figmaFileKey}
          screenKeys={refresh.screenKeys}
          onDone={() => (onRefreshed ? onRefreshed() : router.refresh())}
        />
      ) : null}
    </div>
  );
}
