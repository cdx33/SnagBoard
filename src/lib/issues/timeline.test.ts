import { describe, expect, it } from "vitest";
import { buildTimeline, type TimelineEvent } from "./timeline";

const ev = (at: string, type: TimelineEvent["type"], data: Record<string, unknown> | null, round = 1, by = "Anna"): TimelineEvent => ({
  at: `2026-12-0${at}T10:00:00.000Z`,
  by,
  type,
  data,
  round,
});

describe("buildTimeline (SPEC §6.2)", () => {
  it("logged → sent → Jira (bulk) → fixed → reopened → verified in a later round", () => {
    const steps = buildTimeline({ number: 12, roundCreated: 1 }, [
      ev("6", "status_changed", { platform: "ios", from: "resolved", to: "open" }, 1),
      ev("1", "issue_created", { number: 12, platform: "ios" }),
      ev("2", "issues_sent", { template: "create-jira", numbers: [12], count: 1 }),
      ev("3", "jira_keys_set", { count: 2, keys: { "12": "ABC-1", "13": "ABC-2" } }),
      ev("4", "issue_edited", { from: { severity: "P2" }, to: { severity: "P1" } }),
      ev("5", "status_changed", { platform: "ios", from: "open", to: "resolved" }, 1),
      ev("7", "issue_edited", { recheck: "still_there", platform: "ios", round: 2 }, 2),
      ev("8", "status_changed", { platform: "ios", from: "open", to: "resolved" }, 2),
    ]);
    expect(steps.map((s) => s.text)).toEqual([
      "Logged · round 1",
      "Sent to Create Jira tickets",
      "Jira key ABC-1",
      "Fixed on iOS · round 1",
      "Reopened on iOS · round 1",
      "Still there on iOS in round 2",
      "Verified fixed on iOS in round 2",
    ]);
    expect(steps.map((s) => s.kind)).toEqual(["logged", "sent", "jira", "fixed", "reopened", "still_there", "verified"]);
  });

  it("Claude suggestion accepted, severity confirmed, single Jira key, won't fix on Android", () => {
    const steps = buildTimeline({ number: 3, roundCreated: 2 }, [
      ev("1", "issue_created", { number: 3, source: "claude" }, 2, "Claude"),
      ev("2", "status_changed", { from: "suggested", to: "open", bulk: true }, 2),
      ev("3", "issue_edited", { from: { severityConfirmed: false }, to: { severityConfirmed: true } }, 2),
      ev("4", "jira_keys_set", { number: 3, from: null, to: "ABC-9" }, 2),
      ev("5", "status_changed", { platform: "android", from: "open", to: "wont_fix" }, 2),
      ev("6", "jira_keys_set", { number: 3, from: "ABC-9", to: null }, 2),
    ]);
    expect(steps.map((s) => s.text)).toEqual([
      "Suggested by Claude · round 2",
      "Suggestion accepted",
      "Severity confirmed",
      "Jira key ABC-9",
      "Won't fix on Android",
      "Jira key removed",
    ]);
  });

  it("ignores events that aren't progress (moves, replies, plain edits)", () => {
    expect(
      buildTimeline({ number: 1, roundCreated: 1 }, [ev("1", "issue_moved", {}), ev("2", "reply_added", {}), ev("3", "issue_edited", { to: { body: "x" } })]),
    ).toEqual([]);
  });
});
