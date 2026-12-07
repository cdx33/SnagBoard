import { describe, expect, it } from "vitest";
import { annotationsSchema } from "@shared/package-schema";
import { buildAnnotations, toHex } from "./annotations";
import type { FigmaNode } from "./figma-types";
import { parseTokenNames } from "./tokens";

const red = { r: 1, g: 0, b: 0, a: 1 };
const plum = { r: 0x54 / 255, g: 0x23 / 255, b: 0x38 / 255, a: 1 };
const box = (x: number, y: number, width: number, height: number) => ({ x: 1000 + x, y: 2000 + y, width, height });

const screen: FigmaNode = {
  id: "101:530",
  name: "PDP",
  type: "FRAME",
  absoluteBoundingBox: box(0, 0, 430, 932),
  fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }],
  children: [
    { id: "1:1", name: "Status Bar", type: "INSTANCE", absoluteBoundingBox: box(0, 0, 430, 44), children: [{ id: "1:2", name: "9:41", type: "TEXT", characters: "9:41", absoluteBoundingBox: box(10, 10, 40, 20) }] },
    { id: "1:3", name: "Secret", type: "FRAME", visible: false, absoluteBoundingBox: box(0, 100, 100, 100), fills: [{ type: "SOLID", color: red }] },
    { id: "1:4", name: "Outside", type: "FRAME", absoluteBoundingBox: box(600, 0, 100, 100), fills: [{ type: "SOLID", color: red }] },
    {
      id: "1:5",
      name: "Product Card",
      type: "INSTANCE",
      absoluteBoundingBox: box(20, 100, 390, 200),
      fills: [{ type: "SOLID", color: plum }],
      styles: { fill: "S:plum" },
      strokes: [{ type: "SOLID", color: plum }],
      children: [
        {
          id: "I1:5;2:1",
          name: "Price",
          type: "TEXT",
          characters: "£25",
          absoluteBoundingBox: box(25, 120, 60, 14),
          style: { fontFamily: "Gotham", fontPostScriptName: "Gotham-Medium", fontWeight: 500, fontSize: 14, lineHeightPx: 14, letterSpacing: 1, textCase: "UPPER" },
          fills: [{ type: "SOLID", color: plum, opacity: 0.5 }],
          styles: { text: "S:bold" },
        },
        {
          id: "I1:5;2:2",
          name: "Title",
          type: "TEXT",
          characters: "Hello world",
          absoluteBoundingBox: box(25, 140, 200, 20),
          style: { fontFamily: "Gotham", fontWeight: 400, fontSize: 12 },
          characterStyleOverrides: [0, 0, 7, 7, 7, 7, 7, 7, 7, 7, 7],
          styleOverrideTable: { "7": { fontSize: 16, fills: [{ type: "SOLID", color: red }] } },
          fills: [{ type: "SOLID", color: plum }],
        },
        { id: "I1:5;2:3", name: "Frame 12", type: "FRAME", absoluteBoundingBox: box(25, 180, 10, 10) },
      ],
    },
  ],
};

describe("buildAnnotations", () => {
  const styles = { "S:plum": { name: "Cherry Cocoa" }, "S:bold": { name: "Font Group/Fonts/Bold" } };
  const a = buildAnnotations(screen, styles, parseTokenNames({ Raspberry: "#FF0000" }));

  it("is valid against the shared schema", () => {
    expect(annotationsSchema.safeParse(a).success).toBe(true);
    expect(a.screenKey).toBe("101-530");
    expect(a.frame).toEqual({ width: 430, height: 932 });
  });

  it("skips hidden nodes, ignored subtrees and nodes outside the frame", () => {
    expect(a.texts.map((t) => t.name)).toEqual(["Price", "Title"]);
    expect(a.layers.map((l) => l.name)).toEqual(["Product Card"]);
    expect(a.colors.find((c) => c.hex === "#FF0000")?.uses).toBe(1); // only the mixed text override
  });

  it("maps text boxes, fonts, colours and style names", () => {
    const price = a.texts[0];
    expect(price.box).toEqual({ x: 25, y: 120, w: 60, h: 14 });
    expect(price.font).toEqual({ family: "Gotham", style: "Medium", weight: 500, size: 14, lineHeightPx: 14, letterSpacingPx: 1, textCase: "UPPER" });
    expect(price.color).toBe("#542338");
    expect(price.opacity).toBe(0.5);
    expect(price.styleName).toBe("Font Group/Fonts/Bold");
    expect(price.mixed).toBe(false);
  });

  it("flags mixed text and uses the most used style", () => {
    const title = a.texts[1];
    expect(title.mixed).toBe(true);
    expect(title.font.size).toBe(16);
    expect(title.color).toBe("#FF0000");
  });

  it("counts colours with kinds and names (styles first, then token names)", () => {
    const plumEntry = a.colors.find((c) => c.hex === "#542338");
    expect(plumEntry).toMatchObject({ name: "Cherry Cocoa", kinds: ["text", "fill", "stroke"] });
    expect(plumEntry?.uses).toBe(3);
    expect(a.colors.find((c) => c.hex === "#FF0000")?.name).toBe("Raspberry");
    expect(a.fonts.find((f) => f.size === 14)).toMatchObject({ name: "Font Group/Fonts/Bold", uses: 1 });
  });

  it("converts colours to uppercase hex", () => {
    expect(toHex({ r: 0.77, g: 0.345, b: 0.478, a: 1 })).toBe("#C4587A");
  });
});

