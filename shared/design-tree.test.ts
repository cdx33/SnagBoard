import { describe, expect, it } from "vitest";
import {
  alternatives,
  chainAt,
  deeper,
  edgeIndex,
  expandTree,
  lineage,
  nodeContaining,
  parentOf,
  pickAt,
  snapBox,
  treeSchema,
  type DesignTree,
} from "./design-tree";
import {
  customElement,
  elementColor,
  elementFromNode,
  elementLabel,
  expectedSuggestion,
  issueElementSchema,
  parentText,
  specText,
} from "./element";
import { specLine } from "./expected-specs";

const text = (ch: string) => ({ ff: "Gotham", fs: "Medium", fw: 500, sz: 14, lh: 16, ls: 0, tc: "UPPER", ta: "LEFT", col: "#542338", op: 1, sn: "Body/Bold", ch });

/** Card (auto layout) › Title, Button (instance, auto layout) › Icon (instance) › Vector, Label; then an image under a sheet. */
const TREE: DesignTree = {
  v: 1,
  nodes: [
    { id: "1:10", p: -1, n: "Card", t: "FRAME", k: "container", b: [16, 100, 398, 200], s: { f: ["#FFFFFF"], r: 12, al: { d: "V", p: [16, 16, 16, 16], g: 12, pa: "MIN", ca: "MIN" }, fx: [{ t: "drop", c: "#00000014", x: 0, y: 2, bl: 8 }] } },
    { id: "1:11", p: 0, n: "Title", t: "TEXT", k: "text", b: [32, 116, 300, 24], s: text("Your bag") },
    { id: "I1:12", p: 0, n: "Button", t: "INSTANCE", k: "container", b: [32, 152, 200, 48], c: "Button", vp: { Type: "Primary" }, s: { f: ["#542338"], r: [8, 8, 8, 8], al: { d: "H", p: [12, 16, 12, 16], g: 8, pa: "CENTER", ca: "CENTER" } } },
    { id: "I1:12;5:1", p: 2, n: "Close icon", t: "INSTANCE", k: "icon", b: [48, 164, 24, 24], c: "Icon/Close", s: { f: ["#FFFFFF"], st: null, sw: 0 } },
    { id: "I1:12;5:2", p: 3, n: "Vector", t: "VECTOR", k: "shape", b: [52, 168, 16, 16], s: { f: ["#FFFFFF"] } },
    { id: "I1:12;5:3", p: 2, n: "Label", t: "TEXT", k: "text", b: [60, 164, 120, 24], s: text("Checkout") },
    { id: "1:13", p: 0, n: "Rectangle 3", t: "RECTANGLE", k: "shape", b: [16, 220, 398, 60], s: { f: ["#EEEEEE"] } },
    { id: "1:20", p: -1, n: "Hero", t: "RECTANGLE", k: "image", b: [0, 300, 430, 200], s: { r: 0, sm: "FILL" } },
    { id: "1:21", p: -1, n: "Caption", t: "TEXT", k: "text", b: [16, 450, 100, 20], s: text("Under the sheet") },
    { id: "1:30", p: -1, n: "Sheet", t: "FRAME", k: "container", b: [0, 400, 430, 500], vb: [0, 400, 430, 500], s: { f: ["#FFFFFF"] } },
    { id: "1:31", p: 9, n: "Sheet title", t: "TEXT", k: "text", b: [16, 420, 200, 20], s: text("Filters") },
  ],
};
const COLORS = [{ hex: "#542338", name: "Cherry Cocoa" }];
const nodes = expandTree(treeSchema.parse(TREE), COLORS);
const FRAME = { width: 430, height: 900 };

describe("design tree (B16)", () => {
  it("expands paths, subtree ends, icons and colour names", () => {
    expect(nodes[4]!.path).toEqual(["Card", "Button", "Close icon", "Vector"]);
    expect(nodes[0]!.end).toBe(6);
    expect(nodes[2]!.end).toBe(5);
    expect(nodes[4]!.icon).toBe(3);
    expect(nodes[5]!.icon).toBe(-1);
    expect(nodes[1]!.spec.color).toEqual({ hex: "#542338", name: "Cherry Cocoa" });
    expect(nodes[0]!.spec.autoLayout).toEqual({ direction: "vertical", padding: { top: 16, right: 16, bottom: 16, left: 16 }, gap: 12, primaryAlign: "MIN", counterAlign: "MIN" });
  });

  it("rejects a child listed before its parent", () => {
    const bad = { v: 1, nodes: [{ id: "1", p: 0, n: "x", t: "FRAME", k: "container", b: [0, 0, 1, 1] }] };
    expect(treeSchema.safeParse(bad).success).toBe(false);
  });

  it("picks the icon over overlapping text, and resolves vectors to their icon", () => {
    expect(pickAt(nodes, { x: 66, y: 176 })).toBe(3);
    expect(pickAt(nodes, { x: 56, y: 172 })).toBe(3);
    expect(pickAt(nodes, { x: 150, y: 176 })).toBe(5);
  });

  it("prefers components and named containers over decorative shapes", () => {
    expect(pickAt(nodes, { x: 220, y: 190 })).toBe(2);
    expect(pickAt(nodes, { x: 100, y: 250 })).toBe(0);
  });

  it("ignores nodes covered by a later filled node", () => {
    expect(pickAt(nodes, { x: 40, y: 460 })).toBe(9);
    expect(chainAt(nodes, { x: 40, y: 460 })).toEqual([9]);
    expect(pickAt(nodes, { x: 40, y: 430 })).toBe(10);
    expect(pickAt(nodes, { x: 10, y: 350 })).toBe(7);
    expect(pickAt(nodes, { x: 5, y: 50 })).toBeNull();
  });

  it("goes one level deeper (Cmd+click) and to the parent (Alt+click)", () => {
    const p = { x: 56, y: 172 };
    expect(deeper(nodes, 2, p)).toBe(3);
    expect(deeper(nodes, 3, p)).toBe(4);
    expect(deeper(nodes, 4, p)).toBe(4);
    expect(deeper(nodes, 0, p)).toBe(2);
    expect(parentOf(nodes, 3)).toBe(2);
    expect(parentOf(nodes, 0)).toBe(0);
    expect(lineage(nodes, 4)).toEqual([0, 2, 3, 4]);
  });

  it("a drawn box selects the smallest node containing it, with alternatives", () => {
    expect(nodeContaining(nodes, { x: 53, y: 169, w: 10, h: 10 })).toBe(3);
    const box = { x: 40, y: 160, w: 150, h: 30 };
    const chosen = nodeContaining(nodes, box);
    expect(chosen).toBe(2);
    expect(alternatives(nodes, box, chosen)).toEqual([0, 5]);
    const tight = { x: 32, y: 152, w: 190, h: 46 };
    expect(alternatives(nodes, tight, nodeContaining(nodes, tight))).toContain(0);
    expect(nodeContaining(nodes, { x: 0, y: 0, w: 430, h: 900 })).toBeNull();
  });

  it("snaps box edges to node edges within the tolerance", () => {
    const index = edgeIndex(nodes, FRAME);
    const r = snapBox(index, { x: 30, y: 98, w: 100, h: 50 }, 4);
    expect(r.box).toEqual({ x: 32, y: 100, w: 98, h: 52 });
    expect(r.guides).toEqual({ x: [32], y: [100, 152] });
    expect(snapBox(index, { x: 30, y: 98, w: 100, h: 50 }, 1).box).toEqual({ x: 30, y: 98, w: 100, h: 50 });
  });
});

