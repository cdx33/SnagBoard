import sharp from "sharp";
import { describe, expect, it } from "vitest";
import type { Annotations } from "@shared/package-schema";
import type { ExpectedSpecs } from "@shared/expected-specs";
import { factsLine, platformFactsText, visualFactsSchema } from "@shared/visual-facts";
import { iou, measureFacts, regionColours, sampleAt, type RawImage } from "@/lib/visual-facts/measure";

/** Visual facts (SPEC §9.4) on synthetic images. Frame 400×800 design px; shots are 2× (800×1600). */

const FRAME = { width: 400, height: 800 };
const AT = "2026-12-10T10:00:00.000Z";

async function raw(svg: string, w: number, h: number): Promise<RawImage> {
  const { data, info } = await sharp(Buffer.from(svg)).resize(w, h).flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

/** White page with a #542338 bar at design (100, 200) 200×40 — i.e. image px (200, 400) 400×80 at 2×. */
const PAGE = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1600"><rect width="800" height="1600" fill="#ffffff"/>
<rect x="200" y="400" width="400" height="80" fill="#542338"/></svg>`;

/** Text-like stripes: thin #111111 lines on #F0F0F0 inside the box (ink vs dominant). */
const TEXT = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1600"><rect width="800" height="1600" fill="#F0F0F0"/>
${Array.from({ length: 10 }, (_, i) => `<rect x="${210 + i * 36}" y="410" width="10" height="60" fill="#111111"/>`).join("")}</svg>`;

const textSpecs = (color: string, box = { x: 100, y: 200, w: 200, h: 40 }): ExpectedSpecs => ({
  kind: "text",
  nodeId: "1:2",
  name: "Price",
  box,
  font: { family: "Gotham", style: "Medium", weight: 500, size: 14, lineHeightPx: 14, letterSpacingPx: 0 },
  color,
  colorName: null,
  styleName: null,
});

const annotations: Annotations = {
  screenKey: "1-1",
  frame: FRAME,
  texts: [
    {
      nodeId: "1:2",
      name: "Price",
      text: "£10",
      box: { x: 100, y: 200, w: 200, h: 40 },
      font: { family: "Gotham", style: "Medium", weight: 500, size: 14, lineHeightPx: 14, letterSpacingPx: 0 },
      color: "#542338",
      opacity: 1,
      styleName: null,
      mixed: false,
    },
  ],
  layers: [],
  colors: [],
  fonts: [],
} as unknown as Annotations;

const shot = (overlay: { dx: number; dy: number; scale: number } | null = null, size = { width: 800, height: 1600 }) => ({ id: "shot1", ...size, overlay });

describe("visual facts — pixels", () => {
  it("samples the 3×3 median and finds the dominant colour", async () => {
    const img = await raw(PAGE, 800, 1600);
    expect(sampleAt(img, 400, 440)).toEqual({ r: 0x54, g: 0x23, b: 0x38 });
    const { dominant, ink } = regionColours(img, { x: 200, y: 400, w: 400, h: 80 });
    expect(dominant).toEqual({ r: 0x54, g: 0x23, b: 0x38 });
    expect(ink).toBeNull();
  });

  it("separates ink (text) from the background", async () => {
    const img = await raw(TEXT, 800, 1600);
    const { dominant, ink } = regionColours(img, { x: 200, y: 400, w: 400, h: 80 });
    expect(dominant).toEqual({ r: 0xf0, g: 0xf0, b: 0xf0 });
    expect(ink).toEqual({ r: 0x11, g: 0x11, b: 0x11 });
  });

  it("computes IoU", () => {
    expect(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 10, h: 10 })).toBe(1);
    expect(iou({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 0, w: 10, h: 10 })).toBeCloseTo(1 / 3);
    expect(iou({ x: 0, y: 0, w: 1, h: 1 }, { x: 5, y: 5, w: 1, h: 1 })).toBe(0);
  });
});

