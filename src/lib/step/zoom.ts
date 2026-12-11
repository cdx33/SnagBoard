/** Zoom presets (SPEC §6.1). Zoom = display px per frame px; "fit" fits one screen-height, "fit-width" the pane width. */
export const ZOOM_PRESETS = [0.5, 0.75, 1, 1.5, 2] as const;
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;

export type ZoomSetting = "fit" | "fit-width" | number;

export function clampZoom(z: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
}

/** Zoom that fits `frameWidth` into a pane of `paneWidth` with `padding` on both sides. */
export function fitZoom(paneWidth: number, frameWidth: number, padding: number): number {
  return clampZoom(Math.max(1, paneWidth - padding * 2) / frameWidth);
}

/**
 * "Fit screen" (default): the first screen-height of the frame (the device viewport for long screens) fits the
 * pane's width and height, so a phone screen uses the space instead of sitting small in grey. A long screen (B18) fits
 * the width, up to 100 %, and scrolls vertically.
 */
export function fitScreenZoom(
  pane: { width: number; height: number },
  frame: { width: number; height: number },
  viewportHeight: number,
  padding: number,
): number {
  const w = Math.max(1, pane.width - padding * 2) / frame.width;
  if (isLongScreen(frame.height, viewportHeight)) return clampZoom(Math.min(w, 1));
  if (pane.height <= 0) return clampZoom(w);
  const h = Math.max(1, pane.height - padding * 2) / Math.min(frame.height, viewportHeight > 0 ? viewportHeight : frame.height);
  return clampZoom(Math.min(w, h));
}

/** SPEC §6.1: a long screen is taller than 1.5× the device viewport ("Fit screen" then fits the width; Stitch leads). */
export function isLongScreen(frameHeight: number, viewportHeight: number): boolean {
  return viewportHeight > 0 && frameHeight > viewportHeight * 1.5;
}

/** Next preset above (dir 1) or below (dir -1) the current zoom. */
export function stepZoom(current: number, dir: 1 | -1): number {
  const eps = 0.001;
  if (dir === 1) return ZOOM_PRESETS.find((p) => p > current + eps) ?? ZOOM_MAX;
  return [...ZOOM_PRESETS].reverse().find((p) => p < current - eps) ?? ZOOM_MIN;
}

export function zoomLabel(z: number): string {
  return `${Math.round(z * 100)} %`;
}
