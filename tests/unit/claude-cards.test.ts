import { describe, expect, it } from "vitest";
import {
  CARD_MAX_WIDTH,
  CARD_MIN_REGION,
  CARD_PADDING,
  CARD_PIN_AREA,
  cardLayout,
  cardRegion,
  markerInFrame,
  screenFileMarkers,
  screenFileNames,
  wrapCaption,
  type CardInput,
  type CardMarker,
  type CardColumn,
} from "@/lib/claude/card-layout";
import { cardCaption, cardSpec } from "@/lib/claude/cards";
import { COMPARE_COLUMN_WIDTH } from "@/lib/exports/compare";
import { PIXEL_GLYPHS, PIXEL_GLYPH_SIZE, pixelNormalize, pixelText } from "@/server/exports/pixel-text";
import { issues, screens } from "./export-fixture";

/** Issue cards (SPEC §9.2, PACKAGE-FORMAT §5): coordinates, equal scale, ≤ 1200 px, clamping, captions. */

const frame = { width: 430, height: 932 };
const design = { width: 860, height: 1864 }; // 2× export
const shot = { width: 1290, height: 2796 }; // 3× phone screenshot, same shape

const base: CardInput = { frame, design, shot, target: "design", shape: "pin", geometry: { x: 0.5, y: 0.3, w: null, h: null }, caption: ["SNAG-1 · P2"] };

/** The marker's position within its column, as a fraction of the column (0..1). */
function within(col: CardColumn): { x: number; y: number } {
  const m = col.marker as CardMarker;
  const x = m.kind === "pin" ? m.cx : m.left;
  const y = m.kind === "pin" ? m.cy : m.top;
  return { x: (x - col.box.x) / col.box.w, y: (y - col.box.y) / col.box.h };
}

describe("card region", () => {
  it("a pin gets 320 frame px around it; a box gets 24 px padding, at least 160 px", () => {
    expect(cardRegion({ x: 200, y: 300, w: 0, h: 0 }, frame)).toEqual({ x: 200 - CARD_PIN_AREA / 2, y: 300 - CARD_PIN_AREA / 2, w: CARD_PIN_AREA, h: CARD_PIN_AREA });
    expect(cardRegion({ x: 100, y: 100, w: 200, h: 20 }, frame)).toEqual({ x: 100 - CARD_PADDING, y: 110 - CARD_MIN_REGION / 2, w: 200 + 2 * CARD_PADDING, h: CARD_MIN_REGION });
  });

  it("is clamped inside the frame at the edges", () => {
    expect(cardRegion({ x: 5, y: 5, w: 0, h: 0 }, frame)).toMatchObject({ x: 0, y: 0 });
    const r = cardRegion({ x: 428, y: 930, w: 0, h: 0 }, frame);
    expect(r.x + r.w).toBe(frame.width);
    expect(r.y + r.h).toBe(frame.height);
    // A region wider than the frame is cut to the frame.
    expect(cardRegion({ x: 0, y: 0, w: 430, h: 50 }, frame)).toMatchObject({ x: 0, w: 430 });
  });
});

describe("card layout", () => {
  it("draws the marker on the same spot of both crops, at the same scale", () => {
    const l = cardLayout(base);
    expect(l.build).not.toBeNull();
    expect(l.design.box.w).toBe(l.build!.box.w);
    expect(l.design.box.h).toBe(l.build!.box.h);
    expect(within(l.design)).toEqual(within(l.build!));
    // Pin at (0.5, 0.3) of the frame: region centred on it → middle of each column.
    expect(within(l.design).x).toBeCloseTo(0.5, 5);
  });

  it("cuts the matching pixels from the design image and the build shot", () => {
    const l = cardLayout(base);
    const k = design.width / frame.width;
    expect(l.design.src).toEqual({ left: Math.floor(l.region.x * k), top: Math.floor(l.region.y * k), width: Math.ceil((l.region.x + l.region.w) * k) - Math.floor(l.region.x * k), height: expect.any(Number) });
    const s = shot.width / frame.width;
    expect(l.build!.src!.left).toBe(Math.floor(l.region.x * s));
    expect(l.build!.src!.width).toBeCloseTo(l.region.w * s, -1);
  });

  it("box issues: the box covers the same share of both columns", () => {
    const l = cardLayout({ ...base, shape: "box", geometry: { x: 0.1, y: 0.2, w: 0.5, h: 0.05 } });
    const d = l.design.marker as Extract<CardMarker, { kind: "box" }>;
    const b = l.build!.marker as Extract<CardMarker, { kind: "box" }>;
    expect(d.kind).toBe("box");
    expect(d.width).toBeCloseTo(b.width, 6);
    expect(d.left - l.design.box.x).toBeCloseTo(b.left - l.build!.box.x, 6);
    expect(d.width / l.scale).toBeCloseTo(0.5 * frame.width, 6);
  });

  it("maps through the shot's saved alignment (build shot offset and zoomed)", () => {
    const aligned = { ...shot, overlay: { dx: 10, dy: -20, scale: 1.1 } };
    const l = cardLayout({ ...base, shot: aligned });
    // The region's top-left in frame px, through the transform, lands on these shot px.
    const fitW = frame.width; // same aspect: fitted build size = frame width
    const expectedLeft = ((l.region.x - 10) / (fitW * 1.1)) * shot.width;
    expect(l.build!.src!.left).toBe(Math.floor(Math.max(0, expectedLeft)));
    expect(within(l.design)).toEqual(within(l.build!));
  });

  it("a build issue is placed through the shot onto the design", () => {
    const g = { x: 0.25, y: 0.5, w: null, h: null };
    const m = markerInFrame({ frame, shot, target: "build", shape: "pin", geometry: g });
    expect(m).toEqual({ x: 0.25 * frame.width, y: 0.5 * frame.height, w: 0, h: 0 });
    const l = cardLayout({ ...base, target: "build", geometry: g });
    expect(within(l.design)).toEqual(within(l.build!));
  });

  it("is at most 1200 px wide and keeps both crops inside it", () => {
    for (const geometry of [base.geometry, { x: 0, y: 0, w: 1, h: 1 }, { x: 0.9, y: 0.95, w: null, h: null }]) {
      const l = cardLayout({ ...base, shape: geometry.w ? "box" : "pin", geometry, design: { width: 4300, height: 9320 } });
      expect(l.width).toBeLessThanOrEqual(CARD_MAX_WIDTH);
      expect(l.build!.box.x + l.build!.box.w).toBeLessThanOrEqual(l.width);
      expect(l.design.box.x).toBeGreaterThanOrEqual(0);
    }
  });

  it("no build shot: design crop only", () => {
    const l = cardLayout({ ...base, shot: null });
    expect(l.build).toBeNull();
    expect(l.design.marker).not.toBeNull();
  });

  it("wraps the caption to the card and cuts it after 4 lines", () => {
    expect(wrapCaption(["aaa bbb ccc"], 7)).toEqual(["aaa bbb", "ccc"]);
    const many = wrapCaption(["word ".repeat(100)], 10);
    expect(many).toHaveLength(4);
    expect(many[3]!.endsWith("…")).toBe(true);
  });
});

