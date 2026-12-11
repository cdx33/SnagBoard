import { describe, expect, it } from "vitest";
import { analyzeParts, detectBands, findOverlap, GRAY_COLUMNS, shrinkRows, type GrayImage } from "./analyze";
import { stitchLayout } from "./layout";

/** Deterministic PRNG. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** A textured "page": blocks of gray with noisy text-like rows. */
function page(height: number, seed = 1, width = GRAY_COLUMNS): GrayImage {
  const rand = rng(seed);
  const data = new Uint8Array(width * height);
  let base = 200;
  for (let y = 0; y < height; y++) {
    if (y % 37 === 0) base = 60 + Math.floor(rand() * 180);
    const textRow = y % 9 < 4;
    for (let x = 0; x < width; x++) {
      const ink = textRow && rand() < 0.35 ? -90 : 0;
      data[y * width + x] = Math.max(0, Math.min(255, base + ink + Math.floor(rand() * 10)));
    }
  }
  return { width, height, data };
}

function flat(height: number, value = 240, width = GRAY_COLUMNS): GrayImage {
  return { width, height, data: new Uint8Array(width * height).fill(value) };
}

function rows(img: GrayImage, from: number, to: number): GrayImage {
  return { width: img.width, height: to - from, data: img.data.slice(from * img.width, to * img.width) };
}

function stack(...parts: GrayImage[]): GrayImage {
  const width = parts[0]!.width;
  const height = parts.reduce((s, p) => s + p.height, 0);
  const data = new Uint8Array(width * height);
  let y = 0;
  for (const p of parts) {
    data.set(p.data, y * width);
    y += p.height;
  }
  return { width, height, data };
}

/** Screenshots of `content` at scroll positions `ys`, each `viewport` rows, with a status bar and a tab bar drawn over it. */
function screenshots(content: GrayImage, ys: number[], viewport: number, bars?: { top: GrayImage; bottom: GrayImage; clock?: boolean }) {
  return ys.map((y, i) => {
    if (!bars) return rows(content, y, y + viewport);
    const inner = viewport - bars.top.height - bars.bottom.height;
    const top = { ...bars.top, data: bars.top.data.slice() };
    // A clock that changed between shots: a few pixels of the status bar differ.
    if (bars.clock) for (let x = 40; x < 44; x++) for (let r = 10; r < 20; r++) top.data[r * top.width + x] = (i * 70) % 255;
    return stack(top, rows(content, y, y + inner), bars.bottom);
  });
}

describe("detectBands", () => {
  it("finds a status bar and a tab bar that are identical in every part (a changed clock doesn't cut them)", () => {
    const content = page(3000, 3);
    const top = page(54, 77);
    const bottom = page(90, 78);
    const shots = screenshots(content, [0, 500, 1000], 932, { top, bottom, clock: true });
    expect(detectBands(shots)).toEqual({ top: 54, bottom: 90 });
  });

  it("finds nothing without bars", () => {
    const content = page(3000, 4);
    expect(detectBands(screenshots(content, [0, 600], 932))).toEqual({ top: 0, bottom: 0 });
  });
});

describe("findOverlap", () => {
  it("finds the exact overlap of two plain screenshots", () => {
    const content = page(2000, 5);
    const [a, b] = screenshots(content, [0, 600], 932);
    // b starts 600 rows lower: 332 rows repeat.
    const r = findOverlap(a!, b!, { top: 0, bottom: 0 });
    expect(r.overlap).toBe(332);
    expect(r.confidence).toBeGreaterThan(0.5);
  });

  it("finds overlaps between content areas when bars are cut", () => {
    const content = page(4000, 6);
    const top = page(54, 70);
    const bottom = page(90, 71);
    const ys = [0, 520, 1100, 1650];
    const shots = screenshots(content, ys, 932, { top, bottom });
    const inner = 932 - 54 - 90;
    const result = analyzeParts(shots);
    expect(result.bands).toEqual({ top: 54, bottom: 90 });
    result.sticky.forEach((s, i) => {
      expect(s.overlap).toBe(inner - (ys[i + 1]! - ys[i]!));
      expect(s.confidence).toBeGreaterThan(0.5);
    });
  });

  it("stitches back to the original content height", () => {
    const content = page(2400, 8);
    const top = page(54, 80);
    const bottom = page(90, 81);
    const ys = [0, 700, 1400];
    const shots = screenshots(content, ys, 932, { top, bottom });
    const a = analyzeParts(shots);
    const layout = stitchLayout({
      width: GRAY_COLUMNS,
      parts: shots.map((s) => ({ width: s.width, height: s.height })),
      seams: a.sticky,
      bands: a.bands,
      keepSticky: true,
    });
    // status bar + content from 0 to the last shot's bottom + tab bar.
    const inner = 932 - 54 - 90;
    expect(layout.height).toBe(54 + ys[2]! + inner + 90);
  });

  it("flags a flat overlap as low confidence", () => {
    const shots = [flat(932), flat(932)];
    expect(findOverlap(shots[0]!, shots[1]!, { top: 0, bottom: 0 }).confidence).toBeLessThan(0.5);
  });

  it("reports 0 px and confidence 0 when the screenshots don't overlap", () => {
    const a = page(932, 20);
    const b = page(932, 21);
    expect(findOverlap(a, b, { top: 0, bottom: 0 })).toEqual({ overlap: 0, confidence: 0 });
  });

  it("only searches the bottom 60 % of the upper part", () => {
    const content = page(2000, 9);
    // 900 rows of overlap (97 %) is outside the window: no match.
    const [a, b] = screenshots(content, [0, 32], 932);
    expect(findOverlap(a!, b!, { top: 0, bottom: 0 }).overlap).toBeLessThanOrEqual(Math.floor(932 * 0.6));
  });

  it("joins as-is (no bands) when Keep sticky bars is off", () => {
    const content = page(3000, 10);
    const shots = screenshots(content, [0, 640], 932);
    const a = analyzeParts(shots);
    expect(a.bands).toEqual({ top: 0, bottom: 0 });
    expect(a.plain[0]).toEqual(a.sticky[0]);
    expect(a.plain[0]!.overlap).toBe(292);
  });
});

describe("shrinkRows", () => {
  it("averages rows", () => {
    const img: GrayImage = { width: 1, height: 4, data: Uint8Array.from([0, 10, 20, 30]) };
    expect(Array.from(shrinkRows(img, 2).data)).toEqual([5, 25]);
  });
});
