import { createCanvas, releaseCanvas, type AnyCanvas } from "./canvas";
import { describeError, StitchDecodeError, type DecodeAttempt } from "./errors";
import { ACCEPTED_MIME, describeImage, sniffImage, SNIFF_BYTES, unsupportedMessage, type ImageSniff } from "./image-sniff";

/**
 * Decoding one screenshot (B18.2), from the original File / Blob in the browser. Every decoder works on the same bytes, and the
 * result is always drawn once onto an sRGB canvas, so a Display P3 or 16-bit image is converted by the browser the same way for
 * the analysis and for the final render.
 *
 * Order: `createImageBitmap(blob)`, then (in a page, not in a worker) an `<img>` — the pipeline the tray thumbnail uses, which
 * decodes whatever the browser can show. Every failed attempt keeps the browser's own error for the log.
 */

export interface DecodedImage {
  /** The pixels, in sRGB, at the image's natural size. */
  canvas: AnyCanvas;
  width: number;
  height: number;
  /** Frees the canvas. */
  dispose: () => void;
}

export interface DecodeTarget {
  /** Shown in errors: "Screenshot 2 (IMG_0002.png)" or the bare file name. */
  label: string;
  /** 0-based tray position; left out for a single upload. */
  index?: number;
  /** The file name, for the log. */
  name: string;
}

/** Reads the start of a file and says what it is. */
export async function sniffBlob(blob: Blob): Promise<ImageSniff> {
  return sniffImage(new Uint8Array(await blob.slice(0, SNIFF_BYTES).arrayBuffer()));
}

function reasonFor(sniff: ImageSniff, attempts: readonly DecodeAttempt[]): string {
  const canvasLimit = attempts.some((a) => /build an image this size|out of memory|allocat/i.test(`${a.name} ${a.message}`));
  if (canvasLimit) return `it is too large for your browser to draw${sniff.width && sniff.height ? ` (${sniff.width} × ${sniff.height} px)` : ""}. Try a smaller screenshot.`;
  return `your browser couldn't decode this ${describeImage(sniff)}; it may be damaged or cut off. Export it again as PNG or JPEG.`;
}

async function viaBitmap(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  const bitmap = await createImageBitmap(blob);
  return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
}

async function viaImage(blob: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof document === "undefined" || typeof Image === "undefined") throw new Error("No <img> in this context.");
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    img.src = url;
    if (typeof img.decode === "function") {
      await img.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("The image failed to load."));
      });
    }
    // Some browsers resolve `decode()` for an image with no size: treat it as a failure.
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("The image has no size.");
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}

const METHODS = [
  { method: "createImageBitmap", run: viaBitmap },
  { method: "img.decode", run: viaImage },
] as const;

/**
 * Decodes `blob` to an sRGB canvas. Throws `StitchDecodeError` (message names the file and the reason; the underlying browser
 * errors go to `console.error` as "[stitch] decode failed") when no method works, or when the file is not a PNG / JPEG / WebP.
 */
export async function decodeImage(blob: Blob, target: DecodeTarget): Promise<DecodedImage> {
  const sniff = await sniffBlob(blob);
  const failure = (attempts: DecodeAttempt[]) => ({
    ...(target.index === undefined ? {} : { index: target.index }),
    name: target.name,
    type: blob.type,
    size: blob.size,
    looksLike: describeImage(sniff),
    attempts,
  });
  const unsupported = unsupportedMessage(target.label, sniff);
  if (unsupported) throw new StitchDecodeError(unsupported, failure([]));

  // A wrong or empty `type` (some drops and pastes) can stop a decoder; the content says what it is.
  const mime = ACCEPTED_MIME[sniff.kind]!;
  const typed = blob.type === mime ? blob : new Blob([blob], { type: mime });

  const attempts: DecodeAttempt[] = [];
  for (const { method, run } of METHODS) {
    let decoded: Awaited<ReturnType<typeof run>> | null = null;
    try {
      decoded = await run(typed);
      const { canvas, ctx } = createCanvas(decoded.width, decoded.height);
      try {
        ctx.drawImage(decoded.source, 0, 0);
      } catch (e) {
        releaseCanvas(canvas);
        throw e;
      }
      if (attempts.length) console.warn("[stitch] decoded with a fallback", { ...failure(attempts), method });
      return { canvas, width: decoded.width, height: decoded.height, dispose: () => releaseCanvas(canvas) };
    } catch (e) {
      attempts.push({ method, ...describeError(e) });
    } finally {
      decoded?.close();
    }
  }
  const info = failure(attempts);
  console.error("[stitch] decode failed", info, sniff);
  throw new StitchDecodeError(`${target.label} couldn't be read: ${reasonFor(sniff, attempts)}`, info);
}
