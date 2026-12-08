import { describe, expect, it } from "vitest";
import { duplicateProblem, groupDuplicates } from "@/lib/issues/duplicates";
import { computeMap, computeStats, type StatsInput, type StatsIssue } from "@/server/stats";

/** Duplicates (SPEC §5): kept with their own statuses, left out of every number; lists nest them under the original. */

const issue = (n: number, over: Partial<StatsIssue> = {}): StatsIssue => ({
  id: `i${n}`,
  number: n,
  screenId: "s1",
  status: "open",
  platforms: [{ platform: "ios", status: "open", lastConfirmedRound: null }],
  severity: "P2",
  roundCreated: 2,
  elementName: `Element ${n}`,
  body: `Body ${n}`,
  ...over,
});

const input = (issues: StatsIssue[]): StatsInput => ({
  round: 2,
  platforms: ["ios"],
  categories: [{ id: "c1", key: "cart", name: "Cart" }],
  screens: [{ id: "s1", key: "101-1", displayName: "CART", stateLabel: null, categoryId: "c1", reviewed: { ios: true, android: false } }],
  issues,
  resolvedThisRound: [],
});

describe("duplicates in the numbers", () => {
  const original = issue(1, { severity: "P1", assignee: "Anna", featureId: "f1", type: "colour" });
  const dup = issue(2, { severity: "P1", duplicateOf: 1, assignee: "Anna", featureId: "f1", type: "colour" });
  const dupResolved = issue(3, { duplicateOf: 1, status: "resolved", platforms: [{ platform: "ios", status: "resolved", lastConfirmedRound: null }] });
  const withDup = computeStats(input([original, dup, dupResolved]));
  const without = computeStats(input([original]));

  it("are left out of every count, but counted as duplicates", () => {
    expect(withDup.counts).toEqual(without.counts);
    expect(withDup.bySeverity).toEqual(without.bySeverity);
    expect(withDup.byType).toEqual(without.byType);
    expect(withDup.byCategory).toEqual(without.byCategory);
    expect(withDup.byAssignee).toEqual(without.byAssignee);
    expect(withDup.byFeature).toEqual(without.byFeature);
    expect(withDup.topScreens).toEqual(without.topScreens);
    expect(withDup.openByPlatformSeverity).toEqual(without.openByPlatformSeverity);
    expect(withDup.duplicates).toBe(2);
    expect(without.duplicates).toBe(0);
  });

  it("are left out of the re-check", () => {
    const old = (n: number, over: Partial<StatsIssue> = {}) => issue(n, { roundCreated: 1, ...over });
    const s = computeStats(input([old(1), old(2, { duplicateOf: 1 })]));
    expect(s.recheck.ios).toMatchObject({ total: 1, pending: [{ key: "101-1", count: 1 }] });
  });

  it("are left out of the map's counts and lines", () => {
    const map = computeMap({
      categories: input([]).categories,
      screens: input([]).screens.map((s) => ({ ...s, thumbUrl: "t", thumbW: 1, thumbH: 1, shots: { ios: false, android: false } })),
      issues: [original, dup],
      platform: "ios",
    });
    expect(map.screens[0]).toMatchObject({ open: 1 });
    expect(map.screens[0]!.lines.map((l) => l.n)).toEqual([1]);
    expect(map.categories[0]!.open).toBe(1);
  });
});

describe("duplicate rules", () => {
  const subject = { number: 5, status: "open" as const, hasDuplicates: false };
  const target = (over = {}) => ({ number: 1, status: "open" as const, duplicateOf: null, deleted: false, ...over });

  it("allows a plain original and refuses the rest with a reason", () => {
    expect(duplicateProblem(subject, 1, target())).toBeNull();
    expect(duplicateProblem(subject, 5, target({ number: 5 }))).toMatch(/itself/);
    expect(duplicateProblem(subject, 9, null)).toMatch(/doesn't exist/);
    expect(duplicateProblem(subject, 1, target({ deleted: true }))).toMatch(/deleted/);
    expect(duplicateProblem(subject, 1, target({ status: "suggested" }))).toMatch(/suggested/);
    expect(duplicateProblem(subject, 1, target({ duplicateOf: 3 }))).toMatch(/use #3/);
    expect(duplicateProblem({ ...subject, hasDuplicates: true }, 1, target())).toMatch(/duplicates of its own/);
    expect(duplicateProblem({ ...subject, status: "suggested" }, 1, target())).toMatch(/still suggested/);
  });
});

describe("groupDuplicates (lists)", () => {
  it("nests duplicates under their original when it is in the list, keeps order", () => {
    const list = [
      { number: 4, duplicateOf: 1 },
      { number: 1, duplicateOf: null },
      { number: 3, duplicateOf: 1 },
      { number: 7, duplicateOf: 9 }, // original filtered out → normal row
      { number: 2, duplicateOf: null },
    ];
    expect(groupDuplicates(list).map((g) => [g.issue.number, g.duplicates.map((d) => d.number)])).toEqual([
      [1, [3, 4]],
      [7, []],
      [2, []],
    ]);
  });
});
