import { LIMITS } from "@shared/constants";
import { GRAY_COLUMNS, type GrayImage } from "./analyze";
import { canvasToBlob, createCanvas, releaseCanvas } from "./canvas";
import { decodeImage, type DecodedImage, type DecodeTarget } from "./decode";
import { StitchError } from "./errors";
import { scaledHeight, stitchLayout, type StitchGeometry } from "./layout";

/**
 * The heavy part of stitching (SPEC §6.1 Stitch): decode every screenshot, grayscale copies for the analysis, and the final
 * render. Environment-neutral — it runs in a Worker where the browser supports it (`stitch.worker.ts`) and on the main thread
 * otherwise (`browser.ts`), with the same code and so the same pixels. Parts are decoded one at a time, and again at render
 * time, so only one decoded screenshot is in memory at once.
 */

export interface PartInput {
  blob: Blob;
  target: DecodeTarget;
}

export type Decoder = (blob: Blob, target: DecodeTarget) => Promise<DecodedImage>;

export interface Prepared {
  /** The stitched width: the first part's. */
  width: number;
  parts: { width: number; height: number }[];
  grays: GrayImage[];
}

/**
 * The part scaled to the stitched width, reduced to `GRAY_COLUMNS` columns at full row resolution. Columns are averaged
 * here rather than by the canvas: a canvas downscale can blend neighbouring rows, which moves band edges by a row or two.
 */
export function grayOf(image: Pick<DecodedImage, "canvas" | "width" | "height">, width: number): GrayImage {
  const height = scaledHeight(image, width);
  const { canvas, ctx } = createCanvas(width, height, { readback: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image.canvas, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  releaseCanvas(canvas);
  const data = new Uint8Array(GRAY_COLUMNS * height);
  const bin = new Float64Array(GRAY_COLUMNS);
  const count = new Uint32Array(GRAY_COLUMNS);
  for (let x = 0; x < width; x++) count[Math.min(GRAY_COLUMNS - 1, Math.floor((x * GRAY_COLUMNS) / width))]!++;
  for (let y = 0; y < height; y++) {
    bin.fill(0);
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const i = row + x * 4;
      bin[Math.min(GRAY_COLUMNS - 1, Math.floor((x * GRAY_COLUMNS) / width))]! += 0.299 * rgba[i]! + 0.587 * rgba[i + 1]! + 0.114 * rgba[i + 2]!;
    }
    for (let c = 0; c < GRAY_COLUMNS; c++) data[y * GRAY_COLUMNS + c] = Math.round(bin[c]! / Math.max(1, count[c]!));
  }
  return { width: GRAY_COLUMNS, height, data };
}

/** Decodes the parts in order; returns their sizes and grayscale copies (all scaled to the first part's width). */
export async function prepareParts(inputs: readonly PartInput[], decode: Decoder = decodeImage): Promise<Prepared> {
  const parts: Prepared["parts"] = [];
  const grays: GrayImage[] = [];
  let width = 0;
  for (const input of inputs) {
    const image = await decode(input.blob, input.target);
    try {
      if (!width) width = image.width;
      parts.push({ width: image.width, height: image.height });
      grays.push(grayOf(image, width));
    } finally {
      image.dispose();
    }
  }
  return { width, parts, grays };
}

export interface RenderResult {
  blob: Blob;
  width: number;
  height: number;
}

/** Draws the stitched image and encodes it: PNG, else WebP, else JPEG — whichever fits 15 MB first. */
export async function renderParts(inputs: readonly PartInput[], g: StitchGeometry, decode: Decoder = decodeImage): Promise<RenderResult> {
  const { segments, height } = stitchLayout(g);
  if (height > LIMITS.stitchMaxHeight) {
    throw new StitchError(`The stitched image is ${height.toLocaleString("en")} px tall — the limit is ${LIMITS.stitchMaxHeight.toLocaleString("en")} px. Use fewer screenshots.`);
  }
  const { canvas, ctx } = createCanvas(g.width, height);
  try {
    ctx.imageSmoothingQuality = "high";
    for (const [i, input] of inputs.entries()) {
      const mine = segments.filter((s) => s.part === i);
      if (!mine.length) continue;
      const image = await decode(input.blob, input.target);
      try {
        const k = image.height / scaledHeight(image, g.width);
        for (const s of mine) ctx.drawImage(image.canvas, 0, s.srcY * k, image.width, s.height * k, 0, s.dstY, g.width, s.height);
      } finally {
        image.dispose();
      }
    }
    for (const [type, quality] of [["image/png", undefined], ["image/webp", 0.92], ["image/jpeg", 0.9]] as const) {
      const blob = await canvasToBlob(canvas, type, quality);
      // A browser that can't encode WebP returns PNG: skip it.
      if (blob && blob.type === type && blob.size <= LIMITS.buildShotMaxBytes) return { blob, width: g.width, height };
    }
  } finally {
    releaseCanvas(canvas);
  }
  throw new StitchError("The stitched image is larger than 15 MB. Use fewer or smaller screenshots.");
}
