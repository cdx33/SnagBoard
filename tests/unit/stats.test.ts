import { describe, expect, it } from "vitest";
import type { IssueStatus } from "@shared/constants";
import { computeMap, computeStats, type StatsInput, type StatsIssue, type StatsIssuePlatform } from "@/server/stats";

/** Round 2 of a 4-screen project; every SPEC §5 counter is exercised at least once. */

type Over = Partial<Omit<StatsIssue, "platforms">> & { lastConfirmedRound?: number | null; android?: { status: IssueStatus; lastConfirmedRound?: number | null } };

/** An issue on iOS (status / lastConfirmedRound apply there), optionally also on Android. */
const issue = (n: number, screenId: string, over: Over): StatsIssue => {
  const { lastConfirmedRound = null, android, ...rest } = over;
  const status = rest.status ?? "open";
  const platforms: StatsIssuePlatform[] = [{ platform: "ios", status, lastConfirmedRound }];
  if (android) platforms.push({ platform: "android", status: android.status, lastConfirmedRound: android.lastConfirmedRound ?? null });
  return {
    id: `i${n}`,
    number: n,
    screenId,
    status: platforms.some((x) => x.status === "open") && status !== "suggested" ? "open" : status,
    severity: "P2",
    roundCreated: 1,
    elementName: `Element ${n}`,
    body: `Body ${n}`,
    ...rest,
    platforms,
  };
};

const R = (ios: boolean, android = false) => ({ ios, android });

const input: StatsInput = {
  round: 2,
  platforms: ["ios"],
  categories: [
    { id: "c1", key: "onboarding", name: "Onboarding" },
    { id: "c2", key: "cart", name: "Cart" },
    { id: "c3", key: "empty", name: "Empty" },
  ],
  screens: [
    { id: "s1", key: "101-1", displayName: "SPLASH", stateLabel: null, categoryId: "c1", reviewed: R(true) },
    { id: "s2", key: "101-2", displayName: "WELCOME", stateLabel: null, categoryId: "c1", reviewed: R(true) },
    { id: "s3", key: "101-3", displayName: "CART", stateLabel: "Full", categoryId: "c2", reviewed: R(false) },
    { id: "s4", key: "101-4", displayName: "CHECKOUT", stateLabel: null, categoryId: "c2", reviewed: R(false) },
  ],
  issues: [
    issue(1, "s1", { severity: "P1", lastConfirmedRound: 2, type: "colour" }), // persisting
    issue(2, "s1", {}), // not re-checked (never)
    issue(3, "s2", { lastConfirmedRound: 1 }), // not re-checked (confirmed in an earlier round only)
    issue(4, "s2", { severity: "P3", roundCreated: 2 }), // new this round
    issue(5, "s1", { status: "resolved", type: "colour" }), // fixed during this round's re-check (not counted by type)
    issue(6, "s2", { status: "resolved", roundCreated: 2 }), // new and already resolved
    issue(7, "s3", { status: "resolved" }), // resolved in round 1
    issue(8, "s4", { status: "wont_fix" }),
    issue(9, "s3", { status: "suggested", roundCreated: 2, severity: "P1" }), // never counted, except Suggested
    issue(10, "s3", { severity: "P1", roundCreated: 2 }), // new
    issue(11, "s3", { severity: "P1", lastConfirmedRound: 2 }), // persisting
    issue(12, "s3", { severity: "P3", roundCreated: 2, type: "spacing" }), // new
  ],
  resolvedThisRound: ["i5:ios", "i6:ios", "gone:ios"],
};

describe("computeStats (SPEC §5)", () => {
  const stats = computeStats(input);

  it("counts every tile", () => {
    expect(stats.counts).toEqual({
      open: 7, // 1,2,3,4,10,11,12
      persisting: 2, // 1, 11
      notRechecked: 2, // 2, 3
      newThisRound: 4, // 4, 6, 10, 12 — the suggestion (9) is not new
      resolved: 3, // 5, 6, 7
      resolvedThisRound: 2, // 5, 6 — "gone" is not a live issue
      wontFix: 1,
      suggested: 1,
    });
    // Open = persisting + not re-checked + open issues created this round.
    expect(stats.counts.open).toBe(stats.counts.persisting + stats.counts.notRechecked + 3);
  });

  it("reports first-pass progress", () => {
    expect(stats.screens).toEqual({ total: 4, reviewed: { ios: 2 }, complete: 2 });
  });

  it("splits open issues by severity", () => {
    expect(stats.bySeverity).toEqual({ P1: 3, P2: 2, P3: 2 });
  });

  it("splits open issues by type, untyped as none (SPEC §8)", () => {
    expect(stats.byType).toEqual({ colour: 1, font: 0, spacing: 1, missing: 0, copy: 0, layout: 0, behaviour: 0, none: 5 });
  });

  it("builds the category table without suggestions or empty categories", () => {
    expect(stats.byCategory).toEqual([
      { key: "onboarding", name: "Onboarding", open: 4, resolved: 2, total: 6 },
      { key: "cart", name: "Cart", open: 3, resolved: 1, total: 5 },
    ]);
  });

  it("lists the screens with most open issues, ties in project order", () => {
    expect(stats.topScreens.map((s) => [s.key, s.open])).toEqual([
      ["101-3", 3],
      ["101-1", 2],
      ["101-2", 2],
    ]);
  });

  it("tracks the re-check: earlier-round issues still open or fixed this round", () => {
    expect(stats.recheck.ios).toEqual({
      round: 2,
      platform: "ios",
      total: 5, // open from round 1: 1, 2, 3, 11 + fixed this round: 5
      done: 3, // still there: 1, 11 + fixed: 5
      pending: [
        { key: "101-1", count: 1 },
        { key: "101-2", count: 1 },
      ],
    });
  });

  it("has nothing to re-check in round 1", () => {
    const first = computeStats({ ...input, round: 1, resolvedThisRound: [] });
    expect(first.recheck.ios).toMatchObject({ total: 0, done: 0, pending: [] });
    expect(first.counts.persisting).toBe(0);
    expect(first.counts.notRechecked).toBe(0);
  });
});