describe("card caption and spec", () => {
  const pdp = screens[1]!;
  const cart = screens[2]!;

  it("ID · severity · statuses · screen › element, then Expected", () => {
    const i = issues.find((x) => x.number === 12)!;
    expect(cardCaption(i, pdp, "ios", pdp.buildShots.ios)).toEqual(["SNAG-12 · P2 · iOS open · Android resolved · PDP - DEFAULT › Price", "Expected: Gotham Medium 14/14 · #542338 (Cherry Cocoa)"]);
  });

  it("says when there is no build shot, and names the original of a duplicate", () => {
    const i = issues.find((x) => x.number === 21)!;
    const spec = cardSpec(i, cart, "ios", () => null);
    expect(spec.shotUrl).toBeNull();
    expect(spec.buildLabel).toBeNull();
    expect(spec.input.caption).toContain("No iOS build shot — design only");
    expect(spec.input.caption).toContain("Duplicate of SNAG-20");
  });

  it("uses the platform's current build shot with a label", () => {
    const spec = cardSpec(issues.find((x) => x.number === 12)!, pdp, "ios", () => null);
    expect(spec.shotUrl).toBe(pdp.buildShots.ios!.url);
    expect(spec.buildLabel).toBe("iOS BUILD · ROUND 2");
  });

  it("every caption character can be drawn by the pixel font", () => {
    for (const i of issues) {
      const screen = screens.find((s) => s.key === i.screenKey)!;
      for (const line of cardCaption(i, screen, "ios", null)) expect(pixelNormalize(line), line).not.toContain("?");
    }
  });
});

describe("pixel font", () => {
  it("every glyph is 5×7 of 0/1", () => {
    for (const ch of PIXEL_GLYPHS) {
      const svg = pixelText(ch, 0, 0, 1, "#000");
      expect(svg.length, ch).toBeGreaterThan(0);
    }
    expect(PIXEL_GLYPH_SIZE).toEqual({ cols: 5, rows: 7 });
    for (const ch of "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ·›×—#%&()+,-./:;'\"?!") expect(PIXEL_GLYPHS, ch).toContain(ch);
  });

  it("upper-cases, strips accents and swaps typographic characters", () => {
    expect(pixelNormalize("Café “ok” – é")).toBe('CAFE "OK" - E');
    expect(pixelNormalize("漢")).toBe("?");
  });
});

describe("full-screen files", () => {
  it("one file per tile, markers on the right tile and column", () => {
    const tall = { width: 860, height: 8456 };
    const list = [
      { number: 1, target: "design" as const, shape: "pin" as const, geometry: { x: 0.5, y: 0.01, w: null, h: null }, severity: "P1" as const },
      { number: 2, target: "build" as const, shape: "box" as const, geometry: { x: 0.1, y: 0.9, w: 0.2, h: 0.05 }, severity: "P3" as const },
    ];
    const tiles = screenFileMarkers(tall, { width: 1290, height: 12684 }, list);
    expect(tiles.length).toBeGreaterThan(1);
    expect(tiles[0]!.map((m) => m.number)).toEqual([1]);
    const pin = tiles[0]![0]!.marker as Extract<CardMarker, { kind: "pin" }>;
    expect(pin.cx).toBe(0.5 * COMPARE_COLUMN_WIDTH);
    const last = tiles.findIndex((t) => t.some((m) => m.number === 2));
    expect(last).toBeGreaterThan(0);
    const box = tiles[last]!.find((m) => m.number === 2)!.marker as Extract<CardMarker, { kind: "box" }>;
    expect(box.left).toBeCloseTo(COMPARE_COLUMN_WIDTH + 0.1 * COMPARE_COLUMN_WIDTH, 6);
    expect(screenFileNames("101-3", "ios", tiles.length)[1]).toBe("images/screens/101-3-ios-2.png");
    expect(screenFileNames("101-1", "ios", 1)).toEqual(["images/screens/101-1-ios.png"]);
  });

  it("build issues are skipped when there is no build shot", () => {
    const tiles = screenFileMarkers(design, null, [{ number: 5, target: "build", shape: "pin", geometry: { x: 0.5, y: 0.5, w: null, h: null }, severity: "P2" }]);
    expect(tiles.flat()).toEqual([]);
  });
});
