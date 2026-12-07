import { describe, expect, it } from "vitest";
import { guessColumns, parseCsv, planMerge, rowsToEntries, splitList, type ExistingFeature } from "./catalogue-import";

describe("parseCsv", () => {
  it("handles a BOM, quotes, escaped quotes, line breaks in quotes and CRLF", () => {
    const csv = '﻿Name,Match keywords,Notes\r\nGWP,"gwp;free gift","Say ""hi""\nsecond line"\r\nRecharge,recharge,\r\n';
    expect(parseCsv(csv)).toEqual([
      ["Name", "Match keywords", "Notes"],
      ["GWP", "gwp;free gift", 'Say "hi"\nsecond line'],
      ["Recharge", "recharge", ""],
    ]);
  });
  it("detects a semicolon delimiter and skips blank lines", () => {
    expect(parseCsv("Name;Kind\n\nGWP;feature\n")).toEqual([
      ["Name", "Kind"],
      ["GWP", "feature"],
    ]);
  });
});

describe("guessColumns", () => {
  it("maps headers by name and alias, ignoring case and spacing", () => {
    expect(guessColumns(["Feature Name", "TYPE", "Provider", "Figma names", "States", "Comments", "Enabled", "Other"])).toEqual({
      name: 0,
      kind: 1,
      vendor: 2,
      matchRules: 3,
      statesToCheck: 4,
      notes: 5,
      active: 6,
    });
  });
});

describe("rowsToEntries", () => {
  const mapping = { name: 0, kind: 1, matchRules: 2, statesToCheck: 3, active: 4 };
  it("splits lists on ; and line breaks, parses kinds and active, skips bad rows", () => {
    const { entries, skipped } = rowsToEntries(
      [
        ["Recharge", "Integrations", "recharge; subscription\nsubs", "One-time;Subscribe;one-time", "yes"],
        ["", "feature", "x", "", ""],
        ["X", "", "", "", ""],
        ["Thing", "widget", "", "", ""],
        [null, null, null, null, null],
        [42, "", "", "", "no"],
      ],
      mapping,
    );
    expect(entries).toEqual([
      { row: 2, name: "Recharge", kind: "integration", vendor: null, matchRules: ["recharge", "subscription", "subs"], statesToCheck: ["One-time", "Subscribe"], notes: null, active: true },
      { row: 7, name: "42", kind: null, vendor: null, matchRules: [], statesToCheck: [], notes: null, active: false },
    ]);
    expect(skipped.map((s) => [s.row, s.reason])).toEqual([
      [3, "No name"],
      [4, "Name is too short"],
      [5, 'Unknown kind "widget" (use feature, module, flow or integration)'],
    ]);
  });
  it("splitList de-duplicates case-insensitively", () => {
    expect(splitList("A; a;B\r\n;b")).toEqual(["A", "B"]);
  });
});

describe("planMerge (merge by name, never deletes)", () => {
  const existing: ExistingFeature[] = [
    { id: "1", key: "gwp", name: "GWP", kind: "feature", vendor: null, matchRules: ["gwp"], statesToCheck: ["Reached"], notes: "old", active: true, version: 3 },
    { id: "2", key: "recharge", name: "Recharge", kind: "integration", vendor: "Recharge", matchRules: ["recharge"], statesToCheck: [], notes: null, active: true, version: 1 },
    { id: "3", key: "blogs", name: "Blogs", kind: "feature", vendor: null, matchRules: ["blog"], statesToCheck: [], notes: null, active: true, version: 1 },
  ];
  const row = (over: Partial<Parameters<typeof planMerge>[1][number]>) => ({
    row: 2,
    name: "X",
    kind: null,
    vendor: null,
    matchRules: [],
    statesToCheck: [],
    notes: null,
    active: null,
    ...over,
  });

  it("creates new names, updates existing ones case-insensitively, counts unchanged", () => {
    const plan = planMerge(existing, [
      row({ name: "gwp", matchRules: ["free gift", "GWP"], statesToCheck: ["Redeemed"], notes: "" }),
      row({ name: "Recharge", matchRules: ["recharge"] }),
      row({ name: "Loyalty Lion", kind: "integration", vendor: "LoyaltyLion" }),
    ]);
    expect(plan.create).toEqual([
      { key: "loyalty-lion", name: "Loyalty Lion", kind: "integration", vendor: "LoyaltyLion", matchRules: ["Loyalty Lion"], statesToCheck: [], notes: null, active: true },
    ]);
    expect(plan.update).toEqual([
      { id: "1", name: "GWP", version: 3, changes: { matchRules: ["gwp", "free gift"], statesToCheck: ["Reached", "Redeemed"] } },
    ]);
    expect(plan.unchanged).toBe(1);
  });

  it("replaces text fields only with non-empty cells and never removes features", () => {
    const plan = planMerge(existing, [row({ name: "Recharge", kind: "flow", vendor: "", notes: "Check portal" })]);
    expect(plan.update[0]!.changes).toEqual({ kind: "flow", notes: "Check portal" });
    expect(plan.create).toEqual([]);
    // "Blogs" was not in the file: it is simply not mentioned (no delete, no deactivate).
    expect(JSON.stringify(plan)).not.toContain("blogs");
  });

  it("merges repeated names in the file and keeps new keys unique", () => {
    const plan = planMerge(existing, [
      row({ name: "New thing", matchRules: ["a"] }),
      row({ name: "new thing", matchRules: ["b"], statesToCheck: ["S"] }),
      row({ name: "GWP!", matchRules: [] }),
    ]);
    expect(plan.create.map((c) => [c.key, c.matchRules, c.statesToCheck])).toEqual([
      ["new-thing", ["a", "b"], ["S"]],
      ["gwp-2", ["GWP!"], []],
    ]);
  });

  it("an explicit Active = no deactivates (and only then)", () => {
    expect(planMerge(existing, [row({ name: "Blogs", active: false })]).update[0]!.changes).toEqual({ active: false });
    expect(planMerge(existing, [row({ name: "Blogs", active: null })]).update).toEqual([]);
  });
});
