import { describe, expect, it } from "vitest";
import type { Annotations } from "@shared/package-schema";
import { hitTest, plainSpecLine, specLine, specsAt } from "@shared/expected-specs";
import { formatPx, measure, otherBoxes } from "./measure";

const font = { family: "Gotham", style: "Medium", weight: 500, size: 14, lineHeightPx: 16, letterSpacingPx: 1 };
const text = (name: string, x: number, y: number, w: number, h: number, color = "#FFFFFF") => ({
  nodeId: name,
  name,
  text: name.toUpperCase(),
  box: { x, y, w, h },
  font,
  color,
  opacity: 1,
  styleName: null,
  mixed: false,
});
const layer = (name: string, x: number, y: number, w: number, h: number) => ({ nodeId: `L-${name}`, name, box: { x, y, w, h } });

// Like the sample's PDP screen: blocks at x 24 w 382, text boxes at x 40 w 200.
const a: Annotations = {
  screenKey: "101-4",
  frame: { width: 430, height: 2000 },
  texts: [text("Product title", 40, 568, 200, 16), text("Price", 40, 624, 200, 16), text("Add to bag", 40, 668, 200, 16)],
  layers: [layer("Product title", 24, 560, 382, 40), layer("Price", 24, 616, 382, 24), layer("Add to bag", 24, 660, 382, 56), layer("Page", 0, 0, 430, 2000)],
  colors: [{ hex: "#FFFFFF", name: "White", uses: 3, kinds: ["text"] }],
  fonts: [],
};

describe("hitTest (smallest box wins)", () => {
  it("prefers the text box over the layer around it", () => {
    expect(hitTest(a, { x: 100, y: 630 })).toMatchObject({ kind: "text", index: 1 });
  });
  it("falls back to the smallest layer outside text boxes", () => {
    expect(hitTest(a, { x: 300, y: 630 })).toMatchObject({ kind: "layer", index: 1 });
    expect(hitTest(a, { x: 300, y: 1500 })).toMatchObject({ kind: "layer", index: 3 });
  });
  it("can be limited to text boxes", () => {
    expect(hitTest(a, { x: 300, y: 630 }, "text")).toBeNull();
  });
});

describe("expected specs", () => {
  it("copies the text element's font, colour and name", () => {
    const s = specsAt(a, { x: 100, y: 630 })!;
    expect(s).toMatchObject({ kind: "text", name: "Price", color: "#FFFFFF", colorName: "White" });
    expect(specLine(s)).toBe("Gotham Medium 14/16 · ls 1 · #FFFFFF (White)");
    expect(plainSpecLine(s)).toBe("Gotham Medium 14/16 · ls 1 · #FFFFFF");
  });
  it("describes a layer by name and size", () => {
    expect(specLine(specsAt(a, { x: 300, y: 630 })!)).toBe("Price · 382×24");
  });
});

describe("measure (Alt + hover)", () => {
  const price = hitTest(a, { x: 100, y: 630 })!;
  const m = measure(price.box, otherBoxes(a, price), a.frame);
  const side = (s: string) => m.lines.find((l) => l.side === s)!;

  it("measures to the nearest non-overlapping neighbour above and below", () => {
    expect(side("top")).toMatchObject({ to: "neighbour", distance: 24 }); // Product title layer ends at 600
    expect(side("bottom")).toMatchObject({ to: "neighbour", distance: 20 }); // Add to bag layer starts at 660
  });

  it("ignores boxes that overlap it (its own layer, the page) and goes to the frame edge", () => {
    expect(side("left")).toMatchObject({ to: "edge", distance: 40 });
    expect(side("right")).toMatchObject({ to: "edge", distance: 190 });
    expect(m.frame).toEqual({ top: 624, bottom: 1360, left: 40, right: 190 });
  });

  it("draws lines from the box edge across the gap, in the middle of the overlap", () => {
    expect(side("top")).toMatchObject({ x1: 140, y1: 624, x2: 140, y2: 600 });
    expect(side("right")).toMatchObject({ x1: 240, y1: 632, x2: 430, y2: 632 });
  });

  it("finds side neighbours that overlap vertically", () => {
    const m2 = measure({ x: 100, y: 100, w: 50, h: 50 }, [{ x: 10, y: 120, w: 20, h: 10 }, { x: 200, y: 140, w: 10, h: 100 }, { x: 0, y: 300, w: 90, h: 10 }], { width: 430, height: 932 });
    expect(m2.lines.find((l) => l.side === "left")).toMatchObject({ to: "neighbour", distance: 70, y1: 125 });
    expect(m2.lines.find((l) => l.side === "right")).toMatchObject({ to: "neighbour", distance: 50, y1: 145 });
    expect(m2.lines.find((l) => l.side === "bottom")).toMatchObject({ to: "edge", distance: 782 });
  });

  it("formats px labels", () => {
    expect(formatPx(24)).toBe("24");
    expect(formatPx(12.499)).toBe("12.5");
  });
});
