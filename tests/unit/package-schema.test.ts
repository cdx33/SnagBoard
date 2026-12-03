import { describe, expect, it } from "vitest";
import { annotationsSchema, manifestSchema, WRONG_VERSION_MESSAGE } from "@shared/package-schema";
import { validManifest } from "./fixtures";

function messages(input: unknown): string[] {
  const r = manifestSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
}

describe("manifest schema", () => {
  it("accepts a valid manifest", () => {
    const r = manifestSchema.safeParse(validManifest());
    expect(r.success).toBe(true);
  });

  it("fills defaults for optional arrays", () => {
    const m: Record<string, unknown> = { ...validManifest() };
    delete m.variantGroups;
    delete m.duplicateGroups;
    delete m.excluded;
    delete m.warnings;
    const r = manifestSchema.safeParse(m);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.variantGroups).toEqual([]);
  });

  it("rejects another format/version with the packager-version message only", () => {
    expect(messages({ ...validManifest(), version: 2 })).toEqual([WRONG_VERSION_MESSAGE]);
    expect(messages({ ...validManifest(), format: "other" })).toEqual([WRONG_VERSION_MESSAGE]);
    expect(messages(null)).toEqual([WRONG_VERSION_MESSAGE]);
  });

  it("rejects a screen with an unknown category", () => {
    const m = validManifest();
    m.screens[0]!.categoryKey = "nope";
    expect(messages(m)).toContain('Screen "101-1" refers to unknown category "nope"');
  });

  it("rejects a screen in two variant groups", () => {
    const m = validManifest();
    m.variantGroups.push({ key: "v2", phoneKey: "101-1", fullKey: "101-3", similarity: 0.9, reason: "x" });
    expect(messages(m)).toContain('Screen "101-3" is in more than one variant group');
  });

  it("rejects variant/duplicate groups that point to unknown screens", () => {
    const m = validManifest();
    m.variantGroups[0]!.fullKey = "999-9";
    m.duplicateGroups.push({ key: "d1", screenKeys: ["101-1", "888-8"], reason: "same" });
    const msgs = messages(m);
    expect(msgs).toContain('Variant group "v1" refers to unknown screen "999-9"');
    expect(msgs).toContain('Duplicate group "d1" refers to unknown screen "888-8"');
  });

  it("rejects an image whose width does not match frame width × scale", () => {
    const m = validManifest();
    m.screens[1]!.image.width = 500;
    expect(messages(m).some((s) => s.includes("does not match frame width"))).toBe(true);
  });

  it("allows ±1 % rounding on the image scale", () => {
    const m = validManifest();
    m.screens[1]!.image.width = 866; // 430 × 2 = 860; +0.7 %
    expect(manifestSchema.safeParse(m).success).toBe(true);
  });

  it("rejects duplicate and instance-style screen keys", () => {
    const m = validManifest();
    m.screens[1]!.key = "101-1";
    m.screens[1]!.figmaNodeId = "101:1";
    expect(messages(m)).toContain('Duplicate screen key "101-1"');

    const n = validManifest();
    n.screens[0]!.key = "I1:2;3:4";
    expect(manifestSchema.safeParse(n).success).toBe(false);
  });

  it("rejects missing required fields", () => {
    const m: Record<string, unknown> = { ...validManifest() };
    delete m.device;
    expect(manifestSchema.safeParse(m).success).toBe(false);
  });
});

describe("annotations schema", () => {
  it("accepts the documented example shape", () => {
    const r = annotationsSchema.safeParse({
      screenKey: "101-530",
      frame: { width: 430, height: 4228 },
      texts: [
        {
          nodeId: "I111:60075;101:551",
          name: "Product Title",
          text: "SECOND SKIN NATURAL GLOW FOUNDATION",
          box: { x: 25, y: 659, w: 380, h: 56 },
          font: { family: "Gotham", style: "Medium", weight: 500, size: 14, lineHeightPx: 14, letterSpacingPx: 1, textCase: "UPPER" },
          color: "#542338",
          opacity: 1,
          styleName: "Font Group/Fonts/Bold",
          mixed: false,
        },
      ],
      layers: [{ nodeId: "101:536", name: "image-VGallery", box: { x: 0, y: 65, w: 430, h: 500 } }],
      colors: [{ hex: "#C5587A", name: "Raspberry", uses: 12, kinds: ["text", "fill", "stroke"] }],
      fonts: [{ family: "Gotham", style: "Medium", weight: 500, size: 14, lineHeightPx: 14, letterSpacingPx: 1, name: "Font Group/Fonts/Bold", uses: 9 }],
    });
    expect(r.success).toBe(true);
  });

  it("rejects lowercase hex colours", () => {
    const r = annotationsSchema.safeParse({
      screenKey: "1-1",
      frame: { width: 1, height: 1 },
      texts: [],
      layers: [],
      colors: [{ hex: "#c5587a", uses: 1, kinds: ["fill"] }],
      fonts: [],
    });
    expect(r.success).toBe(false);
  });
});