describe("buildAnnotations components (B11)", () => {
  const deep = (depth: number): FigmaNode => {
    let node: FigmaNode = { id: `9:${depth}`, name: `Level ${depth}`, type: "INSTANCE", componentId: "c:deep", absoluteBoundingBox: box(0, 0, 10, 10) };
    for (let d = depth - 1; d >= 1; d--) {
      node = { id: `9:${d}`, name: `Level ${d}`, type: "FRAME", absoluteBoundingBox: box(0, 0, 20, 20), children: [node] };
    }
    return node;
  };
  const tree: FigmaNode = {
    id: "101:1",
    name: "CART - GWP",
    type: "FRAME",
    absoluteBoundingBox: box(0, 0, 430, 932),
    children: [
      { id: "1:1", name: "Status Bar", type: "INSTANCE", componentId: "c:status", absoluteBoundingBox: box(0, 0, 430, 44) },
      { id: "1:2", name: "GWP cell", type: "INSTANCE", componentId: "c:gwp-reached", absoluteBoundingBox: box(16, 820, 398, 96) },
      { id: "1:3", name: "Hidden", type: "INSTANCE", componentId: "c:gwp-reached", visible: false, absoluteBoundingBox: box(0, 0, 10, 10) },
      { id: "1:4", name: "Badge", type: "INSTANCE", componentId: "c:unknown", absoluteBoundingBox: box(20, 20, 30, 12) },
      { id: "1:5", name: "Plain frame", type: "FRAME", absoluteBoundingBox: box(0, 100, 50, 50) },
      deep(6),
      { ...deep(7), id: "8:1" },
    ],
  };
  const a = buildAnnotations(tree, {}, undefined, {
    components: { "c:gwp-reached": { name: "Type=Reached", componentSetId: "s:gwp" }, "c:deep": { name: "Deep" } },
    componentSets: { "s:gwp": { name: "SuperListCell-GWP" } },
  });
  const byId = new Map((a.components ?? []).map((c) => [c.nodeId, c]));

  it("lists visible instances with the set name and variant", () => {
    expect(byId.get("1:2")).toEqual({ nodeId: "1:2", name: "GWP cell", componentName: "SuperListCell-GWP", variant: "Type=Reached", box: { x: 16, y: 820, w: 398, h: 96 } });
    expect(byId.has("1:3")).toBe(false);
    expect(byId.has("1:1")).toBe(false); // status bar subtree is ignored
  });
  it("uses the component name when it is not a variant, null when Figma has no entry", () => {
    expect(byId.get("9:6")).toMatchObject({ componentName: "Deep", variant: null });
    expect(byId.get("1:4")).toMatchObject({ name: "Badge", componentName: null, variant: null });
  });
  it("stops at depth 6 and never lists plain frames", () => {
    expect(byId.has("9:6")).toBe(true);
    expect(byId.has("9:7")).toBe(false);
    expect(byId.has("1:5")).toBe(false);
  });
  it("validates against the annotations schema", () => {
    expect(annotationsSchema.safeParse(a).success).toBe(true);
  });
});

describe("parseTokenNames", () => {
  it("reads colours and fonts", () => {
    const t = parseTokenNames({ Raspberry: "#c5587a", "Font Group/Fonts/Bold": 'Font(family: "Gotham", style: Medium, size: 14, weight: 500)', x: 3 });
    expect(t.colors).toEqual({ "#C5587A": "Raspberry" });
    expect(t.fonts).toEqual([{ name: "Font Group/Fonts/Bold", family: "Gotham", style: "Medium", size: 14 }]);
  });
});
