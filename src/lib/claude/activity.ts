import { ISSUE_TYPE_LABEL, PLATFORM_LABEL, type IssueType, type Platform } from "@shared/constants";
import { STATUS_LABEL } from "@/lib/issues/rules";
import { snagId, utcStamp } from "@/lib/exports/format";
import type { ClaudeActivity, ClaudeDataset } from "./types";

/** activity.md (PACKAGE-FORMAT §5): one line per event, newest first, by UTC day. Pure. */

export const ACTIVITY_FORMAT = "snag-claude-activity@1";
export const ACTIVITY_MAX_LINES = 2000;

const str = (v: unknown): string | null => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const platformWord = (v: unknown) => (v === "ios" || v === "android" ? PLATFORM_LABEL[v as Platform] : null);
const statusWord = (v: unknown) => (typeof v === "string" && v in STATUS_LABEL ? STATUS_LABEL[v as keyof typeof STATUS_LABEL].toLowerCase() : String(v));
const valueWord = (field: string, v: unknown, features: ReadonlyMap<string, string>): string => {
  if (v === null || v === undefined || v === "") return "—";
  if (field === "type") return ISSUE_TYPE_LABEL[v as IssueType] ?? String(v);
  if (field === "featureId") return features.get(String(v)) ?? "a feature";
  if (field === "duplicateOf") return snagId(Number(v));
  if (field === "platforms" && Array.isArray(v)) return v.map((p) => platformWord(p) ?? String(p)).join(", ");
  return String(v);
};
const FIELD_WORD: Record<string, string> = {
  elementName: "element",
  body: "description",
  severity: "severity",
  assignee: "assignee",
  type: "type",
  featureId: "feature",
  expected: "Expected",
  platforms: "platforms",
};

/** What happened, in words (without time, person and issue). */
export function activityText(e: Pick<ClaudeActivity, "type" | "data" | "screenName">, features: ReadonlyMap<string, string> = new Map()): string {
  const d = e.data ?? {};
  const on = platformWord(d.platform);
  switch (e.type) {
    case "issue_created": {
      const where = [str(d.target) === "build" ? "build shot" : "design", str(d.shape) ?? "pin"].join(" ");
      return `created (${where}${on ? ` · ${on}` : ""})${d.source === "claude" && d.batch === undefined ? " · suggested by Claude" : ""}`;
    }
    case "issue_edited": {
      if (d.recheck === "still_there") return `re-checked${on ? ` on ${on}` : ""}: still there`;
      if (d.confirmed === "expected") return "auto Expected confirmed";
      if (d.confirmed === "feature") return "auto feature link confirmed";
      const from = obj(d.from) ?? {};
      const to = obj(d.to) ?? {};
      const parts = Object.keys(to).map((field) => {
        if (field === "duplicateOf") return to[field] === null ? "no longer a duplicate" : `marked duplicate of ${valueWord(field, to[field], features)}`;
        if (field === "body") return "description edited";
        if (field === "severityConfirmed") return "severity confirmed";
        return `${FIELD_WORD[field] ?? field} ${valueWord(field, from[field], features)} → ${valueWord(field, to[field], features)}`;
      });
      return parts.length > 0 ? parts.join(" · ") : "edited";
    }
    case "issue_moved": {
      const fromScreen = obj(d.fromScreen);
      if (fromScreen) return `moved from ${str(fromScreen.name) ?? "another screen"} to ${str(obj(d.toScreen)?.name) ?? "the original screen"}`;
      return `moved${on ? ` on ${on}` : ""}`;
    }
    case "status_changed": {
      const words = `${statusWord(d.from)} → ${statusWord(d.to)}`;
      if (d.from === "suggested" && d.to === "open") return "suggestion accepted";
      return on ? `${on}: ${words}` : words;
    }
    case "issue_deleted":
      return d.from === "suggested" || d.rejected ? "suggestion rejected" : "deleted";
    case "issue_restored":
      return "restored";
    case "reply_added":
      return "replied";
    case "screen_reviewed":
      return `${e.screenName ?? "screen"} reviewed${on ? ` on ${on}` : ""}`;
    case "screen_unreviewed":
      return `${e.screenName ?? "screen"} marked not reviewed${on ? ` on ${on}` : ""}`;
    case "build_shot_added":
      return `${e.screenName ?? "screen"} · ${on ? `${on} ` : ""}build shot added${typeof d.round === "number" ? ` (round ${d.round})` : ""}`;
    case "round_started":
      return `round ${str(d.round) ?? "?"} started`;
    case "first_pass_completed":
      return d.auto === false ? "first pass finished early" : "first pass complete";
    case "suggestions_imported":
      return `${str(d.count) ?? "?"} suggestions pasted`;
    case "jira_keys_set":
      if (typeof d.number === "number") return d.to ? `Jira key ${String(d.to)}` : "Jira key removed";
      return `Jira keys set on ${str(d.count) ?? "?"} issues`;
    case "proposals_linked":
      if (typeof d.number === "number") return d.to ? `proposal created: ${String(d.to)}` : "proposal link removed";
      return `proposal links set on ${str(d.count) ?? "?"} issues`;
    case "issues_sent":
      return `sent ${str(d.count) ?? "?"} issues to ${str(d.template) ?? "?"}`;
    case "changes_applied": {
      const n = Array.isArray(d.changes) ? d.changes.length : 0;
      const created = Array.isArray(d.created) ? d.created.length : 0;
      const rejected = Array.isArray(d.rejected) ? d.rejected.length : 0;
      const what = [
        n > 0 ? `${n} change${n === 1 ? "" : "s"}` : null,
        created > 0 ? `${created} new suggestion${created === 1 ? "" : "s"}` : null,
        rejected > 0 ? `${rejected} suggestion${rejected === 1 ? "" : "s"} rejected` : null,
      ]
        .filter(Boolean)
        .join(" + ");
      return d.undoOf ? `undid Claude changes (${what || "nothing"})` : `applied Claude changes (${what || "nothing"})`;
    }
    case "project_copied": {
      const from = obj(d.from);
      return `copied from ${str(from?.name) ?? "another project"}`;
    }
    case "screen_duplicate_marked": {
      const original = obj(d.original);
      const moved = Array.isArray(d.moved) ? d.moved.length : 0;
      return `${e.screenName ?? "screen"} hidden as duplicate of ${str(original?.name) ?? "another screen"}${moved > 0 ? ` (${moved} issue${moved === 1 ? "" : "s"} moved)` : ""}`;
    }
    case "screen_duplicate_cleared":
      return `${e.screenName ?? "screen"} unhidden${d.undo ? " (undo)" : ""}`;
    case "journey_marked": {
      const mark = MARK_WORD[str(d.mark) ?? ""] ?? "journey stage marked";
      return d.undo ? `undid "${mark}"` : `${mark}${typeof d.round === "number" && d.mark === "handed_off" ? ` (round ${d.round})` : ""}`;
    }
  }
}

