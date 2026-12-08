import { utcStamp } from "@/lib/exports/format";
import type { ClaudeOptions } from "./options";

/** "Changes since …" (SPEC §9.2): when the window starts, and which issues changed in it. Pure. */

export interface SinceResult {
  since: { at: string; label: string } | null;
  /** Said in README when the mode could not apply as asked. */
  note: string | null;
}

/** Start of the window for the options; `roundStarts[0]` = round 1. */
export function resolveSince(o: Pick<ClaudeOptions, "mode" | "since">, ctx: { lastClaudeExportAt: Date | null; roundStarts: readonly Date[] }): SinceResult {
  if (o.mode === "since_last") {
    if (!ctx.lastClaudeExportAt) return { since: null, note: "No earlier Claude export, so everything in scope is included." };
    return { since: { at: ctx.lastClaudeExportAt.toISOString(), label: `the last Claude export (${utcStamp(ctx.lastClaudeExportAt)})` }, note: null };
  }
  if (o.mode !== "since" || !o.since) return { since: null, note: null };
  if (o.since.kind === "date") return { since: { at: new Date(o.since.at).toISOString(), label: utcStamp(new Date(o.since.at)) }, note: null };
  const round = Math.min(Math.max(1, o.since.round), ctx.roundStarts.length);
  const at = ctx.roundStarts[round - 1]!;
  return {
    since: { at: at.toISOString(), label: `round ${round} started (${utcStamp(at)})` },
    note: round !== o.since.round ? `Round ${o.since.round} hasn't started; showing since round ${round}.` : null,
  };
}

/** Issues created since `at`, or with any event since `at` (number order). */
export function changedSince(
  issues: readonly { number: number; createdAt: string | Date }[],
  events: readonly { issue: number | null; at: string | Date }[],
  at: string | Date,
): number[] {
  const t = new Date(at).getTime();
  const out = new Set<number>();
  for (const i of issues) if (new Date(i.createdAt).getTime() >= t) out.add(i.number);
  for (const e of events) if (e.issue !== null && new Date(e.at).getTime() >= t) out.add(e.issue);
  return [...out].sort((a, b) => a - b);
}
