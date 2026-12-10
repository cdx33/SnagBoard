import type { DesignContext } from "@shared/design-context";
import { FEATURE_LIMITS } from "@shared/features";

/** "From the design" state hints on the Features page (SPEC §8.1). Pure. */

const SHORT = { words: 3, chars: 30 } as const;
const MAX_SUGGESTIONS = 8;

/** Label notes short enough to be a state name ("Reached", "Out of stock"). */
export function shortLabels(ctx: DesignContext | null | undefined): string[] {
  const out: string[] = [];
  for (const item of ctx?.items ?? []) {
    if (item.source !== "label") continue;
    const text = item.text.replace(/\s+/g, " ").trim();
    if (!text || text.length > SHORT.chars || text.split(" ").length > SHORT.words) continue;
    if (!out.some((t) => t.toLowerCase() === text.toLowerCase())) out.push(text);
  }
  return out;
}

/**
 * State labels of a feature's screens (screen state labels first, then short label notes) that are not yet in
 * States to check, case-insensitive, first spelling wins, at most 8.
 */
export function suggestStates(
  statesToCheck: readonly string[],
  screens: readonly { stateLabel: string | null; labels: readonly string[] }[],
): string[] {
  const seen = new Set(statesToCheck.map((s) => s.toLowerCase()));
  const out: string[] = [];
  const add = (raw: string | null) => {
    const text = raw?.replace(/\s+/g, " ").trim();
    if (!text || text.length > FEATURE_LIMITS.state.max || seen.has(text.toLowerCase())) return;
    seen.add(text.toLowerCase());
    out.push(text);
  };
  for (const s of screens) add(s.stateLabel);
  for (const s of screens) for (const l of s.labels) add(l);
  return out.slice(0, MAX_SUGGESTIONS);
}
