/** Zoom presets (SPEC §6.1). Zoom = display px per frame px; "fit" fits the pane width. */
export const ZOOM_PRESETS = [0.5, 0.75, 1, 1.5, 2] as const;
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;

export type ZoomSetting = "fit" | number;

export function clampZoom(z: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
}

/** Zoom that fits `frameWidth` into a pane of `paneWidth` with `padding` on both sides. */
export function fitZoom(paneWidth: number, frameWidth: number, padding: number): number {
  return clampZoom(Math.max(1, paneWidth - padding * 2) / frameWidth);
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
