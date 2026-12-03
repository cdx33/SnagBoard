import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { assignUniqueDisplayNames, decodeEntities, detectScreens, DetectError } from "./detect";
import type { FigmaNode } from "./figma-types";

const fixture = JSON.parse(readFileSync(join(__dirname, "fixtures/example-tree.json"), "utf8")) as { root: FigmaNode };

describe("detectScreens on the example file", () => {
  const r = detectScreens(fixture.root);
  const included = r.screens.filter((s) => s.include);
  const countIn = (name: string) => {
    const c = r.categories.find((x) => x.name === name);
    return included.filter((s) => s.categoryKey === c?.key).length;
  };

  it("finds device width, viewport height and ~98 screens", () => {
    expect(r.device).toEqual({ width: 430, viewportHeight: 932 });
    expect(included.length).toBeGreaterThanOrEqual(96);
    expect(included.length).toBeLessThanOrEqual(100);
  });

  it("finds the 8 categories with the documented counts, in order", () => {
    const withScreens = r.categories.filter((c) => included.some((s) => s.categoryKey === c.key)).map((c) => c.name);
    expect(withScreens).toEqual([
      "onboarding",
      "login / sign up",
      "home",
      "shop menu",
      "plp (product listing page)",
      "pdp (product display page)",
      "cart & wishlist",
      "profile",
    ]);
    expect(countIn("onboarding")).toBe(4);
    expect(countIn("login / sign up")).toBe(4);
    expect(countIn("home")).toBe(8);
    expect(countIn("shop menu")).toBe(7);
    expect(countIn("plp (product listing page)")).toBe(7);
    expect(Math.abs(countIn("pdp (product display page)") - 31)).toBeLessThanOrEqual(2);
    expect(Math.abs(countIn("cart & wishlist") - 17)).toBeLessThanOrEqual(2);
    expect(Math.abs(countIn("profile") - 20)).toBeLessThanOrEqual(2);
  });

  it("lists placeholder screens with include: false", () => {
    const off = r.screens.filter((s) => !s.include);
    expect(off).toHaveLength(7);
    expect(off.every((s) => s.includeReason === "placeholder section")).toBe(true);
  });

  it("excludes label frames, notes, assets, modules and skips the archive", () => {
    const names = (reason: string) => r.excluded.filter((e) => e.reason === reason).map((e) => e.figmaName.trim());
    expect(names("label frame").every((n) => n.toUpperCase() === "TYPE")).toBe(true);
    expect(names("label frame").length).toBeGreaterThan(20);
    expect(names("archive")).toHaveLength(4);
    const all = r.excluded.map((e) => e.figmaName);
    expect(all).toContain("Note");
    expect(r.screens.some((s) => /^(asset-|module\b|superlistcell|badges|product grid cell|note$|type$)/i.test(s.figmaName))).toBe(false);
    // nothing screen-sized comes from the asset/style sections
    const assetSections = (fixture.root.children ?? []).filter((c) => c.type === "SECTION" && /icons|developer assets|styles/i.test(c.name));
    const assetIds = new Set(assetSections.flatMap((s) => (s.children ?? []).map((c) => c.id)));
    expect(r.screens.some((s) => assetIds.has(s.figmaNodeId))).toBe(false);
  });

  it("gives the four CART frames distinct display names", () => {
    const carts = r.screens.filter((s) => s.figmaName.trim() === "CART");
    expect(carts).toHaveLength(4);
    expect(carts.map((s) => s.displayName)).toEqual(["CART", "CART (2)", "CART (3)", "CART (4)"]);
    expect(new Set(r.screens.map((s) => s.displayName)).size).toBe(r.screens.length);
  });

  it("numbers screens 1..n in project order", () => {
    expect(r.screens.map((s) => s.order)).toEqual(r.screens.map((_, i) => i + 1));
  });
});

// ---------- handmade trees ----------