describe("issue element (B16)", () => {
  const icon = elementFromNode(nodes, 3, "hover");

  it("snapshots path, kind, spec and the parent's auto layout", () => {
    expect(issueElementSchema.parse(icon)).toEqual(icon);
    expect(icon).toMatchObject({ nodeId: "I1:12;5:1", path: "Card › Button › Close icon", kind: "icon", componentName: "Icon/Close", parent: { name: "Button" } });
    expect(elementLabel(icon)).toBe("Card › Button › Close icon (icon · 24×24)");
    expect(specText(icon)).toBe("24×24 · fill #FFFFFF · component Icon/Close");
    expect(parentText(icon)).toBe("Button · auto layout horizontal · padding 12/16/12/16 · gap 8 · align center / center");
    expect(elementColor(icon)).toBe("#FFFFFF");
  });

  it("describes text and containers", () => {
    const title = elementFromNode(nodes, 1, "picker");
    expect(specText(title)).toBe("Gotham Medium 14/16 · #542338 (Cherry Cocoa) · upper · style Body/Bold");
    const card = elementFromNode(nodes, 0, "alignment", true);
    expect(card.approx).toBe(true);
    expect(specText(card)).toBe("398×200 · background #FFFFFF · radius 12 · auto layout vertical · padding 16/16/16/16 · gap 12 · align min / min · shadow #00000014 0 2 blur 8");
    expect(parentText(card)).toBeNull();
  });

  it("derives expectedSpecs: text spec for texts, a layer otherwise", () => {
    expect(expectedSuggestion(elementFromNode(nodes, 1, "hover"))).toMatchObject({ kind: "text", color: "#542338", colorName: "Cherry Cocoa", font: { family: "Gotham", size: 14 } });
    expect(expectedSuggestion(icon)).toMatchObject({ kind: "layer", nodeKind: "icon", nodeId: "I1:12;5:1", name: "Close icon", box: { x: 48, y: 164, w: 24, h: 24 } });
    expect(expectedSuggestion(customElement("Promo banner"))).toBeNull();
    expect(elementLabel(customElement("Promo banner"))).toBe("Promo banner");
  });
});

describe("Expected suggestion per kind (B17)", () => {
  it("offers font + colour only for text", () => {
    const t = expectedSuggestion(elementFromNode(nodes, 1, "hover"));
    expect(t?.kind).toBe("text");
    expect(t && specLine(t)).toBe("Gotham Medium 14/16 · #542338 (Cherry Cocoa)");
  });

  it("never offers text specs for an icon, container or image", () => {
    for (const i of [3, 0, 2, 7]) {
      const s = expectedSuggestion(elementFromNode(nodes, i, "hover"));
      expect(s?.kind).toBe("layer");
      expect(s && "font" in s).toBe(false);
    }
  });

  it("icon: size + colour (+ stroke when it has one)", () => {
    const s = expectedSuggestion(elementFromNode(nodes, 3, "hover"));
    expect(s).toMatchObject({ nodeKind: "icon", fill: { hex: "#FFFFFF" } });
    expect(s && specLine(s)).toBe("24×24 · fill #FFFFFF");
  });

  it("container: size, background, radius, padding and gap from its own auto layout", () => {
    const s = expectedSuggestion(elementFromNode(nodes, 2, "hover"));
    expect(s).toMatchObject({ nodeKind: "container", background: { hex: "#542338" }, radius: [8, 8, 8, 8], padding: { top: 12, right: 16, bottom: 12, left: 16 }, gap: 8 });
    expect(s && specLine(s)).toBe("200×48 · background #542338 (Cherry Cocoa) · radius 8 · padding 12/16/12/16 · gap 8");
  });

  it("image: size + radius", () => {
    const s = expectedSuggestion(elementFromNode(nodes, 7, "hover"));
    expect(s).toMatchObject({ nodeKind: "image", radius: 0 });
    expect(s && specLine(s)).toBe("430×200 · radius 0");
  });
});
