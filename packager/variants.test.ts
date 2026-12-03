import { describe, expect, it } from "vitest";
import type { GrayImage } from "./images";
import { findDuplicates, findVariantPairs, similarity, VARIANT_THRESHOLD, type VariantScreen } from "./variants";

/** 64 px wide synthetic image; `paint(x, y)` gives the grey level. */
function img(height: number, paint: (x: number, y: number) => number): GrayImage {
  const data = new Uint8Array(64 * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < 64; x++) data[y * 64 + x] = paint(x, y);
  return { width: 64, height, data };
}
const stripes = (x: number, y: number) => (Math.floor(y / 10) % 2 ? 230 : 60) - (x % 8);
const blocks = (x: number, y: number) => (x < 32 !== y % 40 < 20 ? 240 : 30);

describe("similarity", () => {
  it("is 1 for identical content (full image is a taller copy)", () => {
    expect(similarity(img(139, stripes), img(600, stripes))).toBeCloseTo(1, 5);
  });
  it("is below the threshold for different content", () => {
    expect(similarity(img(139, stripes), img(600, blocks))).toBeLessThan(VARIANT_THRESHOLD);
  });
  it("handles flat regions by mean difference", () => {
    expect(similarity(img(139, () => 200), img(600, () => 200))).toBe(1);
    expect(similarity(img(139, () => 200), img(600, () => 20))).toBe(0);
  });
});

describe("findVariantPairs", () => {
  const s = (key: string, kind: "phone" | "full", x: number, extra: Partial<VariantScreen> = {}): VariantScreen => ({
    key,
    kind,
    categoryKey: "c1",
    stateLabel: null,
    frame: { x, y: 0, width: 430, height: kind === "phone" ? 932 : 3000 },
    ...extra,
  });
  const gray = new Map([
    ["p1", img(139, stripes)],
    ["p2", img(139, stripes)],
    ["p3", img(139, blocks)],
    ["f1", img(600, stripes)],
    ["far", img(600, stripes)],
    ["other", img(600, stripes)],
  ]);

  it("pairs greedily, one pair per screen, and checks position, category and label", () => {
    const pairs = findVariantPairs(
      [s("p1", "phone", 0), s("p2", "phone", 500), s("p3", "phone", 1000), s("f1", "full", 450), s("far", "full", 5000), s("other", "full", 0, { categoryKey: "c2" })],
      gray,
      430,
    );
    const accepted = pairs.filter((p) => p.accepted);
    expect(accepted).toHaveLength(1);
    expect(accepted[0].fullKey).toBe("f1");
    expect(pairs.some((p) => p.fullKey === "far" || p.fullKey === "other")).toBe(false);
    expect(pairs.find((p) => p.phoneKey === "p3")?.accepted).toBe(false);
  });

  it("requires equal state labels", () => {
    const pairs = findVariantPairs([s("p1", "phone", 0, { stateLabel: "A" }), s("f1", "full", 450, { stateLabel: "B" })], gray, 430);
    expect(pairs).toHaveLength(0);
  });
});

describe("findDuplicates", () => {
  it("groups same size + same hash", () => {
    const f = { width: 430, height: 932 };
    expect(
      findDuplicates([
        { key: "a", frame: f, hash: "00ff00ff00ff00ff" },
        { key: "b", frame: f, hash: "00ff00ff00ff00ff" },
        { key: "c", frame: { width: 430, height: 2000 }, hash: "00ff00ff00ff00ff" },
        { key: "d", frame: f, hash: "00ff00ff00ff00fe" },
      ]),
    ).toEqual([["a", "b"]]);
  });
});
