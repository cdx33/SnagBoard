import { describe, expect, it } from "vitest";
import { newEntry, type IssuePlatformDto } from "@/lib/issues/platforms";
import type { IssueDto } from "@/lib/issues/types";
import { applyDashboardFilters, dashboardHref, DEFAULT_FILTERS, filtersToSearch, parseDashboardFilters, toApiQuery } from "./filters";

const on = (platform: IssuePlatformDto["platform"], over: Partial<IssuePlatformDto> = {}): IssuePlatformDto => ({
  platform,
  ...newEntry("open"),
  place: null,
  ...over,
});

const issue = (over: Partial<IssueDto>): IssueDto => ({
  id: "i",
  number: 1,
  screenKey: "101-1",
  severityConfirmed: true,
  progress: { fixed: [], verified: [] },
  target: "design",
  buildShotId: null,
  buildPlatform: null,
  shape: "pin",
  x: 0,
  y: 0,
  w: null,
  h: null,
  elementName: "Price",
  body: "Wrong colour",
  severity: "P2",
  status: "open",
  source: "human",
  roundCreated: 1,
  platforms: [on("ios")],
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
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  version: 1,
  replyCount: 0,
  ...over,
});

describe("dashboard filters", () => {
  it("defaults to open issues and ignores bad values", () => {
    expect(parseDashboardFilters({})).toEqual(DEFAULT_FILTERS);
    const f = parseDashboardFilters({ status: "nonsense", severity: "P9", round: "-3", group: "x", hasJira: "maybe", platform: "web" });
    expect(f).toEqual(DEFAULT_FILTERS);
  });

  it("round-trips through the query string, leaving defaults out", () => {
    expect(filtersToSearch(DEFAULT_FILTERS)).toBe("");
    const f = parseDashboardFilters({
      status: "all",
      severity: "P1",
      category: "cart",
      round: "2",
      source: "claude",
      hasJira: "true",
      platform: "android",
      assignee: " Ben ",
      group: "new",
      q: " price ",
      type: "colour",
      feature: "gwp",
    });
    expect(f).toMatchObject({
      status: "all",
      severity: "P1",
      category: "cart",
      round: 2,
      source: "claude",
      hasJira: true,
      platform: "android",
      assignee: "Ben",
      group: "new",
      q: "price",
      type: "colour",
      feature: "gwp",
    });
    expect(parseDashboardFilters(Object.fromEntries(new URLSearchParams(filtersToSearch(f))))).toEqual(f);
  });

  it("builds tile links to a filtered list", () => {
    expect(dashboardHref("abc", { status: "open", group: "persisting" })).toBe("/p/abc/dashboard?group=persisting#issues");
    expect(dashboardHref("abc", { status: "resolved" })).toBe("/p/abc/dashboard?status=resolved#issues");
    expect(dashboardHref("abc")).toBe("/p/abc/dashboard#issues");
  });

  it("maps to the API filters", () => {
    expect(toApiQuery(DEFAULT_FILTERS)).toMatchObject({ status: ["open"] });
    expect(toApiQuery({ ...DEFAULT_FILTERS, status: "all", severity: "P3", hasJira: false })).toMatchObject({ status: "all", severity: ["P3"], hasJira: false });
    expect(toApiQuery({ ...DEFAULT_FILTERS, platform: "ios", assignee: "Ben" })).toMatchObject({ platform: "ios", assignee: "Ben" });
    expect(toApiQuery({ ...DEFAULT_FILTERS, type: "none" })).toMatchObject({ type: ["none"] });
    expect(parseDashboardFilters({ type: "colours" }).type).toBeNull();
    expect(toApiQuery({ ...DEFAULT_FILTERS, feature: "gwp" })).toMatchObject({ feature: ["gwp"] });
    expect(parseDashboardFilters({ feature: "GWP Bar!" }).feature).toBeNull();
  });

  it("applies the round groups and the search box", () => {
    const list = [
      issue({ number: 1, roundCreated: 1, platforms: [on("ios", { lastConfirmedRound: 2 })] }), // persisting in round 2
      issue({ number: 2, roundCreated: 1 }), // not re-checked
      issue({ number: 3, roundCreated: 2, elementName: "Banner" }), // new
      issue({ number: 4, roundCreated: 2, status: "suggested" }), // suggested is never "new"
    ];
    const ctx = () => ({ screenName: "CART", stateLabel: null });
    const numbers = (f: Partial<typeof DEFAULT_FILTERS>) => applyDashboardFilters(list, { ...DEFAULT_FILTERS, ...f }, 2, ["ios", "android"], ctx).map((i) => i.number);
    expect(numbers({ group: "persisting" })).toEqual([1]);
    expect(numbers({ group: "not_rechecked" })).toEqual([2]);
    expect(numbers({ group: "new" })).toEqual([3]);
    expect(numbers({ q: "banner" })).toEqual([3]);
    expect(numbers({ q: "#2" })).toEqual([2]);
    expect(numbers({ q: "cart" })).toEqual([1, 2, 3, 4]);
    expect(numbers({ q: "nothing" })).toEqual([]);
  });

  it("applies round groups per platform: any platform, or the filter's one", () => {
    const list = [
      // Still there on iOS, not re-checked on Android.
      issue({ number: 1, roundCreated: 1, platforms: [on("ios", { lastConfirmedRound: 2 }), on("android")] }),
      // Resolved on iOS, open on Android and not re-checked there.
      issue({ number: 2, roundCreated: 1, platforms: [on("ios", { status: "resolved" }), on("android")] }),
    ];
    const ctx = () => undefined;
    const numbers = (f: Partial<typeof DEFAULT_FILTERS>) => applyDashboardFilters(list, { ...DEFAULT_FILTERS, ...f }, 2, ["ios", "android"], ctx).map((i) => i.number);
    expect(numbers({ group: "persisting" })).toEqual([1]);
    expect(numbers({ group: "not_rechecked" })).toEqual([1, 2]);
    expect(numbers({ group: "not_rechecked", platform: "ios" })).toEqual([]);
    expect(numbers({ group: "persisting", platform: "android" })).toEqual([]);
  });

  it("triage 'auto' asks the API for unconfirmed auto data and keeps only those (B17)", () => {
    const f = parseDashboardFilters({ triage: "auto", status: "all" });
    expect(f.triage).toBe("auto");
    expect(toApiQuery(f).autoData).toBe(true);
    expect(filtersToSearch(f)).toBe("?status=all&triage=auto");
    const list = [issue({ number: 1, autoData: { expected: true } }), issue({ number: 2, autoData: null }), issue({ number: 3, autoData: { feature: true } })];
    expect(applyDashboardFilters(list, f, 1, ["ios"], () => undefined).map((i) => i.number)).toEqual([1, 3]);
  });
});
