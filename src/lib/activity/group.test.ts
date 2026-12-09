import { describe, expect, it } from "vitest";
import type { ClaudeActivity } from "@/lib/claude/types";
import { groupActivity } from "./group";

const at = (min: number) => new Date(Date.UTC(2026, 11, 1, 12, 0) - min * 60_000).toISOString();
const ev = (min: number, over: Partial<ClaudeActivity>): ClaudeActivity => ({
  at: at(min),
  by: "Anna",
  type: "screen_reviewed",
  data: { platform: "ios" },
  issue: null,
  screenKey: "101-1",
  screenName: "HOME",
  ...over,
});

describe("groupActivity", () => {
  it("groups the same person, kind and platform within 10 minutes", () => {
    const g = groupActivity("abc", [ev(0, {}), ev(3, { screenKey: "101-2" }), ev(9, {}), ev(30, {})]);
    expect(g.map((x) => [x.count, x.text])).toEqual([
      [3, "reviewed 3 screens on iOS"],
      [1, "HOME reviewed on iOS"],
    ]);
    expect(g[0]!.href).toBe("/p/abc/s/101-1?platform=ios");
  });

  it("keeps people, platforms and kinds apart", () => {
    const g = groupActivity("abc", [ev(0, {}), ev(1, { by: "Ben" }), ev(2, { data: { platform: "android" } }), ev(3, { type: "build_shot_added" })]);
    expect(g).toHaveLength(4);
  });

  it("groups across other lines in between (iOS and Android reviewed in turn)", () => {
    const android = { data: { platform: "android" } };
    const g = groupActivity("abc", [ev(0, {}), ev(1, android), ev(2, {}), ev(3, android), ev(4, { type: "round_started", data: { round: 2 } }), ev(5, {})]);
    expect(g.map((x) => x.text)).toEqual(["reviewed 3 screens on iOS", "reviewed 2 screens on Android", "round 2 started"]);
  });

  it("links issues, names sends by template title, and respects the limit", () => {
    const g = groupActivity(
      "abc",
      [
        ev(0, { type: "issues_sent", data: { template: "create-jira", count: 3 }, screenKey: null }),
        ev(1, { type: "reply_added", issue: 12, data: null }),
        ev(2, { type: "round_started", data: { round: 2 }, screenKey: null }),
      ],
      2,
    );
    expect(g.map((x) => x.text)).toEqual(["sent 3 issues to Create Jira tickets", "#12 replied"]);
    expect(g[0]!.href).toBeNull();
    expect(g[1]!.href).toContain("issue=12");
  });
});
