import { describe, expect, it } from "vitest";
import { progressChips } from "./progress-chips";

const base = {
  status: "open" as const,
  severity: "P2" as const,
  severityConfirmed: true,
  jiraKey: null,
  lastSentTo: null,
  platforms: [
    { platform: "ios" as const, status: "open" as const },
    { platform: "android" as const, status: "open" as const },
  ],
  progress: { fixed: [], verified: [] },
};
const labels = (over: Partial<typeof base> | Record<string, unknown>, split = true) =>
  progressChips({ ...base, ...over } as unknown as Parameters<typeof progressChips>[0], { split }).map((c) => c.label);

describe("progressChips", () => {
  it.each([
    [{}, []],
    [{ severityConfirmed: false }, ["Severity?"]],
    [{ severityConfirmed: false, severity: "P3" }, []],
    [{ lastSentTo: "create-jira" }, ["Sent"]],
    [{ lastSentTo: "create-jira", jiraKey: "ABC-1" }, []],
    [{ progress: { fixed: ["ios"], verified: [] } }, ["Fixed iOS"]],
    [{ status: "resolved", progress: { fixed: ["ios", "android"], verified: [] } }, []],
    [{ status: "resolved", progress: { fixed: ["ios", "android"], verified: ["ios", "android"] } }, ["Verified"]],
    [{ progress: { fixed: ["ios"], verified: ["ios"] } }, ["Verified iOS"]],
    [{ status: "suggested", severityConfirmed: false }, []],
  ])("%o → %o", (over, want) => expect(labels(over)).toEqual(want));

  it("drops platform names on one-platform projects", () => {
    expect(labels({ platforms: [{ platform: "ios", status: "open" }], progress: { fixed: ["ios"], verified: ["ios"] } }, false)).toEqual(["Verified"]);
  });
});
