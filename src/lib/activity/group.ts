import { PLATFORM_LABEL, isPlatform } from "@shared/constants";
import { activityText } from "@/lib/claude/activity";
import type { ClaudeActivity } from "@/lib/claude/types";
import { issueLink } from "@/lib/issues/types";
import { templateTitle } from "@/lib/send/titles";
import { stepPath } from "@/lib/step/types";

/**
 * Dashboard "Recent activity" (SPEC §8 item 8): events newest first, grouped when the same person does the same kind of
 * thing on the same platform within 10 minutes ("Anna reviewed 6 screens on iOS"). Pure.
 */

export const GROUP_WINDOW_MS = 10 * 60 * 1000;

export interface ActivityGroup {
  key: string;
  /** Newest event time (ISO). */
  at: string;
  by: string | null;
  text: string;
  count: number;
  /** Where a click goes: the issue, else the screen; null for project events. */
  href: string | null;
}

const platformOf = (e: ClaudeActivity) => (isPlatform(e.data?.platform) ? e.data.platform : null);

/** Events that read better as one line when repeated. */
function groupKind(e: ClaudeActivity): string | null {
  const p = platformOf(e) ?? "";
  switch (e.type) {
    case "screen_reviewed":
    case "build_shot_added":
      return `${e.type}:${p}`;
    case "issue_created":
      return `${e.type}:${e.data?.source === "claude" ? "claude" : "human"}`;
    case "status_changed":
      return `${e.type}:${String(e.data?.from)}>${String(e.data?.to)}:${p}`;
    default:
      return null;
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function groupText(first: ClaudeActivity, n: number): string {
  const p = platformOf(first);
  const on = p ? ` on ${PLATFORM_LABEL[p]}` : "";
  switch (first.type) {
    case "screen_reviewed":
      return `reviewed ${plural(n, "screen")}${on}`;
    case "build_shot_added":
      return `added ${plural(n, "build shot")}${on}`;
    case "issue_created":
      return first.data?.source === "claude" ? `pasted ${plural(n, "suggestion")} from Claude` : `logged ${plural(n, "issue")}`;
    case "status_changed": {
      const to = String(first.data?.to);
      if (first.data?.from === "suggested" && to === "open") return `accepted ${plural(n, "suggestion")}`;
      const verb = to === "resolved" ? "fixed" : to === "wont_fix" ? "marked won't fix" : to === "open" ? "reopened" : `set ${to}`;
      return `${verb} ${plural(n, "issue")}${on}`;
    }
    default:
      return activityText(first);
  }
}

/** One event in words, with the issue number up front. */
export function eventText(e: ClaudeActivity): string {
  if (e.type === "issues_sent") return `sent ${plural(Number(e.data?.count ?? 0), "issue")} to ${templateTitle(String(e.data?.template ?? ""))}`;
  const text = activityText(e);
  return e.issue !== null ? `#${e.issue} ${text}` : text;
}

function hrefOf(slug: string, e: ClaudeActivity): string | null {
  if (e.issue !== null && e.screenKey) return issueLink(slug, e.screenKey, e.issue, platformOf(e));
  if (e.screenKey) return stepPath(slug, e.screenKey, platformOf(e));
  return null;
}

export function groupActivity(slug: string, list: readonly ClaudeActivity[], limit = Infinity): ActivityGroup[] {
  const out: (ActivityGroup & { kind: string | null; lastAt: number })[] = [];
  for (const e of list) {
    const kind = groupKind(e);
    const at = Date.parse(e.at);
    // Join the latest group of the same kind by the same person in the window, even if other lines came between
    // (reviewing iOS and Android in turn gives two lines, not one per screen).
    const prev = kind === null ? undefined : out.findLast((g) => g.kind === kind && g.by === e.by && g.lastAt - at <= GROUP_WINDOW_MS);
    if (prev) {
      prev.count += 1;
      prev.lastAt = at;
      prev.text = groupText(e, prev.count);
      if (prev.href === null) prev.href = hrefOf(slug, e);
      continue;
    }
    if (out.length >= limit) break;
    out.push({ key: `${e.at}:${out.length}`, at: e.at, by: e.by, text: eventText(e), count: 1, href: hrefOf(slug, e), kind, lastAt: at });
  }
  return out.map((g) => ({ key: g.key, at: g.at, by: g.by, text: g.text, count: g.count, href: g.href }));
}
