import { describe, expect, it } from "vitest";
import type { Annotations } from "./package-schema";
import seed from "./feature-catalogue.seed.json";
import { catalogueFileSchema } from "./features";
import {
  compileFeatures,
  compileRule,
  detectProject,
  detectScreen,
  featureAt,
  invalidRules,
  matchName,
  normalizeName,
  type MatchFeature,
} from "./feature-match";

const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
const ann = (over: Partial<Annotations> = {}): Annotations => ({
  screenKey: "1-1",
  frame: { width: 430, height: 932 },
  texts: [],
  layers: [],
  colors: [],
  fonts: [],
  ...over,
});

const FEATURES: MatchFeature[] = [
  { id: "gwp", name: "GWP", kind: "feature", matchRules: ["gwp"] },
  { id: "mt", name: "Multi-threshold", kind: "feature", matchRules: ["multi threshold"] },
  { id: "banner", name: "Image Banner", kind: "module", matchRules: ["/image ?banner(?! ?carousel)/"] },
  { id: "carousel", name: "Image Banner Carousel", kind: "module", matchRules: ["image banner carousel"] },
  { id: "push", name: "Push", kind: "integration", matchRules: ["push"] },
  { id: "gallery", name: "Gallery", kind: "feature", matchRules: ["vgallery"] },
  { id: "off", name: "Inactive", kind: "feature", matchRules: ["cart"], active: false },
];
const compiled = compileFeatures(FEATURES);

describe("normalizeName", () => {
  it("lower-cases and collapses spaces, dashes, underscores, slashes and dots", () => {
    expect(normalizeName("  CART -  MULTI_THRESHOLD / v1.final ")).toBe("cart multi threshold v1 final");
    expect(normalizeName("SuperListCell-GWP")).toBe("superlistcell gwp");
  });
});

describe("compileRule / matchName", () => {
  it("keywords ignore case and spacing and allow a missing separator", () => {
    for (const n of ["multi-threshold-bar (v1-final)", "CART - MULTITHRESHOLD", "Multi Threshold", "multi_threshold"]) {
      expect(matchName(compiled, n)).toContain("mt");
    }
  });
  it("keywords match at word edges only", () => {
    expect(matchName(compiled, "SuperListCell-GWP Redeemed")).toEqual(["gwp"]);
    expect(matchName(compiled, "GWPX")).toEqual([]);
    expect(matchName(compiled, "pushed")).toEqual([]);
    expect(matchName(compiled, "HOME - PUSH")).toEqual(["push"]);
    expect(matchName(compiled, "image-VGallery")).toEqual(["gallery"]);
  });
  it("supports /regex/ and keeps a name matching several features", () => {
    expect(matchName(compiled, "Module - Image Banner - GWP").sort()).toEqual(["banner", "gwp"]);
    expect(matchName(compiled, "Module - Image Banner Carousel")).toEqual(["carousel"]);
  });
  it("skips inactive features and invalid rules", () => {
    expect(matchName(compiled, "CART")).toEqual([]);
    expect(compileRule("/(unclosed/")).toBeNull();
    expect(compileRule("   ")).toBeNull();
    expect(invalidRules(["ok", "/[/", ""])).toEqual(["/[/"]);
  });
});

