import { LIMITS, type Platform } from "@shared/constants";
import type { Annotations } from "@shared/package-schema";
import type { OverlayTransform } from "@shared/expected-specs";
import { aspectDifference } from "./aspect";

/**
 * Overlay Align maths (SPEC §6.1). The build shot is fitted to the design's width (frame units: `frame.width` wide,
 * `frame.width × shot.h / shot.w` high); the transform moves its top-left by (dx, dy) frame px and scales it by
 * `scale` around that corner. Points: build = 0..1 on the build shot, frame = design px.
 */

type Size = { width: number; height: number };
interface Point {
  x: number;
  y: number;
}

export const IDENTITY: OverlayTransform = { dx: 0, dy: 0, scale: 1 };

const round2 = (n: number) => Math.round(n * 100) / 100;

export function isIdentity(t: OverlayTransform | null | undefined): boolean {
  return !t || (Math.abs(t.dx) < 1e-9 && Math.abs(t.dy) < 1e-9 && Math.abs(t.scale - 1) < 1e-9);
}

/** Scale within limits, offsets within ±2 frames; rounded to 0.01 so saved values stay tidy. */
export function clampOverlay(t: OverlayTransform, frame: Size): OverlayTransform {
  const maxX = frame.width * LIMITS.overlayMaxOffsetFrames;
  const maxY = frame.height * LIMITS.overlayMaxOffsetFrames;
  const clamp = (v: number, m: number) => Math.min(m, Math.max(-m, v));
  return {
    dx: round2(clamp(t.dx, maxX)),
    dy: round2(clamp(t.dy, maxY)),
    scale: Math.round(Math.min(LIMITS.overlayScale.max, Math.max(LIMITS.overlayScale.min, t.scale)) * 10_000) / 10_000,
  };
}

export function nudge(t: OverlayTransform, dx: number, dy: number, frame: Size): OverlayTransform {
  return clampOverlay({ ...t, dx: t.dx + dx, dy: t.dy + dy }, frame);
}

/** Fitted build size in frame px (before the transform's scale). */
export function fittedBuildSize(frame: Size, shot: Size): Size {
  return { width: frame.width, height: (frame.width * shot.height) / shot.width };
}

/** Sets the scale keeping the shot's centre where it is (keyboard `+`/`-`). */
export function scaleAboutCentre(t: OverlayTransform, nextScale: number, frame: Size, shot: Size): OverlayTransform {
  const fit = fittedBuildSize(frame, shot);
  const s = Math.min(LIMITS.overlayScale.max, Math.max(LIMITS.overlayScale.min, nextScale));
  const cx = t.dx + (fit.width * t.scale) / 2;
  const cy = t.dy + (fit.height * t.scale) / 2;
  return clampOverlay({ dx: cx - (fit.width * s) / 2, dy: cy - (fit.height * s) / 2, scale: s }, frame);
}

/** Build point (0..1) → design frame px through the transform. */
export function buildToFrameWith(p: Point, t: OverlayTransform, frame: Size, shot: Size): Point {
  const fit = fittedBuildSize(frame, shot);
  return { x: t.dx + p.x * fit.width * t.scale, y: t.dy + p.y * fit.height * t.scale };
}

/** Design frame px → build point (0..1) through the transform (the inverse of `buildToFrameWith`). */
export function frameToBuildWith(p: Point, t: OverlayTransform, frame: Size, shot: Size): Point {
  const fit = fittedBuildSize(frame, shot);
  return { x: (p.x - t.dx) / (fit.width * t.scale), y: (p.y - t.dy) / (fit.height * t.scale) };
}

/**
 * The design position of a build point (SPEC §6.1 colour picker, §6.2 Expected): through the shot's saved alignment,
 * else at the shared width when the shapes are within 15 %; else null (a cropped or different-size shot can't be mapped).
 */
export function buildToFrame(p: Point, shot: Size & { overlay?: OverlayTransform | null }, frame: Size): Point | null {
  if (shot.overlay) return buildToFrameWith(p, shot.overlay, frame, shot);
  if (aspectDifference(frame, shot) > LIMITS.aspectWarnRatio) return null;
  return buildToFrameWith(p, IDENTITY, frame, shot);
}

/** CSS for the build stage in Overlay: `zoom` = display px per frame px. */
export function overlayStyle(t: OverlayTransform, zoom: number): { transform: string; transformOrigin: string } {
  return { transform: `translate(${t.dx * zoom}px, ${t.dy * zoom}px) scale(${t.scale})`, transformOrigin: "0 0" };
}

/** Height (frame px) the overlay pane needs to show both images. */
export function overlayContentHeight(frame: Size, shot: Size, t: OverlayTransform): number {
  const fit = fittedBuildSize(frame, shot);
  return Math.max(frame.height, t.dy + fit.height * t.scale);
}

/** `+2, −10 · 101 %` */
export function overlayLabel(t: OverlayTransform): string {
  const sign = (n: number) => (n > 0 ? `+${round2(n)}` : n < 0 ? `−${round2(-n)}` : "0");
  return `${sign(t.dx)}, ${sign(t.dy)} · ${Math.round(t.scale * 1000) / 10} %`;
}

/** Height of the design's own status bar: a layer named like "Status bar" at the top of the frame, else 0. */
export function designStatusBarHeight(annotations: Pick<Annotations, "layers"> | null | undefined): number {
  const bar = annotations?.layers.find((l) => /status[\s_-]?bar/i.test(l.name) && l.box.y <= 1 && l.box.h > 0 && l.box.h < 120);
  return bar ? Math.round(bar.box.y + bar.box.h) : 0;
}

/**
 * "Skip status bar" (SPEC §6.1 Align): moves the shot up by the build's status bar, minus the design's own, so the
 * content tops line up. Keeps the scale and x offset.
 */
export function skipStatusBar(t: OverlayTransform, platform: Platform, designBar: number, frame: Size): OverlayTransform {
  return clampOverlay({ ...t, dy: designBar - LIMITS.statusBar[platform] * t.scale }, frame);
}

/** "Fit to design width": scale 100 %, left edges together; keeps the vertical offset. */
export function fitDesignWidth(t: OverlayTransform, frame: Size): OverlayTransform {
  return clampOverlay({ ...t, dx: 0, scale: 1 }, frame);
}