describe("visual facts — measureFacts", () => {
  it("a matching colour gives ΔE ≈ 0 and ✓", async () => {
    const img = await raw(PAGE, 800, 1600);
    const f = measureFacts({ img, geometry: { x: 0.5, y: 0.275, w: null, h: null }, shot: shot(), frame: FRAME, expectedSpecs: textSpecs("#542338"), annotations, at: AT });
    expect(f.mapped).toBe(true);
    expect(f.colour.sampled).toBe("#542338");
    expect(f.colour.expected).toBe("#542338");
    expect(f.colour.deltaE).toBe(0);
    expect(f.colour.match).toBe(true);
    expect(f.size).toBeNull();
  });

  it("the element's colour (B16: icon fill) wins over the stored Expected", async () => {
    const img = await raw(PAGE, 800, 1600);
    const f = measureFacts({ img, geometry: { x: 0.5, y: 0.275, w: null, h: null }, shot: shot(), frame: FRAME, expectedSpecs: textSpecs("#000000"), elementColor: "#542338", annotations, at: AT });
    expect(f.colour.expected).toBe("#542338");
    expect(f.colour.match).toBe(true);
  });

  it("a wrong colour gives ✗ with the CIEDE2000 distance", async () => {
    const img = await raw(PAGE, 800, 1600);
    const f = measureFacts({ img, geometry: { x: 0.5, y: 0.275, w: null, h: null }, shot: shot(), frame: FRAME, expectedSpecs: textSpecs("#000000"), annotations, at: AT });
    expect(f.colour.match).toBe(false);
    expect(f.colour.deltaE).toBeGreaterThan(10);
    expect(platformFactsText(f)).toMatch(/^colour #542338 vs expected #000000 · ΔE \d+\.\d ✗$/);
  });

  it("falls back to the annotated text under the mapped point when nothing is stored", async () => {
    const img = await raw(PAGE, 800, 1600);
    const f = measureFacts({ img, geometry: { x: 0.5, y: 0.275, w: null, h: null }, shot: shot(), frame: FRAME, expectedSpecs: null, annotations, at: AT });
    expect(f.colour.expected).toBe("#542338");
    expect(f.colour.match).toBe(true);
  });

  it("compares the ink colour, not the background, for text", async () => {
    const img = await raw(TEXT, 800, 1600);
    const f = measureFacts({
      img,
      geometry: { x: 0.25, y: 0.25, w: 0.5, h: 0.05 },
      shot: shot(),
      frame: FRAME,
      expectedSpecs: textSpecs("#111111"),
      annotations: null,
      at: AT,
    });
    expect(f.colour.dominant).toBe("#F0F0F0");
    expect(f.colour.ink).toBe("#111111");
    expect(f.colour.match).toBe(true);
  });

  it("measures box size and offset vs the element", async () => {
    const img = await raw(PAGE, 800, 1600);
    // Box drawn at design (104, 202) 210×44 → offset +4, +2; size +10, +4.
    const f = measureFacts({
      img,
      geometry: { x: 104 / 400, y: 202 / 800, w: 210 / 400, h: 44 / 800 },
      shot: shot(),
      frame: FRAME,
      expectedSpecs: textSpecs("#542338"),
      annotations,
      at: AT,
    });
    expect(f.size).toEqual({ box: { w: 210, h: 44 }, expected: { w: 200, h: 40 }, dw: 10, dh: 4 });
    expect(f.offset).toEqual({ dx: 4, dy: 2 });
  });

  it("maps through the saved alignment", async () => {
    // The build is shifted down 20 design px: alignment dy = −20 puts it back.
    const img = await raw(PAGE, 800, 1600);
    const f = measureFacts({
      img,
      geometry: { x: 100 / 400, y: 220 / 800, w: 200 / 400, h: 40 / 800 },
      shot: shot({ dx: 0, dy: -20, scale: 1 }),
      frame: FRAME,
      expectedSpecs: textSpecs("#542338"),
      annotations,
      at: AT,
    });
    expect(f.offset).toEqual({ dx: 0, dy: 0 });
    expect(f.size?.dw).toBe(0);
  });

  it("gives no size or offset when the shot can't be mapped (different shape, no alignment)", async () => {
    const img = await raw(PAGE, 800, 1000);
    const f = measureFacts({
      img,
      geometry: { x: 0.25, y: 0.4, w: 0.5, h: 0.08 },
      shot: shot(null, { width: 800, height: 1000 }),
      frame: FRAME,
      expectedSpecs: textSpecs("#542338"),
      annotations,
      at: AT,
    });
    expect(f.mapped).toBe(false);
    expect(f.size).toBeNull();
    expect(f.offset).toBeNull();
    expect(platformFactsText(f)).toContain("not mapped to the design");
  });

  it("validates and formats per platform", async () => {
    const img = await raw(PAGE, 800, 1600);
    const ios = measureFacts({ img, geometry: { x: 0.5, y: 0.275, w: null, h: null }, shot: shot(), frame: FRAME, expectedSpecs: textSpecs("#542338"), annotations, at: AT });
    const facts = visualFactsSchema.parse({ v: 1, ios });
    expect(factsLine(facts)).toBe("iOS · colour #542338 vs expected #542338 · ΔE 0.0 ✓");
    expect(factsLine(null)).toBeNull();
    expect(factsLine({ v: 1 })).toBeNull();
  });
});
