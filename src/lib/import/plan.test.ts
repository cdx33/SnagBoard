import { describe, expect, it } from "vitest";
import type { Manifest } from "@shared/package-schema";
import { validManifest } from "../../../tests/unit/fixtures";
import { splitIntoBatches } from "./batches";
import { applyGlobalChoice, candidateScreens, defaultChoices, resolvePlan, type GlobalChoice, type PairChoice } from "./plan";
import { parseProjectFilePath, projectFilePath, refreshFilePath } from "./schemas";

/**
 * 3 categories, 6 screens: pair v1 (phone 101-3, full 101-4), duplicates d1 (101-5, 101-6) —
 * the same shape as `e2e/fixtures/sample.snagpkg.zip`.
 */
function sampleManifest(): Manifest {
  const base = validManifest();
  const template = base.screens[0]!;
  const screen = (key: string, order: number, categoryKey: string) => ({
    ...template,
    key,
    figmaNodeId: key.replace("-", ":"),
    displayName: `S ${key}`,
    categoryKey,
    order,
    image: { ...template.image, path: `screens/${key}.webp` },
    thumb: { ...template.thumb, path: `thumbs/${key}.webp` },
    annotationsPath: `annotations/${key}.json`,
  });
  return {
    ...base,
    categories: [
      { key: "c1", name: "onboarding", order: 1, source: "heading" },
      { key: "c2", name: "pdp", order: 2, source: "heading" },
      { key: "c3", name: "cart", order: 3, source: "heading" },
    ],
    screens: [
      screen("101-1", 1, "c1"),
      screen("101-2", 2, "c1"),
      screen("101-3", 3, "c2"),
      screen("101-4", 4, "c2"),
      screen("101-5", 5, "c3"),
      screen("101-6", 6, "c3"),
    ],
    variantGroups: [{ key: "v1", phoneKey: "101-3", fullKey: "101-4", similarity: 0.99, reason: "adjacent" }],
    duplicateGroups: [{ key: "d1", screenKeys: ["101-5", "101-6"], reason: "identical" }],
  };
}

const keys = (plan: ReturnType<typeof resolvePlan>) => plan.screens.map((s) => s.key);

describe("resolvePlan — pair choices", () => {
  const cases: Array<[PairChoice, string[], Record<string, [string | null, string | null]>]> = [
    ["full", ["101-1", "101-2", "101-4", "101-5"], { "101-4": [null, null] }],
    ["phone", ["101-1", "101-2", "101-3", "101-5"], { "101-3": [null, null] }],
    ["both", ["101-1", "101-2", "101-3", "101-4", "101-5"], { "101-3": ["v1", "phone"], "101-4": ["v1", "full"] }],
    ["separate", ["101-1", "101-2", "101-3", "101-4", "101-5"], { "101-3": [null, null], "101-4": [null, null] }],
  ];

  for (const global of ["full", "phone", "both"] as GlobalChoice[]) {
    for (const [pair, expected, variants] of cases) {
      it(`global ${global} → pair ${pair}`, () => {
        const m = sampleManifest();
        const preset = applyGlobalChoice(defaultChoices(m), global);
        expect(preset.pairs.v1).toBe(global);
        const plan = resolvePlan(m, { ...preset, pairs: { v1: pair } });
        expect(keys(plan)).toEqual(expected);
        for (const [key, [group, kind]] of Object.entries(variants)) {
          const s = plan.screens.find((x) => x.key === key)!;
          expect([s.variantGroupKey, s.variantKind]).toEqual([group, kind]);
        }
      });
    }
  }

  it("the global preset alone drives every pair", () => {
    const m = sampleManifest();
    expect(keys(resolvePlan(m, applyGlobalChoice(defaultChoices(m), "phone")))).toContain("101-3");
    expect(keys(resolvePlan(m, applyGlobalChoice(defaultChoices(m), "phone")))).not.toContain("101-4");
  });
});

describe("resolvePlan — duplicates", () => {
  it("keeps the first by default and all on request", () => {
    const m = sampleManifest();
    const choices = defaultChoices(m);
    expect(keys(resolvePlan(m, choices))).not.toContain("101-6");
    expect(keys(resolvePlan(m, { ...choices, duplicates: { d1: "keepAll" } }))).toEqual(
      expect.arrayContaining(["101-5", "101-6"]),
    );
  });

  it("keeps the first *remaining* screen when a pair choice dropped the first duplicate", () => {
    const m = sampleManifest();
    // 101-3 (phone) is also identical to 101-2.
    m.duplicateGroups = [{ key: "d1", screenKeys: ["101-3", "101-2"], reason: "identical" }];
    const full = resolvePlan(m, defaultChoices(m, "full")); // drops phone 101-3 → 101-2 survives
    expect(keys(full)).toEqual(["101-1", "101-2", "101-4", "101-5", "101-6"]);
    const phone = resolvePlan(m, defaultChoices(m, "phone")); // 101-2 comes first in project order
    expect(keys(phone)).toEqual(["101-1", "101-2", "101-5", "101-6"]);
  });
});

