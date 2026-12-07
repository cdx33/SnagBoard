import { describe, expect, it } from "vitest";
import { ISSUE_STATUSES, type IssueStatus } from "@shared/constants";
import type { Annotations } from "@shared/package-schema";
import { clientToNormalized, normalizedToClient } from "@/lib/step/coords";
import {
  belongsTo,
  boxFromPoints,
  elementSuggestions,
  filterSuggestions,
  markerTone,
  matchesFilter,
  moveGeometry,
  passedThreshold,
  resizeBox,
} from "./rules";
import { newEntry, setPlatformStatus, type IssuePlatformDto } from "./platforms";
import { createIssueBodySchema, listIssuesQuerySchema, patchIssueBodySchema, searchParamsObject } from "./schemas";

describe("status transitions (SPEC §5)", () => {
  const allowed: [IssueStatus, IssueStatus][] = [
    ["suggested", "open"],
    ["open", "resolved"],
    ["open", "wont_fix"],
    ["resolved", "open"],
    ["wont_fix", "open"],
  ];
  it("allows exactly the listed transitions", () => {
    for (const from of ISSUE_STATUSES) {
      for (const to of ISSUE_STATUSES) {
        const ok = allowed.some(([a, b]) => a === from && b === to);
        const r = setPlatformStatus({ ios: newEntry(from) }, "ios", to, "Ann", "2026-12-04T10:00:00.000Z");
        expect(r.ok && r.changed.length === 1, `${from}→${to}`).toBe(ok);
      }
    }
  });
  it("sets resolved fields only for → resolved", () => {
    const resolve = setPlatformStatus({ ios: newEntry("open") }, "ios", "resolved", "Ann", "2026-12-04T10:00:00.000Z");
    expect(resolve.ok && resolve.state.ios).toMatchObject({ status: "resolved", resolvedBy: "Ann", resolvedAt: "2026-12-04T10:00:00.000Z" });
    const reopen = setPlatformStatus({ ios: { ...newEntry("resolved"), resolvedBy: "Ann" } }, "ios", "open", "Bob", "x");
    expect(reopen.ok && reopen.state.ios).toMatchObject({ status: "open", resolvedBy: null, resolvedAt: null });
  });
  it("colours by severity while open, else by status", () => {
    expect(markerTone({ status: "open", severity: "P1" })).toBe("P1");
    expect(markerTone({ status: "resolved", severity: "P1" })).toBe("resolved");
    expect(markerTone({ status: "suggested", severity: "P3" })).toBe("suggested");
  });
});

describe("filters", () => {
  const issue = (status: IssueStatus, authorName = "Ann", assignee: string | null = null) => ({ status, authorName, assignee });
  it("open includes suggested, hides resolved", () => {
    expect(matchesFilter(issue("open"), "open", null)).toBe(true);
    expect(matchesFilter(issue("suggested"), "open", null)).toBe(true);
    expect(matchesFilter(issue("resolved"), "open", null)).toBe(false);
    expect(matchesFilter(issue("wont_fix"), "all", null)).toBe(true);
  });
  it("mine matches the author name, case-insensitively", () => {
    expect(matchesFilter(issue("resolved", "Ann"), "mine", "ann")).toBe(true);
    expect(matchesFilter(issue("open", "Bob"), "mine", "Ann")).toBe(false);
    expect(matchesFilter(issue("open", "Bob"), "mine", null)).toBe(false);
  });
  it("mine = assigned to me, or created by me when nobody is assigned", () => {
    expect(matchesFilter(issue("open", "Bob", "Ann"), "mine", "ann")).toBe(true);
    expect(matchesFilter(issue("open", "Ann", "Bob"), "mine", "Ann")).toBe(false);
  });
  it("build issues belong only to their own shot, on platforms they are on", () => {
    const on = (platform: IssuePlatformDto["platform"]): IssuePlatformDto => ({ platform, ...newEntry("open"), place: null });
    const build = { target: "build" as const, buildShotId: "s1", buildPlatform: "ios" as const, platforms: [on("ios")], x: 0.1, y: 0.1, w: null, h: null };
    expect(belongsTo(build, "build", "ios", "s1", "s1")).toBe(true);
    expect(belongsTo({ ...build, buildShotId: "s0" }, "build", "ios", "s1", "s1")).toBe(false);
    expect(belongsTo(build, "build", "android", "a1", "a1")).toBe(false);
    // On both platforms: the other platform's current shot, unless it was dragged onto another one.
    const both = { ...build, platforms: [on("ios"), on("android")] };
    expect(belongsTo(both, "build", "android", "a1", "a1")).toBe(true);
    expect(belongsTo(both, "build", "android", "a0", "a1")).toBe(false);
    const design = { ...build, target: "design" as const, buildShotId: null, buildPlatform: null };
    expect(belongsTo(design, "design", "ios", "s1", "s1")).toBe(true);
    expect(belongsTo(design, "build", "ios", "s1", "s1")).toBe(false);
  });
});