let id = 1;
const frame = (name: string, x: number, y: number, w = 430, h = 932, extra: Partial<FigmaNode> = {}): FigmaNode => ({
  id: `1:${id++}`,
  name,
  type: "FRAME",
  absoluteBoundingBox: { x, y, width: w, height: h },
  ...extra,
});
const text = (chars: string, x: number, y: number): FigmaNode => ({
  id: `1:${id++}`,
  name: chars,
  type: "TEXT",
  characters: chars,
  absoluteBoundingBox: { x, y, width: 300, height: 60 },
});
const label = (chars: string, x: number, y: number): FigmaNode => frame("TYPE", x, y, 430, 80, { children: [text(chars, x, y)] });

describe("detectScreens rules", () => {
  it("assigns headings by x, decodes entities, orders rows", () => {
    const root: FigmaNode = {
      id: "0:1",
      name: "Page",
      type: "CANVAS",
      children: [
        text("cart &amp; wishlist", 2000, 0),
        text("onboarding", 0, 0),
        frame("B", 500, 200),
        frame("A", 0, 250),
        frame("C", 0, 1300),
        frame("CART", 2000, 200),
      ],
    };
    const r = detectScreens(root);
    expect(r.categories.map((c) => [c.name, c.source])).toEqual([
      ["onboarding", "heading"],
      ["cart & wishlist", "heading"],
    ]);
    expect(r.screens.map((s) => s.figmaName)).toEqual(["A", "B", "C", "CART"]);
  });

  it("falls back to Uncategorised without headings and reads state labels", () => {
    const root: FigmaNode = {
      id: "0:2",
      name: "Page",
      type: "CANVAS",
      children: [label("Default", 0, -100), frame("X", 0, 0), label("Empty", 500, -100), frame("X", 500, 0)],
    };
    const r = detectScreens(root);
    expect(r.categories).toEqual([{ key: "c1", name: "Uncategorised", order: 1, source: "fallback" }]);
    expect(r.screens.map((s) => [s.stateLabel, s.displayName])).toEqual([
      ["Default", "X (Default)"],
      ["Empty", "X (Empty)"],
    ]);
    expect(r.excluded.filter((e) => e.reason === "label frame")).toHaveLength(2);
  });

  it("uses section names as categories and classifies phone/full/hidden/small", () => {
    const root: FigmaNode = {
      id: "0:3",
      name: "Section root",
      type: "SECTION",
      children: [
        { id: "2:1", name: "Checkout", type: "SECTION", absoluteBoundingBox: { x: 0, y: 0, width: 2000, height: 3000 }, children: [frame("Pay", 0, 0), frame("Pay long", 500, 0, 430, 2400)] },
        frame("Hidden", 3000, 0, 430, 932, { visible: false }),
        frame("Icon", 3000, 0, 48, 48),
        frame("asset-logo", 3500, 0),
      ],
    };
    const r = detectScreens(root);
    expect(r.categories.map((c) => [c.name, c.source])).toEqual([["Checkout", "section"]]);
    expect(r.screens.map((s) => s.kind)).toEqual(["phone", "full"]);
    expect(Object.fromEntries(r.excluded.map((e) => [e.figmaName, e.reason]))).toEqual({
      Hidden: "hidden",
      Icon: "not screen-sized",
      "asset-logo": "name excluded",
    });
  });

  it("treats a FRAME link as a single screen", () => {
    const r = detectScreens(frame("- HOME", 0, 0));
    expect(r.screens).toHaveLength(1);
    expect(r.screens[0].displayName).toBe("HOME");
  });

  it("rejects pages with no screens", () => {
    expect(() => detectScreens({ id: "0:4", name: "P", type: "CANVAS", children: [frame("Icon", 0, 0, 48, 48)] })).toThrow(DetectError);
  });
});

describe("helpers", () => {
  it("decodes entities", () => {
    expect(decodeEntities("a &amp; b &#39;c&#x27;")).toBe("a & b 'c'");
  });
  it("falls back to numbers when labels do not make names unique", () => {
    const s = [
      { displayName: "CART", stateLabel: "Promo" },
      { displayName: "CART", stateLabel: "Promo" },
      { displayName: "CART", stateLabel: null },
    ];
    assignUniqueDisplayNames(s);
    expect(s.map((x) => x.displayName)).toEqual(["CART", "CART (2)", "CART (3)"]);
  });
});
