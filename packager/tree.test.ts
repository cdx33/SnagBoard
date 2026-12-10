import { describe, expect, it } from "vitest";
import { expandTree, pickAt, treeSchema } from "@shared/design-tree";
import { elementFromNode, parentText, specText } from "@shared/element";
import { annotationsSchema } from "@shared/package-schema";
import { buildAnnotations } from "./annotations";
import { treeWarnings } from "./build";
import type { FigmaNode } from "./figma-types";
import { buildTree, treeBytes, TREE_WARN_BYTES } from "./tree";

const white = { r: 1, g: 1, b: 1, a: 1 };
const plum = { r: 0x54 / 255, g: 0x23 / 255, b: 0x38 / 255, a: 1 };
const shadow = { r: 0, g: 0, b: 0, a: 0.08 };
const box = (x: number, y: number, width: number, height: number) => ({ x: 1000 + x, y: 2000 + y, width, height });
const solid = (color: typeof white, opacity?: number) => ({ type: "SOLID", color, ...(opacity !== undefined ? { opacity } : {}) });

/** Handmade screen: a card with auto layout › title text + a button instance (auto layout) › close icon › vector + label; an image; a clipped carousel. */
const screen: FigmaNode = {
  id: "101:530",
  name: "PDP",
  type: "FRAME",
  absoluteBoundingBox: box(0, 0, 430, 932),
  clipsContent: true,
  children: [
    { id: "1:1", name: "Status Bar", type: "INSTANCE", absoluteBoundingBox: box(0, 0, 430, 44), children: [{ id: "1:2", name: "Time", type: "TEXT", characters: "9:41", absoluteBoundingBox: box(10, 10, 40, 20) }] },
    { id: "1:3", name: "Hidden", type: "FRAME", visible: false, absoluteBoundingBox: box(0, 100, 50, 50), children: [{ id: "1:4", name: "Inner", type: "TEXT", characters: "x", absoluteBoundingBox: box(0, 100, 10, 10) }] },
    {
      id: "1:10",
      name: "Card",
      type: "FRAME",
      absoluteBoundingBox: box(16, 100, 398, 200),
      fills: [solid(white)],
      styles: { fill: "S:surface" },
      cornerRadius: 12,
      layoutMode: "VERTICAL",
      paddingTop: 16,
      paddingRight: 16,
      paddingBottom: 16,
      paddingLeft: 16,
      itemSpacing: 12,
      primaryAxisAlignItems: "MIN",
      counterAxisAlignItems: "CENTER",
      effects: [{ type: "DROP_SHADOW", color: shadow, offset: { x: 0, y: 2 }, radius: 8 }],
      children: [
        {
          id: "1:11",
          name: "Title",
          type: "TEXT",
          characters: "Your bag",
          absoluteBoundingBox: box(32, 116, 300, 24),
          style: { fontFamily: "Gotham", fontPostScriptName: "Gotham-Medium", fontWeight: 500, fontSize: 14, lineHeightPx: 16, letterSpacing: 1, textCase: "UPPER", textAlignHorizontal: "CENTER" },
          fills: [solid(plum)],
          styles: { text: "S:bold" },
        },
        {
          id: "I1:12",
          name: "Primary button",
          type: "INSTANCE",
          componentId: "C:button",
          componentProperties: { Type: { type: "VARIANT", value: "Primary" }, "Label#12:0": { type: "TEXT", value: "Checkout" } },
          absoluteBoundingBox: box(32, 152, 200, 48),
          fills: [solid(plum)],
          rectangleCornerRadii: [8, 8, 0, 0],
          strokes: [solid(white, 0.5)],
          strokeWeight: 1,
          layoutMode: "HORIZONTAL",
          paddingTop: 12,
          paddingRight: 16,
          paddingBottom: 12,
          paddingLeft: 16,
          itemSpacing: 8,
          primaryAxisAlignItems: "CENTER",
          counterAxisAlignItems: "CENTER",
          children: [
            {
              id: "I1:12;5:1",
              name: "ic_close",
              type: "INSTANCE",
              componentId: "C:icon",
              absoluteBoundingBox: box(48, 164, 24, 24),
              children: [{ id: "I1:12;5:2", name: "Vector", type: "VECTOR", absoluteBoundingBox: box(52, 168, 16, 16), fills: [solid(white)] }],
            },
            {
              id: "I1:12;5:3",
              name: "Label",
              type: "TEXT",
              characters: "Checkout",
              absoluteBoundingBox: box(80, 164, 100, 24),
              style: { fontFamily: "Gotham", fontWeight: 400, fontSize: 14 },
              fills: [solid(white)],
            },
          ],
        },
      ],
    },
    { id: "1:20", name: "Hero", type: "RECTANGLE", absoluteBoundingBox: box(0, 320, 430, 200), cornerRadius: 4, fills: [{ type: "IMAGE", scaleMode: "FILL", imageRef: "abc" }] },
    {
      id: "1:30",
      name: "Carousel",
      type: "FRAME",
      clipsContent: true,
      absoluteBoundingBox: box(0, 540, 430, 120),
      children: [
        { id: "1:31", name: "Slide 1", type: "FRAME", absoluteBoundingBox: box(16, 540, 300, 120), fills: [solid(white)] },
        { id: "1:32", name: "Slide 2", type: "FRAME", absoluteBoundingBox: box(332, 540, 300, 120), fills: [solid(white)] },
        { id: "1:33", name: "Slide 3", type: "FRAME", absoluteBoundingBox: box(648, 540, 300, 120), fills: [solid(white)] },
      ],
    },
    { id: "1:40", name: "Divider", type: "LINE", absoluteBoundingBox: box(0, 680, 430, 0), strokes: [solid(plum)], strokeWeight: 1 },
  ],
};
const styles = { "S:surface": { name: "Surface/White" }, "S:bold": { name: "Font Group/Bold" } };
const index = {
  components: { "C:button": { name: "Type=Primary", componentSetId: "S:button" }, "C:icon": { name: "Icon/Close" } },
  componentSets: { "S:button": { name: "Button" } },
};

