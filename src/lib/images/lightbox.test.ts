import { describe, expect, it } from "vitest";
import { clampIndex, lightboxFit, paneSizes, pinInThumb, PHONE_VIEWPORT_ASPECT } from "./lightbox";
import { parseThumbSizes, THUMB_PX } from "./sizes";

describe("clampIndex", () => {
  it("stops at the ends", () => {
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(5, 3)).toBe(2);
    expect(clampIndex(1, 3)).toBe(1);
    expect(clampIndex(0, 0)).toBe(0);
  });
});

describe("paneSizes", () => {
  it("shows every pane at the first image's width × zoom", () => {
    expect(paneSizes([{ width: 860, height: 1864 }, { width: 1290, height: 2796 }], 0.5)).toEqual([
      { width: 430, height: 932 },
      { width: 430, height: (2796 / 1290) * 430 },
    ]);
  });
});

describe("lightboxFit", () => {
  it("fits a phone screen by height, a long screen by its first viewport, a card whole", () => {
    const pane = { width: 1000, height: 832 };
    expect(lightboxFit(pane, [{ width: 860, height: 1864 }], 16)).toBeCloseTo(800 / 1864);
    expect(lightboxFit(pane, [{ width: 860, height: 8456 }], 16)).toBeCloseTo(800 / (860 * PHONE_VIEWPORT_ASPECT));
    expect(lightboxFit(pane, [{ width: 860, height: 8456, whole: true }], 16)).toBeCloseTo(0.1);
  });
  it("uses the tightest pane when side by side", () => {
    const z = lightboxFit({ width: 500, height: 2000 }, [{ width: 860, height: 1864 }, { width: 1290, height: 2796 }], 0);
    expect(z).toBeCloseTo(500 / 860);
  });
});

describe("pinInThumb", () => {
  it("places a pin inside the top-cropped thumb, or nowhere when it is below", () => {
    const frame = { w: 430, h: 4000 };
    const thumb = { w: 240, h: 480 };
    expect(pinInThumb({ x: 0.5, y: 0.1 }, frame, thumb)).toEqual({ left: 0.5, top: 400 / 860 });
    expect(pinInThumb({ x: 0.5, y: 0.5 }, frame, thumb)).toBeNull();
    expect(pinInThumb({ x: 0.2, y: 0.5 }, { w: 430, h: 932 }, { w: 240, h: 600 })).toEqual({ left: 0.2, top: 0.5 });
  });
});

describe("thumbnail sizes", () => {
  it("parses the stored map leniently", () => {
    expect(parseThumbSizes(JSON.stringify({ wizard: "l", features: "x", other: "s" }))).toEqual({ wizard: "l" });
    expect(parseThumbSizes("not json")).toEqual({});
    expect(parseThumbSizes(null)).toEqual({});
    expect(THUMB_PX.wizard.l).toBeGreaterThan(THUMB_PX.wizard.s);
  });
});