describe("detectScreen", () => {
  it("matches the frame name (whole screen), component, instance and layer names", () => {
    const a = ann({
      components: [
        { nodeId: "1", name: "GWP cell", componentName: "SuperListCell-GWP", variant: "Type=Reached", box: box(16, 800, 398, 96) },
        { nodeId: "2", name: "Promo Ribbon", componentName: null, box: box(0, 600, 430, 40) },
        { nodeId: "3", name: "Banner instance", componentName: "Module - Image Banner", box: box(0, 200, 430, 300) },
      ],
      layers: [{ nodeId: "4", name: "image-VGallery", box: box(0, 60, 430, 500) }],
    });
    const r = detectScreen({ key: "1-1", figmaName: "HOME - PUSH", annotations: a }, compiled, new Set());
    const by = (id: string) => r.occurrences.filter((o) => o.featureId === id);
    expect(by("push")).toEqual([{ featureId: "push", screenKey: "1-1", box: null, matchedName: "HOME - PUSH" }]);
    expect(by("gwp")[0]).toMatchObject({ box: box(16, 800, 398, 96), matchedName: "SuperListCell-GWP" });
    expect(by("banner")[0]).toMatchObject({ matchedName: "Module - Image Banner" });
    expect(by("gallery")[0]).toMatchObject({ box: box(0, 60, 430, 500), matchedName: "image-VGallery" });
    expect(r.unmapped.map((u) => u.name)).toEqual(["Promo Ribbon"]);
  });
  it("matches the instance name when the main component name doesn't", () => {
    const a = ann({ components: [{ nodeId: "1", name: "gwp banner", componentName: "Generic Cell", box: box(0, 0, 100, 100) }] });
    expect(detectScreen({ key: "1-1", figmaName: "X", annotations: a }, compiled, new Set()).occurrences[0]).toMatchObject({
      featureId: "gwp",
      matchedName: "gwp banner",
    });
  });
  it("drops boxes of a feature nested in another box of the same feature, and children of detected features", () => {
    const a = ann({
      components: [
        { nodeId: "1", name: "GWP block", componentName: "GWP", box: box(0, 0, 400, 400) },
        { nodeId: "2", name: "GWP inner", componentName: "GWP", box: box(10, 10, 50, 50) },
        { nodeId: "3", name: "Icon", componentName: "Tick", box: box(20, 20, 10, 10) },
      ],
      layers: [{ nodeId: "1", name: "GWP block", box: box(0, 0, 400, 400) }],
    });
    const r = detectScreen({ key: "1-1", figmaName: "X", annotations: a }, compiled, new Set());
    expect(r.occurrences).toHaveLength(1);
    expect(r.unmapped).toEqual([]);
  });
  it("leaves out ignored and auto-named components", () => {
    const a = ann({
      components: [
        { nodeId: "1", name: "Tab 1", componentName: "Tab Bar", box: box(0, 800, 430, 84) },
        { nodeId: "2", name: "Frame 1000009282", componentName: null, box: box(0, 0, 100, 100) },
      ],
    });
    const r = detectScreen({ key: "1-1", figmaName: "X", annotations: a }, compiled, new Set([normalizeName("tab-bar")]));
    expect(r.unmapped).toEqual([]);
  });
});

describe("detectScreen with design notes (B15, SPEC §8.3)", () => {
  const ctx = (items: { source: "label" | "note" | "category_note" | "annotation" | "component" | "comment"; text: string }[]) => ({
    section: null,
    heading: null,
    items: items.map((i) => ({ ...i, nodeId: "9:9" })),
  });
  it("a feature found only in a note gets one whole-screen occurrence marked via the note", () => {
    const r = detectScreen(
      { key: "1-1", figmaName: "CART", annotations: ann(), context: ctx([{ source: "note", text: "GWP reached:\nshow the free gift" }, { source: "label", text: "GWP states" }]) },
      compiled,
      new Set(),
    );
    expect(r.occurrences).toEqual([{ featureId: "gwp", screenKey: "1-1", box: null, matchedName: "GWP reached: show the free gift", via: "note" }]);
  });
  it("a name match wins: no extra row for the same feature", () => {
    const a = ann({ components: [{ nodeId: "1", name: "GWP cell", componentName: "SuperListCell-GWP", box: box(0, 0, 100, 100) }] });
    const r = detectScreen({ key: "1-1", figmaName: "X", annotations: a, context: ctx([{ source: "note", text: "GWP" }]) }, compiled, new Set());
    expect(r.occurrences).toHaveLength(1);
    expect(r.occurrences[0]!.via).toBeUndefined();
  });
  it("ignores comments, never adds unmapped names, and cuts the matched text to 120 characters", () => {
    const long = `Push opt-in ${"x".repeat(200)}`;
    const r = detectScreen(
      { key: "1-1", figmaName: "X", annotations: ann(), context: ctx([{ source: "comment", text: "GWP?" }, { source: "annotation", text: long }, { source: "component", text: "Promo Ribbon" }]) },
      compiled,
      new Set(),
    );
    expect(r.occurrences.map((o) => [o.featureId, o.via])).toEqual([["push", "annotation"]]);
    expect(r.occurrences[0]!.matchedName).toHaveLength(120);
    expect(r.unmapped).toEqual([]);
  });
  it("matches category notes like notes", () => {
    const r = detectScreen({ key: "1-1", figmaName: "X", annotations: ann(), context: ctx([{ source: "category_note", text: "Every cart shows GWP" }]) }, compiled, new Set());
    expect(r.occurrences.map((o) => [o.featureId, o.via])).toEqual([["gwp", "category_note"]]);
  });
  it("falls back to the annotations' designContext (import wizard)", () => {
    const a = ann({ designContext: ctx([{ source: "component", text: "Multi threshold progress" }]) });
    expect(detectScreen({ key: "1-1", figmaName: "X", annotations: a }, compiled, new Set()).occurrences[0]).toMatchObject({ featureId: "mt", via: "component" });
  });
});

