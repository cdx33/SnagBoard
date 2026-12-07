import { describe, expect, it } from "vitest";
import { deltaE2000, hexDeltaE, hexToRgb, isColorMatch, rgbToHex, rgbToLab } from "./color";

describe("hex ↔ rgb", () => {
  it("parses 6- and 3-digit hex with or without #", () => {
    expect(hexToRgb("#542338")).toEqual({ r: 0x54, g: 0x23, b: 0x38 });
    expect(hexToRgb("fff")).toEqual({ r: 255, g: 255, b: 255 });
    expect(hexToRgb("nope")).toBeNull();
  });
  it("formats uppercase #RRGGBB and clamps", () => {
    expect(rgbToHex({ r: 84, g: 35, b: 56 })).toBe("#542338");
    expect(rgbToHex({ r: 300, g: -4, b: 15.6 })).toBe("#FF0010");
  });
});

describe("sRGB → Lab (D65)", () => {
  it("maps white and black to L 100 / 0", () => {
    const w = rgbToLab({ r: 255, g: 255, b: 255 });
    expect(w.L).toBeCloseTo(100, 2);
    expect(w.a).toBeCloseTo(0, 2);
    expect(w.b).toBeCloseTo(0, 2);
    expect(rgbToLab({ r: 0, g: 0, b: 0 }).L).toBeCloseTo(0, 5);
  });
  it("matches a known value for pure red", () => {
    const red = rgbToLab({ r: 255, g: 0, b: 0 });
    expect(red.L).toBeCloseTo(53.24, 1);
    expect(red.a).toBeCloseTo(80.09, 1);
    expect(red.b).toBeCloseTo(67.2, 1);
  });
});

describe("CIEDE2000", () => {
  // Sharma, Wu & Dalal (2005) test data, pairs 1, 2, 7, 17, 25 and 33.
  const pairs: [number, number, number, number, number, number, number][] = [
    [50, 2.6772, -79.7751, 50, 0, -82.7485, 2.0425],
    [50, 3.1571, -77.2803, 50, 0, -82.7485, 2.8615],
    [50, 0, 0, 50, -1, 2, 2.3669],
    [50, 2.5, 0, 73, 25, -18, 27.1492],
    [60.2574, -34.0099, 36.2677, 60.4626, -34.1751, 39.4387, 1.2644],
    [2.0776, 0.0795, -1.135, 0.9033, -0.0636, -0.5514, 0.9082],
  ];
  it.each(pairs)("Lab(%f, %f, %f) vs Lab(%f, %f, %f) → %f", (L1, a1, b1, L2, a2, b2, want) => {
    expect(deltaE2000({ L: L1, a: a1, b: b1 }, { L: L2, a: a2, b: b2 })).toBeCloseTo(want, 4);
    expect(deltaE2000({ L: L2, a: a2, b: b2 }, { L: L1, a: a1, b: b1 })).toBeCloseTo(want, 4);
  });

  it("is 0 for the same colour and matches within the threshold", () => {
    expect(hexDeltaE("#542338", "#542338")).toBe(0);
    const close = hexDeltaE("#542338", "#552339")!;
    expect(isColorMatch(close)).toBe(true);
    const far = hexDeltaE("#542338", "#000000")!;
    expect(isColorMatch(far)).toBe(false);
    expect(isColorMatch(3)).toBe(true);
    expect(isColorMatch(3.01)).toBe(false);
    expect(hexDeltaE("#542338", "zz")).toBeNull();
  });
});
