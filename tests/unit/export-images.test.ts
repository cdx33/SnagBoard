import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { compareHeights, renderCompareTile, renderCrop } from "@/server/exports/images";
import { pixelTextSize } from "@/server/exports/pixel-text";

/** Real sharp renders of generated images: sizes, tiling and that the marker/labels are drawn. */

const solid = (width: number, height: number, rgb: [number, number, number]) =>
  sharp({ create: { width, height, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } } }).png().toBuffer();

async function pixel(png: Buffer, x: number, y: number): Promise<[number, number, number]> {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return [data[i]!, data[i + 1]!, data[i + 2]!];
}

describe("renderCrop", () => {
  it("cuts a box with padding and draws the outline in the severity colour", async () => {
    const image = await solid(860, 1864, [255, 255, 255]);
    // Box: x 20%, y 30%, w 50%, h 20% → 172,559 px; 430×373 px; padding 40.
    const png = await renderCrop(image, { x: 0.2, y: 0.3, w: 0.5, h: 0.2 }, "P1", 2);
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(430 + 80);
    expect(meta.height).toBe(Math.round(0.2 * 1864) + 80);
    // The box's left edge (P1 red) sits 40 px in, mid-height.
    const [r, g, b] = await pixel(png, 41, Math.floor(meta.height! / 2));
    expect(r).toBeGreaterThan(200);
    expect(g).toBeLessThan(80);
    expect(b).toBeLessThan(80);
    // Outside the box stays the original image.
    expect(await pixel(png, 5, 5)).toEqual([255, 255, 255]);
  });

  it("draws a pin in the middle of a 600×600 design-px area", async () => {
    const image = await solid(2000, 4000, [255, 255, 255]);
    const png = await renderCrop(image, { x: 0.5, y: 0.5, w: null, h: null }, "P3", 2);
    const meta = await sharp(png).metadata();
    expect(meta.width).toBe(1280);
    expect(meta.height).toBe(1280);
    const [r, g, b] = await pixel(png, 640, 640);
    expect(b).toBeGreaterThan(180); // P3 blue
    expect(r).toBeLessThan(120);
    expect(g).toBeLessThan(160);
  });

  it("limits the output size", async () => {
    const image = await solid(4000, 4000, [255, 255, 255]);
    const png = await renderCrop(image, { x: 0, y: 0, w: 1, h: 1 }, "P2", 2);
    const meta = await sharp(png).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1600);
  });
});

describe("renderCompareTile", () => {
  it("puts the design left and the build shot right, 600 px each", async () => {
    const design = await solid(860, 1864, [255, 0, 0]);
    const build = await solid(1290, 2900, [0, 0, 255]);
    const h = await compareHeights(design, build);
    expect(h).toEqual({ design: 1300, build: 1349 });
    const png = await renderCompareTile(design, build, 1, Math.max(h.design, h.build));
    const meta = await sharp(png).metadata();
    expect([meta.width, meta.height]).toEqual([1200, 1349]);
    expect(await pixel(png, 300, 700)).toEqual([255, 0, 0]);
    expect(await pixel(png, 900, 700)).toEqual([0, 0, 255]);
    // The shorter column is padded (page grey), not stretched.
    expect(await pixel(png, 300, 1340)).toEqual([243, 244, 246]);
  });

  it("slices a long screen into tiles of at most 1600 px", async () => {
    const design = await solid(860, 8456, [10, 200, 10]);
    const { design: total } = await compareHeights(design, null);
    const tiles = Math.ceil(total / 1600);
    expect(tiles).toBe(4);
    const sizes: number[] = [];
    for (let t = 1; t <= tiles; t++) {
      const png = await renderCompareTile(design, null, t, total);
      const meta = await sharp(png).metadata();
      expect(meta.width).toBe(1200);
      sizes.push(meta.height!);
    }
    expect(sizes.slice(0, -1)).toEqual([1600, 1600, 1600]);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(total);
  });

  it("without a build shot the right half is a grey placeholder with a label chip", async () => {
    const design = await solid(860, 1864, [255, 0, 0]);
    const png = await renderCompareTile(design, null, 1, 1300);
    expect(await pixel(png, 900, 700)).toEqual([229, 231, 235]);
    // The "NO BUILD SHOT" chip (dark) is drawn at the top-left of the right half.
    const [r, g, b] = await pixel(png, 610, 10);
    expect(r).toBeLessThan(60);
    expect(g).toBeLessThan(60);
    expect(b).toBeLessThan(70);
  });
});

describe("pixel text", () => {
  it("measures 6 px per character at scale 1", () => {
    expect(pixelTextSize("BUILD", 1)).toEqual({ width: 29, height: 7 });
    expect(pixelTextSize("NO BUILD SHOT", 2).width).toBe((13 * 6 - 1) * 2);
  });
});
