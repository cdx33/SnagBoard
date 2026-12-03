import { describe, expect, it } from "vitest";
import { computeMap, computeStats, type StatsInput, type StatsIssue } from "@/server/stats";

/** Round 2 of a 4-screen project; every SPEC §5 counter is exercised at least once. */

const issue = (n: number, screenId: string, over: Partial<StatsIssue>): StatsIssue => ({
  id: `i${n}`,
  number: n,
  screenId,
  status: "open",
  severity: "P2",
  roundCreated: 1,
  lastConfirmedRound: null,
  elementName: `Element ${n}`,
  body: `Body ${n}`,
  ...over,
});

const input: StatsInput = {
  round: 2,
  categories: [
    { id: "c1", key: "onboarding", name: "Onboarding" },
    { id: "c2", key: "cart", name: "Cart" },
    { id: "c3", key: "empty", name: "Empty" },
  ],
  screens: [
    { id: "s1", key: "101-1", displayName: "SPLASH", stateLabel: null, categoryId: "c1", reviewed: true },
    { id: "s2", key: "101-2", displayName: "WELCOME", stateLabel: null, categoryId: "c1", reviewed: true },
    { id: "s3", key: "101-3", displayName: "CART", stateLabel: "Full", categoryId: "c2", reviewed: false },
    { id: "s4", key: "101-4", displayName: "CHECKOUT", stateLabel: null, categoryId: "c2", reviewed: false },
  ],
  issues: [
    issue(1, "s1", { severity: "P1", lastConfirmedRound: 2 }), // persisting
    issue(2, "s1", {}), // not re-checked (never)
    issue(3, "s2", { lastConfirmedRound: 1 }), // not re-checked (confirmed in an earlier round only)
    issue(4, "s2", { severity: "P3", roundCreated: 2 }), // new this round
    issue(5, "s1", { status: "resolved" }), // fixed during this round's re-check
    issue(6, "s2", { status: "resolved", roundCreated: 2 }), // new and already resolved
    issue(7, "s3", { status: "resolved" }), // resolved in round 1
    issue(8, "s4", { status: "wont_fix" }),
    issue(9, "s3", { status: "suggested", roundCreated: 2, severity: "P1" }), // never counted, except Suggested
    issue(10, "s3", { severity: "P1", roundCreated: 2 }), // new
    issue(11, "s3", { severity: "P1", lastConfirmedRound: 2 }), // persisting
    issue(12, "s3", { severity: "P3", roundCreated: 2 }), // new
  ],
  resolvedThisRoundIds: ["i5", "i6", "gone"],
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
    expect(stats.screens).toEqual({ total: 4, reviewed: 2 });
  });

  it("splits open issues by severity", () => {
    expect(stats.bySeverity).toEqual({ P1: 3, P2: 2, P3: 2 });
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
    expect(stats.recheck).toEqual({
      round: 2,
      total: 5, // open from round 1: 1, 2, 3, 11 + fixed this round: 5
      done: 3, // still there: 1, 11 + fixed: 5
      pending: [
        { key: "101-1", count: 1 },
        { key: "101-2", count: 1 },
      ],
    });
  });

  it("has nothing to re-check in round 1", () => {
    const first = computeStats({ ...input, round: 1, resolvedThisRoundIds: [] });
    expect(first.recheck).toMatchObject({ total: 0, done: 0, pending: [] });
    expect(first.counts.persisting).toBe(0);
    expect(first.counts.notRechecked).toBe(0);
  });
});

describe("computeMap (SPEC §7)", () => {
  const withThumb = input.screens.map((s) => ({ ...s, thumbUrl: `https://x/${s.key}.webp`, thumbW: 240, thumbH: 480, hasBuildShot: s.id === "s1" }));
  const map = computeMap({ categories: input.categories, screens: withThumb, issues: input.issues });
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
    expect(row("101-1")).toMatchObject({ reviewed: true, shot: true, open: 2, sev: "P1", cat: "onboarding", thumb: "https://x/101-1.webp" });
    expect(row("101-4")).toMatchObject({ reviewed: false, shot: false, open: 0, sev: null, lines: [], more: 0 });
    expect(map.categories.map((c) => [c.key, c.screens, c.open])).toEqual([
      ["onboarding", 2, 4],
      ["cart", 2, 3],
    ]);
  });
});
