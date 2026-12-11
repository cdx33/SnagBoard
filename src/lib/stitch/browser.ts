import { LIMITS } from "@shared/constants";
import { analyzeParts, GRAY_COLUMNS, type GrayImage, type StitchAnalysis } from "./analyze";
import { scaledHeight, stitchLayout, type StitchGeometry } from "./layout";

/** Browser side of stitching (SPEC §6.1 Stitch): decode, grayscale copies, analysis, final render. No server work. */

export interface DecodedPart {
  bitmap: ImageBitmap;
  width: number;
  height: number;
}

export class StitchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StitchError";
  }
}

export async function decodePart(blob: Blob): Promise<DecodedPart> {
  try {
    const bitmap = await createImageBitmap(blob);
    return { bitmap, width: bitmap.width, height: bitmap.height };
  } catch {
    throw new StitchError("One of the files isn't an image we can read.");
  }
}

function context(width: number, height: number, opts?: CanvasRenderingContext2DSettings): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", opts);
  if (!ctx || canvas.width !== width || canvas.height !== height) {
    throw new StitchError("Your browser can't build an image this tall — use fewer screenshots or Chrome.");
  }
  return { canvas, ctx };
}

/**
 * The part scaled to the stitched width, reduced to `GRAY_COLUMNS` columns at full row resolution. Columns are averaged
 * here rather than by the canvas: a canvas downscale can blend neighbouring rows, which moves band edges by a row or two.
 */
export function grayOf(part: DecodedPart, width: number): GrayImage {
  const height = scaledHeight(part, width);
  const { ctx } = context(width, height, { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(part.bitmap, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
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

/** Runs the analysis in a Worker; falls back to the main thread (it is a few ms on these small copies). */
export async function analyze(grays: GrayImage[]): Promise<StitchAnalysis> {
  let worker: Worker | null = null;
  try {
    worker = new Worker(new URL("./stitch.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return analyzeParts(grays);
  }
  const w = worker;
  return new Promise<StitchAnalysis>((resolve) => {
    const fallback = () => {
      w.terminate();
      resolve(analyzeParts(grays));
    };
    const timer = setTimeout(fallback, 10_000);
    w.onmessage = (e: MessageEvent<StitchAnalysis>) => {
      clearTimeout(timer);
      w.terminate();
      resolve(e.data);
    };
    w.onerror = () => {
      clearTimeout(timer);
      fallback();
    };
    w.postMessage(grays);
  });
}

/** Aspect ratios more than 2 % apart: "Screenshot 3 has a different size — scaled to match". */
export function sizeWarnings(parts: readonly { width: number; height: number }[]): string[] {
  const first = parts[0];
  if (!first) return [];
  const ratio = first.width / first.height;
  return parts.flatMap((p, i) =>
    i > 0 && Math.abs(p.width / p.height - ratio) / ratio > 0.02 ? [`Screenshot ${i + 1} has a different size — scaled to match.`] : [],
  );
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Draws the stitched image and encodes it: PNG, else WebP, else JPEG — whichever fits 15 MB first. */
export async function renderStitch(parts: readonly DecodedPart[], g: StitchGeometry): Promise<{ blob: Blob; width: number; height: number }> {
  const { segments, height } = stitchLayout(g);
  if (height > LIMITS.stitchMaxHeight) {
    throw new StitchError(`The stitched image is ${height.toLocaleString("en")} px tall — the limit is ${LIMITS.stitchMaxHeight.toLocaleString("en")} px. Use fewer screenshots.`);
  }
  const { canvas, ctx } = context(g.width, height);
  ctx.imageSmoothingQuality = "high";
  for (const s of segments) {
    const p = parts[s.part]!;
    const k = p.height / scaledHeight(p, g.width);
    ctx.drawImage(p.bitmap, 0, s.srcY * k, p.width, s.height * k, 0, s.dstY, g.width, s.height);
  }
  for (const [type, quality] of [["image/png", undefined], ["image/webp", 0.92], ["image/jpeg", 0.9]] as const) {
    const blob = await toBlob(canvas, type, quality);
    // A browser that can't encode WebP returns PNG: skip it.
    if (blob && blob.type === type && blob.size <= LIMITS.buildShotMaxBytes) return { blob, width: g.width, height };
  }
  throw new StitchError("The stitched image is larger than 15 MB. Use fewer or smaller screenshots.");
}
