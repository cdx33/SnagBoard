import { clampZoom } from "@/lib/step/zoom";

/** Lightbox maths (SPEC §11.1). Pure. */

/** Phone viewport aspect (height / width) used to fit the first screen-height of long screens. */
export const PHONE_VIEWPORT_ASPECT = 932 / 430;
/** Images taller than this × their width are "long" and fit by their first viewport. */
const LONG_ASPECT = 2.6;

export const LIGHTBOX_PADDING = 16;

export interface PaneImage {
  width: number;
  height: number;
  /** Fit by the whole image (cards) instead of the first viewport. */
  whole?: boolean;
}

/** Index clamped to the list (← → stop at the ends). */
export function clampIndex(i: number, length: number): number {
  if (length <= 0) return 0;
  return Math.min(length - 1, Math.max(0, i));
}

/**
 * Display size of each pane image at zoom `z`. Zoom is relative to the first image's natural width; every pane is
 * shown at that same display width, so design and build line up side by side. 100 % = the first image's pixels.
 */
export function paneSizes(images: readonly PaneImage[], z: number): { width: number; height: number }[] {
  const ref = images[0]?.width ?? 1;
  return images.map((im) => {
    const width = ref * z;
    return { width, height: (im.height / Math.max(1, im.width)) * width };
  });
}

/** Height that has to fit: the first viewport of long screens, else the whole image. */
function fitHeight(im: PaneImage): number {
  if (im.whole || im.height <= im.width * LONG_ASPECT) return im.height;
  return im.width * PHONE_VIEWPORT_ASPECT;
}

/**
 * "Fit": the largest zoom at which every pane's width and its fit height (first viewport for long screens, whole
 * image for cards) fit into a pane of `pane` size with padding. Panes share one zoom.
 */
export function lightboxFit(pane: { width: number; height: number }, images: readonly PaneImage[], padding = LIGHTBOX_PADDING): number {
  if (images.length === 0 || pane.width <= 0) return 1;
  const ref = images[0]!.width;
  const availW = Math.max(1, pane.width - padding * 2);
  const availH = Math.max(1, pane.height - padding * 2);
  let z = Infinity;
  for (const im of images) {
    const scaleToRef = ref / Math.max(1, im.width);
    z = Math.min(z, availW / ref, pane.height > 0 ? availH / (fitHeight(im) * scaleToRef) : Infinity);
  }
  return clampZoom(Number.isFinite(z) ? z : 1);
}

/**
 * Where a pin (frame fractions 0–1) lands in a thumbnail that shows the top of a frame cropped to `thumbAspect`
 * (height / width). Null when the pin is below the cropped part.
 */
export function pinInThumb(pin: { x: number; y: number }, frame: { w: number; h: number }, thumb: { w: number; h: number }): { left: number; top: number } | null {
  if (frame.w <= 0 || frame.h <= 0 || thumb.w <= 0 || thumb.h <= 0) return null;
  const visibleFrameH = Math.min(frame.h, (thumb.h / thumb.w) * frame.w);
  const yPx = pin.y * frame.h;
  if (yPx > visibleFrameH) return null;
  return { left: Math.min(1, Math.max(0, pin.x)), top: yPx / visibleFrameH };
}
