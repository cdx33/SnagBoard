"use client";

import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import type { FeaturePlatformStates } from "@shared/features";
import { Checkbox } from "@/components/ui/checkbox";
import { formatAgo } from "@/lib/format";

/** A feature's states to check on one platform (SPEC §1): tick = "checked by Anna · 2 h ago". */
export function StatesChecklist({
  featureName,
  states,
  platformState,
  platform,
  showPlatform,
  readOnly,
  onToggle,
}: {
  featureName: string;
  states: readonly string[];
  platformState: FeaturePlatformStates;
  platform: Platform;
  showPlatform: boolean;
  readOnly: boolean;
  onToggle: (state: string, checked: boolean) => void;
}) {
  if (states.length === 0) return null;
  const ticks = platformState[platform]?.states ?? {};
  const done = states.filter((s) => ticks[s]).length;
  return (
    <fieldset className="flex flex-col gap-1" data-testid={`states-${platform}`}>
      <legend className="mb-1 text-xs font-medium text-neutral-600">
        States to check{showPlatform ? ` · ${PLATFORM_LABEL[platform]}` : ""} · {done} / {states.length}
      </legend>
      {states.map((s) => {
        const tick = ticks[s];
        return (
          <label key={s} className="flex items-center gap-2 text-sm">
            <Checkbox
              checked={Boolean(tick)}
              disabled={readOnly}
              onCheckedChange={(v) => onToggle(s, v === true)}
              aria-label={`${featureName}: ${s}${showPlatform ? ` on ${PLATFORM_LABEL[platform]}` : ""}`}
            />
            <span className="min-w-0 flex-1">{s}</span>
            {tick ? (
              <span className="text-xs text-neutral-500">
                checked by {tick.by} · {formatAgo(tick.at)}
              </span>
            ) : null}
          </label>
        );
      })}
    </fieldset>
  );
}
