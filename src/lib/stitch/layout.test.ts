import { describe, expect, it } from "vitest";
import { adjustSeam, maxOverlap, scaledHeight, seamPositions, stitchLayout, tooTall, type StitchGeometry } from "./layout";
import { stitchSchema } from "./types";

const geo = (over: Partial<StitchGeometry> = {}): StitchGeometry => ({
  width: 1000,
  parts: [
    { width: 1000, height: 2000 },
    { width: 1000, height: 2000 },
    { width: 1000, height: 2000 },
  ],
  seams: [{ overlap: 500 }, { overlap: 700 }],
  bands: { top: 100, bottom: 150 },
  keepSticky: true,
  ...over,
});

describe("stitchLayout", () => {
  it("keeps the top band on the first part and the bottom band on the last", () => {
    const { segments, height } = stitchLayout(geo());
    expect(segments).toEqual([
      { part: 0, srcY: 0, height: 1850, dstY: 0 },
      { part: 1, srcY: 600, height: 1250, dstY: 1850 },
      { part: 2, srcY: 800, height: 1200, dstY: 3100 },
    ]);
    expect(height).toBe(4300);
    expect(seamPositions(geo())).toEqual([1850, 3100]);
  });

  it("joins the parts as they are with Keep sticky bars off", () => {
    const { segments, height } = stitchLayout(geo({ keepSticky: false }));
    expect(segments.map((s) => [s.srcY, s.height])).toEqual([
      [0, 2000],
      [500, 1500],
      [700, 1300],
    ]);
    expect(height).toBe(4800);
  });

  it("scales parts to the stitched width", () => {
    expect(scaledHeight({ width: 500, height: 1000 }, 1000)).toBe(2000);
    const g = geo({ parts: [{ width: 1000, height: 2000 }, { width: 500, height: 1000 }, { width: 2000, height: 4000 }] });
    expect(stitchLayout(g).height).toBe(4300);
  });
});

describe("adjustSeam", () => {
  it("moves a seam down (less overlap) and up (more overlap)", () => {
    expect(adjustSeam(geo(), 0, 1).seams[0]!.overlap).toBe(499);
    expect(adjustSeam(geo(), 1, -10).seams[1]!.overlap).toBe(710);
    // The image grows by what the seam moved down.
    expect(stitchLayout(adjustSeam(geo(), 0, 10)).height).toBe(4310);
  });

  it("clamps to 0 and to the largest overlap", () => {
    expect(adjustSeam(geo(), 0, 10_000).seams[0]!.overlap).toBe(0);
    const max = maxOverlap(geo(), 0);
    expect(max).toBe(2000 - 100 - 150 - 1);
    expect(adjustSeam(geo(), 0, -10_000).seams[0]!.overlap).toBe(max);
  });

  it("keeps the other fields (part URLs, auto, confidence)", () => {
    const g = { ...geo(), seams: [{ overlap: 500, auto: 500, confidence: 0.9 }, { overlap: 700, auto: 690, confidence: 0.2 }] };
    expect(adjustSeam(g, 1, 3).seams[1]).toEqual({ overlap: 697, auto: 690, confidence: 0.2 });
  });
});

describe("limits", () => {
  it("flags images taller than 20 000 px", () => {
    expect(tooTall(20_000)).toBe(false);
    expect(tooTall(20_001)).toBe(true);
  });

  const part = { url: "https://x.test/p.png", width: 10, height: 20 };
  const seam = { overlap: 1, auto: 1, confidence: 1 };
  const base = { v: 1 as const, width: 10, bands: { top: 0, bottom: 0 }, keepSticky: true };

  it("validates the stored stitch", () => {
    expect(stitchSchema.safeParse({ ...base, parts: [part, part], seams: [seam] }).success).toBe(true);
    expect(stitchSchema.safeParse({ ...base, parts: [part, part], seams: [] }).success).toBe(false);
    expect(stitchSchema.safeParse({ ...base, parts: [part], seams: [] }).success).toBe(false);
    expect(stitchSchema.safeParse({ ...base, parts: Array(7).fill(part), seams: Array(6).fill(seam) }).success).toBe(false);
    expect(stitchSchema.safeParse({ ...base, parts: [part, part], seams: [{ ...seam, confidence: 2 }] }).success).toBe(false);
  });
});