describe("computeMap (SPEC §7)", () => {
  const withThumb = input.screens.map((s) => ({ ...s, thumbUrl: `https://x/${s.key}.webp`, thumbW: 240, thumbH: 480, shots: R(s.id === "s1") }));
  const map = computeMap({ categories: input.categories, screens: withThumb, issues: input.issues, platform: "ios" });
  const row = (key: string) => map.screens.find((s) => s.key === key)!;

  it("shows up to 3 open issue lines, worst first, and how many more", () => {
    const cart = row("101-3");
    expect(cart.open).toBe(3);
    expect(cart.sev).toBe("P1");
    expect(cart.lines.map((l) => l.n)).toEqual([10, 11, 12]);
    expect(cart.more).toBe(0);
    const many = computeMap({
      categories: input.categories,
      screens: withThumb,
      platform: "ios",
      issues: [1, 2, 3, 4, 5].map((n) => issue(n, "s1", { severity: n === 5 ? "P1" : "P3" })),
    });
    expect(many.screens[0]!.lines.map((l) => l.n)).toEqual([5, 1, 2]);
    expect(many.screens[0]!.more).toBe(2);
  });

  it("counts suggestions separately and keeps them out of open and search terms", () => {
    const cart = row("101-3");
    expect(cart.suggested).toBe(1);
    expect(cart.els).not.toContain("Element 9");
    expect(cart.els).toContain("Element 7");
  });

  it("carries flags and drops empty categories", () => {
    expect(row("101-1")).toMatchObject({ reviewed: R(true), shot: R(true), open: 2, sev: "P1", cat: "onboarding", thumb: "https://x/101-1.webp" });
    expect(row("101-4")).toMatchObject({ reviewed: R(false), shot: R(false), open: 0, sev: null, lines: [], more: 0 });
    expect(map.categories.map((c) => [c.key, c.screens, c.open])).toEqual([
      ["onboarding", 2, 4],
      ["cart", 2, 3],
    ]);
  });
});

describe("two platforms (SPEC §5)", () => {
  const two: StatsInput = {
    round: 2,
    platforms: ["ios", "android"],
    categories: [{ id: "c1", key: "onboarding", name: "Onboarding" }],
    screens: [
      { id: "s1", key: "101-1", displayName: "SPLASH", stateLabel: null, categoryId: "c1", reviewed: R(true, true) },
      { id: "s2", key: "101-2", displayName: "WELCOME", stateLabel: null, categoryId: "c1", reviewed: R(true, false) },
    ],
    issues: [
      issue(1, "s1", { android: { status: "resolved" } }), // open on iOS, fixed on Android this round
      issue(2, "s1", { status: "resolved", android: { status: "open", lastConfirmedRound: 2 } }), // persisting on Android only
      issue(3, "s2", { roundCreated: 2 }), // iOS only, new
      issue(4, "s2", { status: "wont_fix", android: { status: "wont_fix" } }),
    ],
    resolvedThisRound: ["i1:android"],
  };
  const stats = computeStats(two);

  it("counts an issue once project-wide if it matches on any platform", () => {
    expect(stats.counts).toMatchObject({ open: 3, persisting: 1, notRechecked: 1, newThisRound: 1, resolved: 2, resolvedThisRound: 1, wontFix: 1 });
  });

  it("splits every number per platform", () => {
    expect(stats.byPlatform.ios).toMatchObject({ open: 2, persisting: 0, notRechecked: 1, resolved: 1, resolvedThisRound: 0 });
    expect(stats.byPlatform.android).toMatchObject({ open: 1, persisting: 1, notRechecked: 0, resolved: 1, resolvedThisRound: 1 });
  });

  it("tracks reviewed and the re-check per platform", () => {
    expect(stats.screens).toEqual({ total: 2, reviewed: { ios: 2, android: 1 }, complete: 1 });
    expect(stats.recheck.ios).toMatchObject({ platform: "ios", total: 1, done: 0, pending: [{ key: "101-1", count: 1 }] });
    expect(stats.recheck.android).toMatchObject({ platform: "android", total: 2, done: 2, pending: [] });
  });

  it("covers only the filter's platform when one is picked", () => {
    const android = computeStats({ ...two, platforms: ["android"] });
    expect(android.counts.open).toBe(1);
    expect(android.screens.complete).toBe(1);
    expect(android.byPlatform.ios).toBeUndefined();
  });

  it("maps open counts for the shown platform", () => {
    const screens = two.screens.map((s) => ({ ...s, thumbUrl: "", thumbW: 1, thumbH: 1, shots: R(true, s.id === "s1") }));
    const ios = computeMap({ categories: two.categories, screens, issues: two.issues, platform: "ios" });
    const android = computeMap({ categories: two.categories, screens, issues: two.issues, platform: "android" });
    expect(ios.screens.map((s) => s.open)).toEqual([1, 1]);
    expect(android.screens.map((s) => s.open)).toEqual([1, 0]);
    expect(android.screens[1]).toMatchObject({ reviewed: R(true, false), shot: R(true, false) });
  });
});