describe("geometry", () => {
  it("round-trips client ↔ normalised at any zoom and scroll", () => {
    for (const rect of [
      { left: 32, top: 100, width: 430, height: 932 },
      { left: -250.5, top: -1800, width: 860, height: 1864 },
      { left: 10, top: 10, width: 215, height: 466 },
    ]) {
      for (const n of [
        { x: 0, y: 0 },
        { x: 0.3721, y: 0.9 },
        { x: 1, y: 1 },
      ]) {
        const back = clientToNormalized(normalizedToClient(n, rect), rect);
        expect(back.x).toBeCloseTo(n.x, 10);
        expect(back.y).toBeCloseTo(n.y, 10);
      }
    }
  });
  it("uses the 8 px / 4 px thresholds strictly", () => {
    expect(passedThreshold(8, 0, 8)).toBe(false);
    expect(passedThreshold(6, 6, 8)).toBe(true);
    expect(passedThreshold(3, 2, 4)).toBe(false);
  });
  it("builds boxes from any drag direction, clamped", () => {
    const b = boxFromPoints({ x: 0.6, y: 0.5 }, { x: 0.2, y: 1.3 });
    expect(b.x).toBeCloseTo(0.2);
    expect(b.y).toBeCloseTo(0.5);
    expect(b.w).toBeCloseTo(0.4);
    expect(b.h).toBeCloseTo(0.5);
  });
  it("keeps moved boxes inside the image", () => {
    expect(moveGeometry({ x: 0.8, y: 0.1, w: 0.3, h: 0.2 }, 0.5, -0.5)).toEqual({ x: 0.7, y: 0, w: 0.3, h: 0.2 });
    expect(moveGeometry({ x: 0.5, y: 0.5, w: null, h: null }, 0.7, 0.1)).toEqual({ x: 1, y: 0.6, w: null, h: null });
  });
  it("resizes from a corner without flipping", () => {
    const g = { x: 0.2, y: 0.2, w: 0.4, h: 0.4 };
    const min = { w: 0.02, h: 0.01 };
    const se = resizeBox(g, "se", { x: 0.9, y: 0.7 }, min);
    expect(se.x).toBeCloseTo(0.2);
    expect(se.w).toBeCloseTo(0.7);
    expect(se.h).toBeCloseTo(0.5);
    const nw = resizeBox(g, "nw", { x: 0.9, y: 0.9 }, min);
    expect(nw.x).toBeCloseTo(0.58);
    expect(nw.w).toBeCloseTo(0.02);
    expect(nw.y + (nw.h ?? 0)).toBeCloseTo(0.6);
  });
});