const tree = buildTree(screen, styles, undefined, index);
const byId = (id: string) => tree.nodes.find((n) => n.id === id)!;

describe("packager element tree (B16)", () => {
  it("is valid, pre-order, and leaves out hidden, ignored and fully clipped nodes", () => {
    expect(treeSchema.safeParse(tree).success).toBe(true);
    const ids = tree.nodes.map((n) => n.id);
    expect(ids).toEqual(["1:10", "1:11", "I1:12", "I1:12;5:1", "I1:12;5:2", "I1:12;5:3", "1:20", "1:30", "1:31", "1:32", "1:40"]);
    expect(byId("I1:12;5:2").p).toBe(ids.indexOf("I1:12;5:1"));
    expect(byId("1:10").p).toBe(-1);
  });

  it("clips the visible box by the frame and clipsContent parents", () => {
    expect(byId("1:32").b).toEqual([332, 540, 300, 120]);
    expect(byId("1:32").vb).toEqual([332, 540, 98, 120]);
    expect(byId("1:31").vb).toBeUndefined();
  });

  it("writes text specs", () => {
    expect(byId("1:11")).toMatchObject({
      k: "text",
      s: { ff: "Gotham", fs: "Medium", fw: 500, sz: 14, lh: 16, ls: 1, tc: "UPPER", ta: "CENTER", col: "#542338", op: 1, sn: "Font Group/Bold", ch: "Your bag" },
    });
  });

  it("writes container specs: background, radius, stroke, auto layout, shadow, component + variant props", () => {
    expect(byId("1:10")).toMatchObject({
      k: "container",
      s: { f: ["#FFFFFF"], fn: "Surface/White", r: 12, al: { d: "V", p: [16, 16, 16, 16], g: 12, pa: "MIN", ca: "CENTER" }, fx: [{ t: "drop", c: "#00000014", x: 0, y: 2, bl: 8 }] },
    });
    expect(byId("I1:12")).toMatchObject({
      k: "container",
      c: "Button",
      vp: { Type: "Primary" },
      s: { f: ["#542338"], r: [8, 8, 0, 0], st: "#FFFFFF80", sw: 1, al: { d: "H", p: [12, 16, 12, 16], g: 8, pa: "CENTER", ca: "CENTER" } },
    });
  });

  it("detects the icon inside the button (instance child ids), with its vectors' fill", () => {
    expect(byId("I1:12;5:1")).toMatchObject({ k: "icon", c: "Icon/Close", s: { f: ["#FFFFFF"], st: null, sw: 0 } });
    expect(byId("I1:12;5:2").k).toBe("shape");
    expect(byId("1:40").k).toBe("shape");
  });

  it("writes image fills with scale mode and radius", () => {
    expect(byId("1:20")).toMatchObject({ k: "image", s: { r: 4, sm: "FILL" } });
  });

  it("is part of the annotations, and the app picks the icon in the button with its parent's padding", () => {
    const a = annotationsSchema.parse(buildAnnotations(screen, styles, undefined, index));
    expect(a.tree?.nodes.length).toBe(tree.nodes.length);
    const nodes = expandTree(a.tree!, a.colors);
    const icon = pickAt(nodes, { x: 60, y: 176 })!;
    const el = elementFromNode(nodes, icon, "hover");
    expect(el.path).toBe("Card › Primary button › ic_close");
    expect(specText(el)).toBe("24×24 · fill #FFFFFF (Surface/White) · component Icon/Close");
    expect(parentText(el)).toBe("Primary button · auto layout horizontal · padding 12/16/12/16 · gap 8 · align center / center");
  });

  it("warns when a screen's tree is over 2 MB", () => {
    const big = { v: 1 as const, nodes: Array.from({ length: 30000 }, (_, i) => ({ id: `1:${i}`, p: -1, n: "A fairly long layer name ".repeat(2), t: "RECTANGLE", k: "shape" as const, b: [0, 0, 10, 10] as [number, number, number, number] })) };
    expect(treeBytes(big)).toBeGreaterThan(TREE_WARN_BYTES);
    const annotations = new Map([["101-530", { tree: big } as never]]);
    expect(treeWarnings([{ key: "101-530", displayName: "PDP" }], annotations)).toEqual([`Screen PDP: element tree is ${(treeBytes(big) / 1024 / 1024).toFixed(1)} MB`]);
    expect(treeWarnings([{ key: "101-530", displayName: "PDP" }], new Map([["101-530", { tree } as never]]))).toEqual([]);
  });
});