describe("detectProject", () => {
  it("aggregates occurrences, summary and unmapped names with counts", () => {
    const icon = { nodeId: "9", name: "Heart", componentName: "Icon / Heart", box: box(0, 0, 24, 24) };
    const ribbon = { nodeId: "8", name: "Promo Ribbon", componentName: null, box: box(0, 100, 430, 40) };
    const r = detectProject(
      [
        { key: "1-1", figmaName: "CART - GWP", annotations: ann({ components: [ribbon, ribbon, icon] }) },
        { key: "1-2", figmaName: "PLP", annotations: ann({ components: [ribbon] }) },
        { key: "1-3", figmaName: "OLD", annotations: ann() },
        { key: "1-4", figmaName: "NO ANNOTATIONS", annotations: null },
      ],
      FEATURES,
    );
    expect(r.summary).toEqual({ features: 1, screens: 1, screensWithComponents: 2, screensWithTree: 0, totalScreens: 4 });
    expect(r.unmapped[0]).toMatchObject({ name: "Promo Ribbon", uses: 3, screenKeys: ["1-1", "1-2"], small: false });
    expect(r.unmapped.find((u) => u.name === "Icon / Heart")?.small).toBe(true);
  });
});

describe("featureAt", () => {
  const occ = [
    { featureId: "banner", box: box(0, 0, 430, 500), kind: "module" as const, name: "Image Banner" },
    { featureId: "gwp", box: box(0, 0, 430, 500), kind: "feature" as const, name: "GWP" },
    { featureId: "push", box: box(0, 0, 430, 500), kind: "integration" as const, name: "Push" },
    { featureId: "gallery", box: box(10, 10, 100, 100), kind: "feature" as const, name: "Gallery" },
    { featureId: "whole", box: null, kind: "flow" as const, name: "Whole screen" },
  ];
  it("picks the smallest box containing the point", () => {
    expect(featureAt(occ, { x: 50, y: 50 })).toBe("gallery");
  });
  it("breaks ties by kind (integration > feature > flow > module), never uses whole-screen matches", () => {
    expect(featureAt(occ, { x: 300, y: 300 })).toBe("push");
    expect(featureAt(occ.filter((o) => o.featureId !== "push"), { x: 300, y: 300 })).toBe("gwp");
    expect(featureAt(occ, { x: 300, y: 800 })).toBeNull();
  });
});

describe("seed catalogue", () => {
  it("is a valid snag-catalogue@1 file with unique keys and names and valid rules", () => {
    const file = catalogueFileSchema.parse(seed);
    expect(new Set(file.features.map((f) => f.key)).size).toBe(file.features.length);
    expect(new Set(file.features.map((f) => f.name.toLowerCase())).size).toBe(file.features.length);
    for (const f of file.features) expect(invalidRules(f.matchRules)).toEqual([]);
  });
});
