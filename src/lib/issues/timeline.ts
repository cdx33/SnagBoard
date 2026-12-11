import { PLATFORM_LABEL, isPlatform, type EventType, type Platform } from "@shared/constants";
import { templateTitle } from "@/lib/send/titles";

/**
 * Issue progress timeline (SPEC §6.2): Logged → Sent to … / Jira key → Fixed on iOS (round N) → Verified on iOS in round N /
 * Reopened / Still there, plus Proposal created (B19). Built from the issue's events plus the project events that name it (sends,
 * bulk Jira keys, bulk proposal links). Pure.
 */

export interface TimelineEvent {
  at: string;
  by: string | null;
  type: EventType;
  data: Record<string, unknown> | null;
  /** Round the event happened in. */
  round: number;
}

export type TimelineKind = "logged" | "accepted" | "sent" | "jira" | "proposal" | "confirmed" | "fixed" | "verified" | "wont_fix" | "reopened" | "still_there" | "moved";

export interface TimelineStep {
  kind: TimelineKind;
  at: string;
  by: string | null;
  platform: Platform | null;
  round: number;
  text: string;
  /** B19: the proposal's review URL ("Proposal created"). */
  url?: string;
}

export function buildTimeline(issue: { number: number; roundCreated: number }, list: readonly TimelineEvent[]): TimelineStep[] {
  const out: TimelineStep[] = [];
  const sorted = [...list].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const e of sorted) {
    const d = e.data ?? {};
    const p = isPlatform(d.platform) ? d.platform : null;
    const on = p ? ` on ${PLATFORM_LABEL[p]}` : "";
    const push = (kind: TimelineKind, text: string) => out.push({ kind, at: e.at, by: e.by, platform: p, round: e.round, text });
    switch (e.type) {
      case "issue_created":
        push("logged", d.source === "claude" ? `Suggested by Claude · round ${e.round}` : `Logged · round ${e.round}`);
        break;
      case "issues_sent":
        push("sent", `Sent to ${templateTitle(typeof d.template === "string" ? d.template : null)}`);
        break;
      case "jira_keys_set": {
        const keys = d.keys && typeof d.keys === "object" ? (d.keys as Record<string, unknown>) : null;
        const key = keys ? keys[String(issue.number)] : d.to;
        push("jira", typeof key === "string" && key ? `Jira key ${key}` : "Jira key removed");
        break;
      }
      case "proposals_linked": {
        const urls = d.urls && typeof d.urls === "object" ? (d.urls as Record<string, unknown>) : null;
        const url = urls ? urls[String(issue.number)] : d.to;
        if (typeof url === "string" && url) out.push({ kind: "proposal", at: e.at, by: e.by, platform: null, round: e.round, text: "Proposal created", url });
        else push("proposal", "Proposal link removed");
        break;
      }
      case "issue_edited": {
        if (d.recheck === "still_there") push("still_there", `Still there${on} in round ${e.round}`);
        const to = d.to && typeof d.to === "object" ? (d.to as Record<string, unknown>) : {};
        if (to.severityConfirmed === true) push("confirmed", "Severity confirmed");
        break;
      }
      case "issue_moved": {
        const fromScreen = d.fromScreen && typeof d.fromScreen === "object" ? (d.fromScreen as Record<string, unknown>) : null;
        if (fromScreen) push("moved", `Moved from ${typeof fromScreen.name === "string" ? fromScreen.name : "another screen"}`);
        break;
      }
      case "status_changed": {
        const from = String(d.from);
        const to = String(d.to);
        if (from === "suggested" && to === "open") push("accepted", "Suggestion accepted");
        else if (to === "resolved")
          push(e.round > issue.roundCreated ? "verified" : "fixed", e.round > issue.roundCreated ? `Verified fixed${on} in round ${e.round}` : `Fixed${on} · round ${e.round}`);
        else if (to === "wont_fix") push("wont_fix", `Won't fix${on}`);
        else if (to === "open" && (from === "resolved" || from === "wont_fix")) push("reopened", `Reopened${on} · round ${e.round}`);
        break;
      }
      default:
        break;
    }
  }
  return out;
}
