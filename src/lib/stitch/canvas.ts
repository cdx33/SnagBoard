import { StitchError } from "./errors";

/** A 2D canvas in a page (`<canvas>`) or in a worker (`OffscreenCanvas`); the stitch code draws on either. */
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type AnyContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const TOO_BIG = "Your browser can't build an image this size — use fewer or smaller screenshots, or try Chrome.";

/**
 * A canvas of exactly this size, with an sRGB 2D context (a Display P3 or 16-bit image drawn onto it is converted by the
 * browser). Throws when the browser refuses the size (iOS Safari caps the area; a failed allocation gives a 0 × 0 canvas).
 */
export function createCanvas(width: number, height: number, opts?: { readback?: boolean }): { canvas: AnyCanvas; ctx: AnyContext } {
  const settings: CanvasRenderingContext2DSettings = { colorSpace: "srgb", ...(opts?.readback ? { willReadFrequently: true } : {}) };
  let canvas: AnyCanvas;
  if (typeof document !== "undefined") {
    canvas = document.createElement("canvas");
  } else if (typeof OffscreenCanvas !== "undefined") {
    canvas = new OffscreenCanvas(1, 1);
  } else {
    throw new StitchError("This browser can't draw images here.");
  }
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", settings) as AnyContext | null;
  if (!ctx || canvas.width !== width || canvas.height !== height) throw new StitchError(TOO_BIG);
  return { canvas, ctx };
}

/** Frees a canvas's pixels now (Safari keeps big backing stores until the canvas is collected otherwise). */
export function releaseCanvas(canvas: AnyCanvas): void {
  canvas.width = 0;
  canvas.height = 0;
}

export function canvasToBlob(canvas: AnyCanvas, type: string, quality?: number): Promise<Blob | null> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type, quality }).catch(() => null);
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}
