import { describe, expect, it } from "vitest";
import { applyChange, movesPlace } from "./optimistic";
import {
  addPlatform,
  deriveStatus,
  newEntry,
  overallResolved,
  pickPlatform,
  placeOn,
  removePlatform,
  setPlatformStatus,
  stateFor,
  toPlatformDtos,
  viewOn,
  type PlatformState,
} from "./platforms";
import type { IssueDto } from "./types";

const NOW = "2026-12-04T10:00:00.000Z";

const issue = (over: Partial<IssueDto> = {}): IssueDto => ({
  id: "i1",
  number: 7,
  screenKey: "101-1",
  severityConfirmed: true,
  progress: { fixed: [], verified: [] },
  target: "build",
  buildShotId: "ios-1",
  buildPlatform: "ios",
  shape: "pin",
  x: 0.2,
  y: 0.3,
  w: null,
  h: null,
  elementName: "Price",
  body: "Wrong colour",
  severity: "P2",
  status: "open",
  platforms: toPlatformDtos(stateFor(["ios", "android"], "open")),
  source: "human",
  roundCreated: 1,
  jiraKey: null,
  proposalUrl: null,
  assignee: null,
  type: null,
  expectedSpecs: null,
  element: null,
  visualFacts: null,
  featureId: null,
  autoData: null,
  duplicateOf: null,
  duplicates: [],
  lastSentAt: null,
  lastSentTo: null,
  authorName: "Ann",
  createdAt: NOW,
  updatedAt: NOW,
  version: 1,
  replyCount: 0,
  ...over,
});

describe("overall status (SPEC §5)", () => {
  it("is open if any platform is open, else resolved, else won't fix", () => {
    expect(deriveStatus(["resolved", "open"])).toBe("open");
    expect(deriveStatus(["resolved", "wont_fix"])).toBe("resolved");
    expect(deriveStatus(["wont_fix"])).toBe("wont_fix");
    expect(deriveStatus(["suggested", "suggested"])).toBe("suggested");
  });

  it("reports the latest resolve only when resolved overall", () => {
    const state: PlatformState = {
      ios: { ...newEntry("resolved"), resolvedAt: "2026-12-01T00:00:00.000Z", resolvedBy: "Ann" },
      android: { ...newEntry("resolved"), resolvedAt: "2026-12-02T00:00:00.000Z", resolvedBy: "Ben" },
    };
    expect(overallResolved(state)).toEqual({ resolvedAt: "2026-12-02T00:00:00.000Z", resolvedBy: "Ben" });
    expect(overallResolved({ ...state, android: newEntry("open") })).toEqual({ resolvedAt: null, resolvedBy: null });
  });
});

describe("per-platform status", () => {
  const state = stateFor(["ios", "android"], "open");

  it("resolving one platform leaves the other open", () => {
    const r = setPlatformStatus(state, "android", "resolved", "Ann", NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.android?.status).toBe("resolved");
    expect(r.state.ios?.status).toBe("open");
    expect(r.changed).toEqual([{ platform: "android", from: "open", to: "resolved" }]);
  });

  it("without a platform, changes every platform where allowed", () => {
    const mixed: PlatformState = { ios: newEntry("open"), android: newEntry("resolved") };
    const r = setPlatformStatus(mixed, null, "resolved", "Ann", NOW);
    expect(r.ok && r.changed.map((c) => c.platform)).toEqual(["ios"]);
    expect(setPlatformStatus({ ios: newEntry("open") }, null, "open", "Ann", NOW).ok).toBe(true);
  });

  it("refuses a platform the issue isn't on, and a transition that isn't allowed", () => {
    expect(setPlatformStatus({ ios: newEntry("open") }, "android", "resolved", "Ann", NOW).ok).toBe(false);
    expect(setPlatformStatus({ ios: newEntry("resolved") }, "ios", "wont_fix", "Ann", NOW).ok).toBe(false);
  });

  it("Also on adds the platform as open; Remove from keeps at least one", () => {
    const one: PlatformState = { ios: newEntry("resolved") };
    expect(addPlatform(one, "android").android?.status).toBe("open");
    expect(addPlatform({ ios: newEntry("suggested") }, "android").android?.status).toBe("suggested");
    expect(removePlatform(one, "ios")).toBeNull();
    expect(Object.keys(removePlatform(state, "android") ?? {})).toEqual(["ios"]);
  });

  it("viewOn shows that platform's status", () => {
    const i = issue({ platforms: toPlatformDtos({ ios: newEntry("open"), android: newEntry("resolved") }) });
    expect(viewOn(i, "android").status).toBe("resolved");
    expect(viewOn(i, "ios")).toBe(i);
  });
});

describe("placement on build shots (SPEC §6.2)", () => {
  it("uses its own shot on the creating platform, the same relative spot on the other", () => {
    const i = issue();
    expect(placeOn(i, "ios", "ios-2")).toEqual({ buildShotId: "ios-1", geometry: { x: 0.2, y: 0.3, w: null, h: null }, own: true });
    expect(placeOn(i, "android", "and-1")).toEqual({ buildShotId: "and-1", geometry: { x: 0.2, y: 0.3, w: null, h: null }, own: false });
  });

  it("a drag on the other platform moves only that platform", () => {
    const i = issue();
    expect(movesPlace(i, "android")).toBe(true);
    expect(movesPlace(i, "ios")).toBe(false);
    const moved = applyChange(i, { geometry: { x: 0.5, y: 0.6, w: null, h: null }, platform: "android", buildShotId: "and-1" }, "Ann", NOW);
    expect(moved.x).toBe(0.2);
    expect(placeOn(moved, "android", "and-2")).toEqual({ buildShotId: "and-1", geometry: { x: 0.5, y: 0.6, w: null, h: null }, own: true });
    const base = applyChange(i, { geometry: { x: 0.5, y: 0.6, w: null, h: null }, platform: "ios" }, "Ann", NOW);
    expect(base.x).toBe(0.5);
  });

  it("design issues are shared", () => {
    const d = issue({ target: "design", buildShotId: null, buildPlatform: null });
    expect(placeOn(d, "android", "and-1")).toMatchObject({ buildShotId: null, own: true });
  });
});

describe("optimistic changes", () => {
  it("derives the overall status after a per-platform change", () => {
    const r = applyChange(issue(), { status: "resolved", platform: "ios" }, "Ann", NOW);
    expect(r.status).toBe("open");
    expect(r.platforms.map((p) => p.status)).toEqual(["resolved", "open"]);
    const both = applyChange(r, { status: "resolved", platform: "android" }, "Ann", NOW);
    expect(both.status).toBe("resolved");
  });

  it("handles also-on, remove-from and assignee", () => {
    const one = issue({ platforms: toPlatformDtos({ ios: newEntry("open") }) });
    expect(applyChange(one, { alsoOn: "android" }, "", NOW).platforms.map((p) => p.platform)).toEqual(["ios", "android"]);
    expect(applyChange(issue(), { removeFrom: "ios" }, "", NOW).platforms.map((p) => p.platform)).toEqual(["android"]);
    expect(applyChange(one, { assignee: "Ben" }, "", NOW).assignee).toBe("Ben");
  });
});

describe("pickPlatform", () => {
  it("keeps a wanted enabled platform, else the first", () => {
    expect(pickPlatform(["ios", "android"], "android")).toBe("android");
    expect(pickPlatform(["ios"], "android")).toBe("ios");
    expect(pickPlatform(["android"], null)).toBe("android");
  });
});
