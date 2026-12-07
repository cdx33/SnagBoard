import { describe, expect, it } from "vitest";
import {
  IDENTITY,
  designStatusBarHeight,
  fitDesignWidth,
  skipStatusBar,
  buildToFrame,
  buildToFrameWith,
  clampOverlay,
  frameToBuildWith,
  isIdentity,
  nudge,
  overlayContentHeight,
  overlayLabel,
  overlayStyle,
  scaleAboutCentre,
} from "./overlay";

const frame = { width: 430, height: 932 };
const shot = { width: 1290, height: 2796 }; // same shape, 3×

describe("overlay transform", () => {
  it("nudges in design px and clamps to ±2 frames", () => {
    expect(nudge(IDENTITY, 3, 0, frame)).toEqual({ dx: 3, dy: 0, scale: 1 });
    expect(nudge({ dx: 3, dy: 0, scale: 1 }, 0, 10, frame)).toEqual({ dx: 3, dy: 10, scale: 1 });
    expect(nudge(IDENTITY, -5000, 5000, frame)).toEqual({ dx: -860, dy: 1864, scale: 1 });
  });

  it("clamps the scale and rounds offsets", () => {
    expect(clampOverlay({ dx: 1.23456, dy: 0, scale: 9 }, frame)).toEqual({ dx: 1.23, dy: 0, scale: 4 });
    expect(clampOverlay({ dx: 0, dy: 0, scale: 0.01 }, frame).scale).toBe(0.25);
  });

  it("scales about the shot's centre", () => {
    const t = scaleAboutCentre(IDENTITY, 1.1, frame, shot);
    expect(t.scale).toBe(1.1);
    // centre (215, 466) stays put
    const c = buildToFrameWith({ x: 0.5, y: 0.5 }, t, frame, shot);
    expect(c.x).toBeCloseTo(215, 1);
    expect(c.y).toBeCloseTo(466, 1);
  });

  it("maps build ↔ frame both ways", () => {
    const t = { dx: 12, dy: -30, scale: 0.95 };
    const p = { x: 0.3, y: 0.7 };
    const f = buildToFrameWith(p, t, frame, shot);
    expect(f.x).toBeCloseTo(12 + 0.3 * 430 * 0.95, 6);
    expect(f.y).toBeCloseTo(-30 + 0.7 * 932 * 0.95, 6);
    const back = frameToBuildWith(f, t, frame, shot);
    expect(back.x).toBeCloseTo(0.3, 9);
    expect(back.y).toBeCloseTo(0.7, 9);
  });

  it("uses the saved alignment, else the shared width within 15 %, else nothing", () => {
    expect(buildToFrame({ x: 0.5, y: 0.5 }, shot, frame)).toEqual({ x: 215, y: 466 });
    expect(buildToFrame({ x: 0.5, y: 0.5 }, { width: 1290, height: 1000 }, frame)).toBeNull();
    const aligned = buildToFrame({ x: 0, y: 0 }, { width: 1290, height: 1000, overlay: { dx: 5, dy: 6, scale: 1 } }, frame);
    expect(aligned).toEqual({ x: 5, y: 6 });
  });

  it("builds CSS, content height and a label", () => {
    expect(overlayStyle({ dx: 3, dy: 10, scale: 1.02 }, 2)).toEqual({ transform: "translate(6px, 20px) scale(1.02)", transformOrigin: "0 0" });
    expect(overlayContentHeight(frame, shot, { dx: 0, dy: 100, scale: 1 })).toBe(1032);
    expect(overlayContentHeight(frame, shot, IDENTITY)).toBe(932);
    expect(overlayLabel({ dx: 3, dy: -10, scale: 1.015 })).toBe("+3, −10 · 101.5 %");
    expect(isIdentity(IDENTITY)).toBe(true);
    expect(isIdentity(null)).toBe(true);
    expect(isIdentity({ dx: 1, dy: 0, scale: 1 })).toBe(false);
  });
});

describe("Align panel helpers", () => {
  const frame = { width: 430, height: 932 };
  const layer = (name: string, y: number, h: number) => ({ nodeId: name, name, box: { x: 0, y, w: 430, h } });

  it("finds the design's status bar layer at the top, else 0", () => {
    expect(designStatusBarHeight({ layers: [layer("Status Bar", 0, 47)] })).toBe(47);
    expect(designStatusBarHeight({ layers: [layer("status_bar", 0, 44.4)] })).toBe(44);
    expect(designStatusBarHeight({ layers: [layer("Status Bar", 300, 47)] })).toBe(0);
    expect(designStatusBarHeight({ layers: [layer("Header", 0, 47)] })).toBe(0);
    expect(designStatusBarHeight(null)).toBe(0);
  });

  it("skip status bar shifts up by the build's bar minus the design's", () => {
    expect(skipStatusBar({ dx: 3, dy: 10, scale: 1 }, "ios", 0, frame)).toEqual({ dx: 3, dy: -54, scale: 1 });
    expect(skipStatusBar({ dx: 0, dy: 0, scale: 1 }, "android", 0, frame)).toEqual({ dx: 0, dy: -32, scale: 1 });
    expect(skipStatusBar({ dx: 0, dy: 0, scale: 1 }, "ios", 47, frame)).toEqual({ dx: 0, dy: -7, scale: 1 });
  });

  it("fit to design width resets scale and x, keeps y", () => {
    expect(fitDesignWidth({ dx: 12, dy: -20, scale: 1.2 }, frame)).toEqual({ dx: 0, dy: -20, scale: 1 });
  });
});