describe("element autocomplete", () => {
  const annotations = {
    screenKey: "101-1",
    frame: { width: 430, height: 932 },
    texts: [
      { name: "Card title", text: "Summer sale", box: { x: 0, y: 0, w: 400, h: 200 } },
      { name: "Price", text: "£20", box: { x: 10, y: 10, w: 50, h: 20 } },
      { name: "Footer", text: "© 2026", box: { x: 0, y: 900, w: 430, h: 32 } },
    ],
    layers: [
      { nodeId: "1", name: "Hero image", box: { x: 0, y: 0, w: 430, h: 300 } },
      { nodeId: "2", name: "price", box: { x: 0, y: 0, w: 1, h: 1 } },
    ],
  } as unknown as Annotations;

  it("puts text layers under the point first, smallest first, then all names once", () => {
    const list = elementSuggestions(annotations, { x: 20, y: 15 });
    expect(list.map((s) => s.label)).toEqual(["Price", "Card title", "Footer", "Hero image"]);
    expect(list[0]).toMatchObject({ near: true, hint: "£20", element: { kind: "text", index: 1 } });
    expect(list.find((s) => s.label === "Hero image")?.element).toMatchObject({ kind: "layer", index: 0 });
  });
  it("filters by what was typed", () => {
    const list = elementSuggestions(annotations, null);
    expect(filterSuggestions(list, "foo").map((s) => s.label)).toEqual(["Footer"]);
    expect(filterSuggestions(list, "sale").map((s) => s.label)).toEqual(["Card title"]);
    expect(filterSuggestions(list, "Price")).toEqual([]);
  });
});

describe("issue request schemas", () => {
  const base = { screenKey: "101-1", target: "design", shape: "pin", x: 0.5, y: 0.5, elementName: "Price", body: "Wrong colour" };
  it("defaults severity to P2 and trims text", () => {
    const r = createIssueBodySchema.parse({ ...base, elementName: "  Price ", body: " Line 1\nLine 2 " });
    expect(r).toMatchObject({ severity: "P2", elementName: "Price", body: "Line 1\nLine 2" });
  });
  it("checks geometry and target", () => {
    expect(createIssueBodySchema.safeParse({ ...base, w: 0.1, h: 0.1 }).success).toBe(false);
    expect(createIssueBodySchema.safeParse({ ...base, shape: "box", w: 0.6, h: 0.1 }).success).toBe(false);
    expect(createIssueBodySchema.safeParse({ ...base, shape: "box", w: 0.5, h: 0.1 }).success).toBe(true);
    expect(createIssueBodySchema.safeParse({ ...base, target: "build" }).success).toBe(false);
    expect(createIssueBodySchema.safeParse({ ...base, elementName: "P" }).success).toBe(false);
  });
  it("needs a version and a change to patch", () => {
    expect(patchIssueBodySchema.safeParse({ version: 1 }).success).toBe(false);
    expect(patchIssueBodySchema.safeParse({ status: "resolved" }).success).toBe(false);
    expect(patchIssueBodySchema.safeParse({ version: 3, status: "resolved" }).success).toBe(true);
    expect(patchIssueBodySchema.safeParse({ version: 3, jiraKey: "X-1" }).success).toBe(false);
  });
  it("takes an optional type and expected specs", () => {
    const expectedSpecs = { kind: "layer", nodeId: "1:2", name: "Hero image", box: { x: 0, y: 0, w: 430, h: 300 } };
    expect(createIssueBodySchema.parse({ ...base, type: "colour", expectedSpecs })).toMatchObject({ type: "colour", expectedSpecs });
    expect(createIssueBodySchema.safeParse({ ...base, type: "color" }).success).toBe(false);
    expect(createIssueBodySchema.safeParse({ ...base, expectedSpecs: { kind: "text", nodeId: "1", name: "x", box: expectedSpecs.box } }).success).toBe(false);
    expect(patchIssueBodySchema.safeParse({ version: 2, type: null }).success).toBe(true);
    expect(patchIssueBodySchema.safeParse({ version: 2, type: "font" }).success).toBe(true);
    expect(patchIssueBodySchema.safeParse({ type: "font" }).success).toBe(false);
    expect(listIssuesQuerySchema.parse({ type: "colour,none" })).toEqual({ type: ["colour", "none"] });
    expect(listIssuesQuerySchema.safeParse({ type: "red" }).success).toBe(false);
  });
  it("parses list filters", () => {
    const q = listIssuesQuerySchema.parse(searchParamsObject(new URLSearchParams("status=open,resolved&severity=P1&round=2&hasJira=0&screen=101-1&category=")));
    expect(q).toEqual({ status: ["open", "resolved"], severity: ["P1"], round: 2, hasJira: false, screen: "101-1" });
    expect(listIssuesQuerySchema.safeParse({ status: "closed" }).success).toBe(false);
  });
});
