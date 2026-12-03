/**
 * Coordinate helpers for the canvas (B05 pins rely on these).
 * - client px: viewport coordinates (MouseEvent.clientX/Y)
 * - normalised: 0..1 relative to a target image (design or build shot), as stored on issues
 * - frame units: Figma px of the design frame (annotations)
 */

export interface Point {
  x: number;
  y: number;
}

/** Where an image currently sits on screen (e.g. from `getBoundingClientRect()`), already scrolled/zoomed. */
export interface ImageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FrameBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** Client px → normalised. `clamp` keeps the result inside the image (default true). */
export function clientToNormalized(p: Point, rect: ImageRect, clamp = true): Point {
  const x = rect.width > 0 ? (p.x - rect.left) / rect.width : 0;
  const y = rect.height > 0 ? (p.y - rect.top) / rect.height : 0;
  return clamp ? { x: clamp01(x), y: clamp01(y) } : { x, y };
}

/** Normalised → client px. */
export function normalizedToClient(n: Point, rect: ImageRect): Point {
  return { x: rect.left + n.x * rect.width, y: rect.top + n.y * rect.height };
}

/** True when a client point is on the image. */
export function isInside(p: Point, rect: ImageRect): boolean {
  return p.x >= rect.left && p.x <= rect.left + rect.width && p.y >= rect.top && p.y <= rect.top + rect.height;
}

/** Frame-unit box (annotations) → normalised box on the design. */
export function frameToNormalized(box: FrameBox, frame: { width: number; height: number }): FrameBox {
  return { x: box.x / frame.width, y: box.y / frame.height, w: box.w / frame.width, h: box.h / frame.height };
}

/** Normalised point on the design → frame units (e.g. to find text layers under a pin). */
export function normalizedToFrame(n: Point, frame: { width: number; height: number }): Point {
  return { x: n.x * frame.width, y: n.y * frame.height };
}

/**
 * Rect of an image inside a scroll pane, computed without the DOM: the pane's content box starts at
 * `paneLeft/paneTop` (client px), the image is offset by `padding` and the pane is scrolled.
 * `zoom` = display px per frame px; the displayed width is `frameWidth × zoom`.
 */
export function imageRectInPane(input: {
  paneLeft: number;
  paneTop: number;
  scrollLeft: number;
  scrollTop: number;
  padding: number;
  zoom: number;
  frameWidth: number;
  /** Natural aspect height/width of the image being shown. */
  aspect: number;
}): ImageRect {
  const width = input.frameWidth * input.zoom;
  return {
    left: input.paneLeft + input.padding - input.scrollLeft,
    top: input.paneTop + input.padding - input.scrollTop,
    width,
    height: width * input.aspect,
  };
}

/** The scroll position that keeps `anchor` (client px) over the same image point after a zoom change. */
export function scrollForZoomAnchor(input: {
  anchor: Point;
  paneLeft: number;
  paneTop: number;
  scrollLeft: number;
  scrollTop: number;
  padding: number;
  fromZoom: number;
  toZoom: number;
}): { scrollLeft: number; scrollTop: number } {
  const ratio = input.toZoom / input.fromZoom;
  const contentX = input.anchor.x - input.paneLeft + input.scrollLeft - input.padding;
  const contentY = input.anchor.y - input.paneTop + input.scrollTop - input.padding;
  return {
    scrollLeft: Math.max(0, contentX * ratio + input.padding - (input.anchor.x - input.paneLeft)),
    scrollTop: Math.max(0, contentY * ratio + input.padding - (input.anchor.y - input.paneTop)),
  };
}
