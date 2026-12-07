"use client";

import { cn } from "cn";
import { useState } from "react";
import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { FEATURE_STATUSES, FEATURE_STATUS_LABEL, FEATURE_STATUS_MARK, type FeatureStatus } from "@shared/features";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { plural } from "@/lib/format";

/** Colours per status; the mark (○ ✓ ! –) always says it too. */
export const STATUS_TONE: Record<FeatureStatus, { on: string; chip: string }> = {
  not_checked: { on: "border-neutral-500 bg-neutral-700 text-white", chip: "border-neutral-300 bg-white text-neutral-700" },
  works: { on: "border-green-700 bg-green-600 text-white", chip: "border-green-300 bg-green-50 text-green-800" },
  has_issues: { on: "border-amber-700 bg-amber-500 text-white", chip: "border-amber-300 bg-amber-50 text-amber-900" },
  not_in_build: { on: "border-neutral-500 bg-neutral-400 text-white", chip: "border-neutral-200 bg-neutral-100 text-neutral-500" },
  out_of_scope: { on: "border-neutral-500 bg-neutral-400 text-white", chip: "border-neutral-200 bg-neutral-100 text-neutral-500" },
};

/**
 * One click sets a feature's status on one platform (SPEC §8.1). Works while issues are still open on that platform
 * asks first. Read-only shows the current status only.
 */
export function StatusPills({
  name,
  platform,
  status,
  openIssues,
  readOnly,
  showPlatform,
  onChange,
}: {
  name: string;
  platform: Platform;
  status: FeatureStatus;
  /** Linked issues open on this platform. */
  openIssues: number;
  readOnly: boolean;
  showPlatform: boolean;
  onChange: (status: FeatureStatus) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const label = PLATFORM_LABEL[platform];
  const pick = (s: FeatureStatus) => {
    if (s === status) return;
    if (s === "works" && openIssues > 0) setConfirming(true);
    else onChange(s);
  };
  return (
    <div className="flex items-center gap-1.5" data-testid={`status-${platform}`} data-status={status}>
      {showPlatform ? <span className="w-14 shrink-0 text-xs text-neutral-500">{label}</span> : null}
      <div role="radiogroup" aria-label={`${name} on ${label}`} className="flex gap-0.5">
        {FEATURE_STATUSES.map((s) => {
          const on = s === status;
          return (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={FEATURE_STATUS_LABEL[s]}
              title={`${FEATURE_STATUS_LABEL[s]}${showPlatform ? ` on ${label}` : ""}`}
              disabled={readOnly && !on}
              onClick={readOnly ? undefined : () => pick(s)}
              className={cn(
                "flex h-6 min-w-6 items-center justify-center gap-1 rounded-full border px-1.5 text-xs font-semibold transition-colors",
                on ? STATUS_TONE[s].on : "border-neutral-200 bg-white text-neutral-500 hover:border-neutral-400 hover:text-neutral-800",
                readOnly && "cursor-default",
                readOnly && !on && "opacity-40",
              )}
            >
              <span aria-hidden>{s === "out_of_scope" ? "✕" : FEATURE_STATUS_MARK[s]}</span>
              {on ? <span className="hidden font-medium sm:inline">{FEATURE_STATUS_LABEL[s]}</span> : null}
            </button>
          );
        })}
      </div>
      <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark {name} as Works?</DialogTitle>
            <DialogDescription>
              {plural(openIssues, "issue")} {openIssues === 1 ? "is" : "are"} still open on {label}. Mark it Works anyway?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setConfirming(false);
                onChange("works");
              }}
            >
              Mark Works anyway
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** "Has issues" that no longer has open issues: a one-click hint (SPEC §8.1). */
export function ZeroOpenHint({ onWorks, readOnly }: { onWorks: () => void; readOnly: boolean }) {
  if (readOnly) return <span className="text-xs text-neutral-500">0 open</span>;
  return (
    <button type="button" onClick={onWorks} className="text-xs font-medium text-indigo-700 underline-offset-2 hover:underline">
      0 open — mark Works?
    </button>
  );
}
