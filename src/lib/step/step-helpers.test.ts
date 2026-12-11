import { describe, expect, it } from "vitest";
import type { Annotations } from "@shared/package-schema";
import { aspectDifference, hasAspectWarning } from "./aspect";
import { buildShotPartPath, buildShotPath, parseBuildShotPath } from "./build-shot";
import { specLine, specsOf } from "@shared/expected-specs";
import { countMatches, fontKey } from "./specs";
import { fitScreenZoom, fitZoom, isLongScreen, stepZoom } from "./zoom";

const PROJECT = "0b6a3c5e-3f1d-4b9a-9c1e-2d7f8a6b5c4d";

describe("build shot paths", () => {
  it("builds and parses the storage path", () => {
    const path = buildShotPath(PROJECT, "101-530", "android", "image/jpeg", 1764770400000);
    expect(path).toBe(`projects/${PROJECT}/build/101-530-android-1764770400000.jpg`);
    expect(parseBuildShotPath(path)).toEqual({ projectId: PROJECT, screenKey: "101-530", platform: "android" });
    expect(parseBuildShotPath(buildShotPath(PROJECT, "101-530", "ios", "image/png", 1764770400000))).toMatchObject({ platform: "ios" });
  });

  it("parses a stitched shot's part paths (B18), p1..p6 only", () => {
    const part = buildShotPartPath(PROJECT, "101-530", "ios", "image/png", 1764770400000, 3);
    expect(part).toBe(`projects/${PROJECT}/build/101-530-ios-1764770400000-p3.png`);
    expect(parseBuildShotPath(part)).toEqual({ projectId: PROJECT, screenKey: "101-530", platform: "ios" });
    expect(parseBuildShotPath(`projects/${PROJECT}/build/101-530-ios-1764770400000-p7.png`)).toBeNull();
    expect(parseBuildShotPath(`projects/${PROJECT}/build/101-530-ios-1764770400000-p0.png`)).toBeNull();
  });

  it("rejects other paths", () => {
    expect(parseBuildShotPath(`projects/${PROJECT}/screens/101-530.webp`)).toBeNull();
    expect(parseBuildShotPath(`projects/${PROJECT}/build/101-530-ios-1764770400000.gif`)).toBeNull();
    expect(parseBuildShotPath(`projects/${PROJECT}/build/101-530-1764770400000.png`)).toBeNull();
    expect(parseBuildShotPath(`projects/${PROJECT}/build/101-530-web-1764770400000.png`)).toBeNull();
    expect(parseBuildShotPath(`projects/${PROJECT}/build/../101-530-1764770400000.png`)).toBeNull();
    expect(parseBuildShotPath(`projects/not-a-uuid/build/101-530-1764770400000.png`)).toBeNull();
  });
});

describe("aspect warning (SPEC §6.1: > 15 %)", () => {
  const design = { width: 430, height: 932 };
  it("accepts the same ratio at any size", () => {
    expect(hasAspectWarning(design, { width: 1290, height: 2796 })).toBe(false);
  });
  it("accepts a small difference", () => {
    expect(hasAspectWarning(design, { width: 1179, height: 2556 })).toBe(false);
  });
  it("warns on a cropped or long screenshot", () => {
    expect(hasAspectWarning(design, { width: 1290, height: 2000 })).toBe(true);
    expect(aspectDifference({ width: 430, height: 2000 }, { width: 1290, height: 2796 })).toBeGreaterThan(0.5);
  });
});

describe("zoom", () => {
  it("fits the frame inside the pane padding", () => {
    expect(fitZoom(494, 430, 32)).toBeCloseTo(1);
    expect(fitZoom(279, 430, 32)).toBeCloseTo(0.5);
  });
  it("steps through the presets", () => {
    expect(stepZoom(1, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(0.83, 1)).toBe(1);
    expect(stepZoom(0.83, -1)).toBe(0.75);
  });
});

describe("specs", () => {
  const font = { family: "Gotham", style: "Medium", weight: 500, size: 14, lineHeightPx: 14, letterSpacingPx: 1 };
  const annotations: Annotations = {
    screenKey: "101-530",
    frame: { width: 430, height: 932 },
    texts: [
      { nodeId: "1", name: "Price", text: "£10", box: { x: 0, y: 0, w: 10, h: 10 }, font, color: "#3D3935", opacity: 1, styleName: null, mixed: false },
      { nodeId: "2", name: "Title", text: "Hi", box: { x: 0, y: 0, w: 10, h: 10 }, font: { ...font, size: 20 }, color: "#C5587A", opacity: 1, styleName: null, mixed: false },
    ],
    layers: [],
    colors: [
      { hex: "#3D3935", name: "Charcoal", uses: 3, kinds: ["text"] },
      { hex: "#FFFFFF", name: null, uses: 1, kinds: ["fill"] },
    ],
    fonts: [{ ...font, name: null, uses: 1 }],
  };

  it("formats the spec line like the spec", () => {
    const at = (index: number) => specLine(specsOf(annotations, { kind: "text", index, box: annotations.texts[index]!.box }));
    expect(at(0)).toBe("Gotham Medium 14/14 · ls 1 · #3D3935 (Charcoal)");
    expect(at(1)).toBe("Gotham Medium 20/14 · ls 1 · #C5587A");
  });

  it("matches text boxes to a font or colour row", () => {
    expect(countMatches(annotations, { kind: "font", key: fontKey(font) })).toBe(1);
    expect(countMatches(annotations, { kind: "color", hex: "#C5587A" })).toBe(1);
    expect(countMatches(annotations, { kind: "color", hex: "#FFFFFF" })).toBe(0);
    expect(countMatches(annotations, null)).toBe(0);
  });
});

describe("fit screen zoom", () => {
  it("fits one screen-height in the pane's width and height", () => {
    // Tall pane: width wins.
    expect(fitScreenZoom({ width: 494, height: 2000 }, { width: 430, height: 932 }, 932, 32)).toBeCloseTo(1);
    // Short pane: height wins.
    expect(fitScreenZoom({ width: 2000, height: 530 }, { width: 430, height: 932 }, 932, 32)).toBeCloseTo(0.5);
    // Slightly taller screen: only the device viewport has to fit.
    expect(fitScreenZoom({ width: 2000, height: 530 }, { width: 430, height: 1300 }, 932, 32)).toBeCloseTo(0.5);
    // Long screen (> 1.5× the viewport, B18): fit width, scroll vertically.
    expect(fitScreenZoom({ width: 494, height: 530 }, { width: 430, height: 3000 }, 932, 32)).toBeCloseTo(1);
    expect(fitScreenZoom({ width: 300, height: 530 }, { width: 430, height: 3000 }, 932, 32)).toBeCloseTo(236 / 430);
    // … up to 100 % (a wide pane or Overlay doesn't blow the phone up).
    expect(fitScreenZoom({ width: 1000, height: 530 }, { width: 430, height: 3000 }, 932, 32)).toBe(1);
    expect(isLongScreen(1398, 932)).toBe(false);
    expect(isLongScreen(1399, 932)).toBe(true);
    // Small phone in a big pane: scales up (no tiny phone in grey).
    expect(fitScreenZoom({ width: 1000, height: 1000 }, { width: 375, height: 667 }, 667, 32)).toBeCloseTo(936 / 667);
  });
});