const MARK_WORD: Readonly<Record<string, string>> = {
  features_skipped: "skipped the Features stage",
  features_done: "marked Features done",
  handed_off: "marked handed off",
};

/** One activity line, `- 14:20 · Anna · SNAG-12 · iOS: open → resolved · via Claude ("note")`. */
export function activityLine(e: ClaudeActivity, features?: ReadonlyMap<string, string>): string {
  const time = e.at.slice(11, 16);
  const who = e.by ?? "someone";
  const subject = e.issue !== null ? ` · ${snagId(e.issue)}` : "";
  const d = e.data ?? {};
  const via = d.source === "claude" && (d.batch !== undefined || e.type === "changes_applied") ? ` · via Claude${typeof d.note === "string" && d.note ? ` ("${d.note.replace(/\s+/g, " ").slice(0, 200)}")` : ""}` : "";
  return `- ${time} · ${who}${subject} · ${activityText(e, features)}${via}`;
}

export function renderActivity(c: Pick<ClaudeDataset, "data" | "activity" | "activitySince" | "activityTruncated" | "featureIndex">, opts: { heading?: boolean } = {}): string {
  const features = new Map(c.featureIndex.map((f) => [f.id, f.name]));
  const out: string[] = [];
  if (opts.heading !== false) {
    out.push(
      `# Activity — ${c.data.project.name}`,
      `- As of: ${utcStamp(c.data.exportedAt)} · Since: ${c.activitySince ? utcStamp(new Date(c.activitySince)) : "the start of the project"}`,
      `- Events: ${c.activity.length}${c.activityTruncated ? ` (the newest ${ACTIVITY_MAX_LINES}; older events are left out)` : ""}`,
      "",
      `<!-- ${ACTIVITY_FORMAT} -->`,
      "",
    );
  }
  if (c.activity.length === 0) out.push("No activity in this window.", "");
  let day = "";
  for (const e of c.activity) {
    const d = e.at.slice(0, 10);
    if (d !== day) {
      if (day !== "") out.push("");
      out.push(`## ${d}`);
      day = d;
    }
    out.push(activityLine(e, features));
  }
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}