describe("resolvePlan — screens step", () => {
  it("drops excluded screens and empty categories, renumbers positions", () => {
    const m = sampleManifest();
    const plan = resolvePlan(m, { ...defaultChoices(m), excluded: ["101-1", "101-2"] });
    expect(plan.categories.map((c) => c.key)).toEqual(["c2", "c3"]);
    expect(plan.categories.map((c) => c.position)).toEqual([1, 2]);
    expect(plan.screens.map((s) => s.position)).toEqual([1, 2]);
  });

  it("follows the chosen category order and names, keeping original order inside", () => {
    const m = sampleManifest();
    const plan = resolvePlan(m, {
      ...defaultChoices(m, "both"),
      categoryOrder: ["c3", "c1", "c2"],
      categoryNames: { c1: "Start ", c2: "Product", c3: "Bag" },
    });
    expect(plan.categories).toEqual([
      { key: "c3", name: "Bag", position: 1 },
      { key: "c1", name: "Start", position: 2 },
      { key: "c2", name: "Product", position: 3 },
    ]);
    expect(keys(plan)).toEqual(["101-5", "101-1", "101-2", "101-3", "101-4"]);
    expect(plan.screens.map((s) => s.position)).toEqual([1, 2, 3, 4, 5]);
  });

  it("clears variant fields when one side of a Both pair is excluded", () => {
    const m = sampleManifest();
    const plan = resolvePlan(m, { ...defaultChoices(m, "both"), excluded: ["101-3"] });
    const full = plan.screens.find((s) => s.key === "101-4")!;
    expect([full.variantGroupKey, full.variantKind]).toEqual([null, null]);
  });

  it("candidateScreens keeps manifest order", () => {
    const m = sampleManifest();
    m.screens.reverse();
    expect(candidateScreens(m, defaultChoices(m)).map((c) => c.screen.key)).toEqual(["101-1", "101-2", "101-4", "101-5"]);
  });
});

describe("splitIntoBatches", () => {
  it("respects the byte budget and count", () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ i, pad: "x".repeat(100) }));
    const batches = splitIntoBatches(items, 400);
    expect(batches.flat()).toEqual(items);
    for (const b of batches) expect(new TextEncoder().encode(JSON.stringify(b)).length).toBeLessThanOrEqual(400);
    expect(splitIntoBatches(items, 1_000_000, 3).map((b) => b.length)).toEqual([3, 3, 3, 1]);
  });

  it("rejects an item that can never fit", () => {
    expect(() => splitIntoBatches([{ pad: "x".repeat(500) }], 300)).toThrow();
  });
});

describe("project file paths", () => {
  const id = "0b5b6f2e-3c1d-4a8e-9f00-1234567890ab";
  it("accepts the package layout under the project prefix", () => {
    expect(parseProjectFilePath(projectFilePath(id, "screens/101-530.webp"))).toEqual({ projectId: id, kind: "screens", refresh: false });
    expect(parseProjectFilePath(projectFilePath(id, "screens/101-530.png"))).toEqual({ projectId: id, kind: "screens", refresh: false });
    expect(parseProjectFilePath(projectFilePath(id, "thumbs/101-530.webp"))).toEqual({ projectId: id, kind: "thumbs", refresh: false });
    expect(parseProjectFilePath(projectFilePath(id, "annotations/101-530.json"))).toEqual({ projectId: id, kind: "annotations", refresh: false });
  });

  it("accepts Refresh design data paths with a revision stamp", () => {
    const path = refreshFilePath(id, "annotations/101-530.json", 1765000000000);
    expect(path).toBe(`projects/${id}/annotations/101-530.r1765000000000.json`);
    expect(parseProjectFilePath(path)).toEqual({ projectId: id, kind: "annotations", refresh: true });
    expect(parseProjectFilePath(refreshFilePath(id, "screens/101-530.webp", 1765000000000))).toMatchObject({ kind: "screens", refresh: true });
    expect(parseProjectFilePath(`projects/${id}/thumbs/101-530.rabc.webp`)).toBeNull();
  });

  it("rejects anything else", () => {
    for (const p of [
      `projects/${id}/screens/101-530.jpg`,
      `projects/${id}/thumbs/101-530.png`,
      `projects/${id}/other/101-530.webp`,
      `projects/${id}/screens/../x.webp`,
      `projects/not-a-uuid/screens/101-530.webp`,
      `inbox/${id}/screens/101-530.webp`,
    ]) {
      expect(parseProjectFilePath(p)).toBeNull();
    }
  });
});
