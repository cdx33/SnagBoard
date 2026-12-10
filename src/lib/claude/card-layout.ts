import type { OverlayTransform } from "@shared/expected-specs";
import type { IssueShape, IssueTarget, Severity } from "@shared/constants";
import { COMPARE_COLUMN_WIDTH, columnHeight, compareLayout, tileRows } from "@/lib/exports/compare";
import type { IssueGeometry } from "@/lib/issues/types";
import { IDENTITY, buildToFrameWith, frameToBuildWith } from "@/lib/step/overlay";

/**
 * Issue card geometry (SPEC §9.2, PACKAGE-FORMAT §5): the same region of the design frame, cut from the design image and
 * from the build shot (mapped through the shot's alignment, else the shared width), drawn side by side at the same
 * scale with the marker on both, plus a caption strip. Pure: the sharp code only follows these numbers.
 */

export const CARD_MAX_WIDTH = 1200;
export const CARD_MARGIN = 16;
export const CARD_GUTTER = 16;
export const CARD_COLUMN_MAX = (CARD_MAX_WIDTH - 2 * CARD_MARGIN - CARD_GUTTER) / 2;
export const CARD_CROP_MAX_HEIGHT = 720;
/** Region around a pin, in frame px (design units). */
export const CARD_PIN_AREA = 320;
/** Space around a box, in frame px. */
export const CARD_PADDING = 24;
export const CARD_MIN_REGION = 160;
export const CARD_LABEL_HEIGHT = 26;
export const CARD_CAPTION_SCALE = 2;
export const CARD_CAPTION_LINE = 7 * CARD_CAPTION_SCALE + 8;
export const CARD_CAPTION_MAX_LINES = 4;
export const CARD_MIN_WIDTH = 600;
const CHAR_ADVANCE = 6 * CARD_CAPTION_SCALE;

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Integer image rectangle (sharp `extract`). */
export interface PixelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type CardMarker = { kind: "pin"; cx: number; cy: number } | { kind: "box"; left: number; top: number; width: number; height: number };

export interface CardShot extends Size {
  overlay?: OverlayTransform | null;
}

export interface CardInput {
  frame: Size;
  /** The design image (px). */
  design: Size;
  /** The build shot of the card's platform, or null when there is none. */
  shot: CardShot | null;
  target: IssueTarget;
  shape: IssueShape;
  /** Position on the target image (0..1); for a build issue, on `shot`. */
  geometry: IssueGeometry;
  /** Caption text, one entry per wanted line (wrapped to the card width). */
  caption: string[];
}

export interface CardColumn {
  /** The column in card px. */
  box: Rect;
  /** Part of the source image to cut (null = the region is outside the image). */
  src: PixelRect | null;
  /** Where `src` lands in the card (scaled to this size). */
  dest: PixelRect | null;
  marker: CardMarker | null;
}

export interface CardLayout {
  width: number;
  height: number;
  /** Region in frame px shown in both columns. */
  region: Rect;
  /** Card px per frame px (the same for both columns). */
  scale: number;
  design: CardColumn;
  build: CardColumn | null;
  caption: { top: number; lines: string[] };
  /** The marker in frame px (null when it maps outside the frame). */
  frameMarker: Rect | null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Frame px → build px of the shot. */
export function frameToShotPx(p: { x: number; y: number }, shot: CardShot, frame: Size): { x: number; y: number } {
  const b = frameToBuildWith(p, shot.overlay ?? IDENTITY, frame, shot);
  return { x: b.x * shot.width, y: b.y * shot.height };
}

/** Build point (0..1) → frame px. */
export function shotToFrame(p: { x: number; y: number }, shot: CardShot, frame: Size): { x: number; y: number } {
  return buildToFrameWith(p, shot.overlay ?? IDENTITY, frame, shot);
}

/** The issue's marker in frame px: a point (w = h = 0) for a pin, a rectangle for a box. */
export function markerInFrame(input: Pick<CardInput, "frame" | "shot" | "target" | "shape" | "geometry">): Rect | null {
  const g = input.geometry;
  const w = input.shape === "box" ? (g.w ?? 0) : 0;
  const h = input.shape === "box" ? (g.h ?? 0) : 0;
  if (input.target === "design") return { x: g.x * input.frame.width, y: g.y * input.frame.height, w: w * input.frame.width, h: h * input.frame.height };
  if (!input.shot) return null;
  const a = shotToFrame({ x: g.x, y: g.y }, input.shot, input.frame);
  const b = shotToFrame({ x: g.x + w, y: g.y + h }, input.shot, input.frame);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
}

/** The region of the frame a card shows: the box + padding (min 160) or 320 px around a pin, kept inside the frame. */
export function cardRegion(marker: Rect, frame: Size): Rect {
  const wantW = marker.w > 0 ? Math.max(CARD_MIN_REGION, marker.w + 2 * CARD_PADDING) : CARD_PIN_AREA;
  const wantH = marker.h > 0 ? Math.max(CARD_MIN_REGION, marker.h + 2 * CARD_PADDING) : CARD_PIN_AREA;
  const w = Math.min(wantW, frame.width);
  const h = Math.min(wantH, frame.height);
  const cx = marker.x + marker.w / 2;
  const cy = marker.y + marker.h / 2;
  return { x: clamp(cx - w / 2, 0, frame.width - w), y: clamp(cy - h / 2, 0, frame.height - h), w, h };
}

/** Words into lines of at most `chars` characters; at most `max` lines (the last one ends with … when cut). */
export function wrapCaption(lines: readonly string[], chars: number, max = CARD_CAPTION_MAX_LINES): string[] {
  const out: string[] = [];
  for (const text of lines) {
    let line = "";
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const parts = word.length > chars ? (word.match(new RegExp(`.{1,${chars}}`, "g")) ?? [word]) : [word];
      for (const part of parts) {
        if (line === "") line = part;
        else if (line.length + 1 + part.length <= chars) line = `${line} ${part}`;
        else {
          out.push(line);
          line = part;
        }
      }
    }
    if (line !== "") out.push(line);
  }
  if (out.length <= max) return out;
  const kept = out.slice(0, max);
  const last = kept[max - 1]!;
  kept[max - 1] = `${last.slice(0, Math.max(0, chars - 1))}…`;
  return kept;
}

function toPixelRect(r: { x0: number; y0: number; x1: number; y1: number }): PixelRect {
  const left = Math.floor(r.x0);
  const top = Math.floor(r.y0);
  return { left, top, width: Math.max(1, Math.ceil(r.x1) - left), height: Math.max(1, Math.ceil(r.y1) - top) };
}

function markerIn(column: Rect, region: Rect, k: number, m: Rect | null): CardMarker | null {
  if (!m) return null;
  const x = column.x + (m.x - region.x) * k;
  const y = column.y + (m.y - region.y) * k;
  if (m.w === 0 && m.h === 0) {
    if (m.x < region.x || m.x > region.x + region.w || m.y < region.y || m.y > region.y + region.h) return null;
    return { kind: "pin", cx: x, cy: y };
  }
  return { kind: "box", left: x, top: y, width: m.w * k, height: m.h * k };
}

/** The whole card. */
export function cardLayout(input: CardInput): CardLayout {
  const { frame, design, shot } = input;
  const frameMarker = markerInFrame(input);
  // A build issue whose shot is gone still gets a card: centre of the frame, no marker.
  const region = cardRegion(frameMarker ?? { x: frame.width / 2, y: frame.height / 2, w: 0, h: 0 }, frame);
  const designScale = design.width / frame.width; // design image px per frame px
  const k = Math.min(CARD_COLUMN_MAX / region.w, CARD_CROP_MAX_HEIGHT / region.h, Math.max(1, designScale));
  const colW = Math.round(region.w * k);
  const colH = Math.round(region.h * k);
  const twoColumns = shot !== null;
  const cropsW = twoColumns ? 2 * colW + CARD_GUTTER : colW;
  const width = Math.min(CARD_MAX_WIDTH, Math.max(CARD_MIN_WIDTH, cropsW + 2 * CARD_MARGIN));
  const left = Math.round((width - cropsW) / 2);
  const top = CARD_MARGIN + CARD_LABEL_HEIGHT;

  const designBox: Rect = { x: left, y: top, w: colW, h: colH };
  const designSrc = toPixelRect({
    x0: region.x * designScale,
    y0: region.y * (design.height / frame.height),
    x1: Math.min(design.width, (region.x + region.w) * designScale),
    y1: Math.min(design.height, (region.y + region.h) * (design.height / frame.height)),
  });
  const designCol: CardColumn = {
    box: designBox,
    src: designSrc,
    dest: { left: designBox.x, top: designBox.y, width: colW, height: colH },
    marker: markerIn(designBox, region, k, frameMarker),
  };

  let buildCol: CardColumn | null = null;
  if (shot) {
    const box: Rect = { x: left + colW + CARD_GUTTER, y: top, w: colW, h: colH };
    const a = frameToShotPx({ x: region.x, y: region.y }, shot, frame);
    const b = frameToShotPx({ x: region.x + region.w, y: region.y + region.h }, shot, frame);
    const ix0 = clamp(a.x, 0, shot.width);
    const iy0 = clamp(a.y, 0, shot.height);
    const ix1 = clamp(b.x, 0, shot.width);
    const iy1 = clamp(b.y, 0, shot.height);
    let src: PixelRect | null = null;
    let dest: PixelRect | null = null;
    if (ix1 - ix0 >= 1 && iy1 - iy0 >= 1) {
      src = toPixelRect({ x0: ix0, y0: iy0, x1: ix1, y1: iy1 });
      src.width = Math.min(src.width, shot.width - src.left);
      src.height = Math.min(src.height, shot.height - src.top);
      // Where those shot px land in the column: linear in both axes.
      const sx = colW / (b.x - a.x);
      const sy = colH / (b.y - a.y);
      const dl = Math.round(box.x + (src.left - a.x) * sx);
      const dt = Math.round(box.y + (src.top - a.y) * sy);
      dest = { left: dl, top: dt, width: Math.max(1, Math.round(src.width * sx)), height: Math.max(1, Math.round(src.height * sy)) };
    }
    buildCol = { box, src, dest, marker: markerIn(box, region, k, frameMarker) };
  }

  const chars = Math.max(10, Math.floor((width - 2 * CARD_MARGIN + CARD_CAPTION_SCALE) / CHAR_ADVANCE));
  const lines = wrapCaption(input.caption, chars);
  const captionTop = top + colH + 14;
  const height = captionTop + lines.length * CARD_CAPTION_LINE + CARD_MARGIN - 8;
  return { width, height, region, scale: k, design: designCol, build: buildCol, caption: { top: captionTop, lines }, frameMarker };
}

// ---------- full screens (images/screens/…) ----------

export interface ScreenMarkerInput {
  number: number;
  target: IssueTarget;
  shape: IssueShape;
  geometry: IssueGeometry;
  severity: Severity;
}

export interface ScreenFileMarker {
  number: number;
  severity: Severity;
  /** In the tile, px. */
  marker: CardMarker;
}

/**
 * Markers on the compare tiles of one screen + platform (side by side, untransformed, 600 px columns): design issues
 * on the left column, build issues (on this shot) on the right. One list per tile (1-based index = position + 1).
 */
export function screenFileMarkers(design: Size, shot: Size | null, list: readonly ScreenMarkerInput[]): ScreenFileMarker[][] {
  const { totalHeight, tileCount } = compareLayout({ w: design.width, h: design.height }, shot);
  const dH = columnHeight({ w: design.width, h: design.height });
  const bH = shot ? columnHeight({ w: shot.width, h: shot.height }) : 0;
  const tiles: ScreenFileMarker[][] = Array.from({ length: tileCount }, () => []);
  for (const i of list) {
    if (i.target === "build" && !shot) continue;
    const colX = i.target === "design" ? 0 : COMPARE_COLUMN_WIDTH;
    const colH = i.target === "design" ? dH : bH;
    const x = colX + i.geometry.x * COMPARE_COLUMN_WIDTH;
    const y = i.geometry.y * colH;
    const w = i.shape === "box" ? (i.geometry.w ?? 0) * COMPARE_COLUMN_WIDTH : 0;
    const h = i.shape === "box" ? (i.geometry.h ?? 0) * colH : 0;
    for (let t = 1; t <= tileCount; t += 1) {
      const rows = tileRows(totalHeight, t);
      if (y + h < rows.top || y > rows.top + rows.height) continue;
      const marker: CardMarker = h > 0 || w > 0 ? { kind: "box", left: x, top: y - rows.top, width: w, height: h } : { kind: "pin", cx: x, cy: y - rows.top };
      tiles[t - 1]!.push({ number: i.number, severity: i.severity, marker });
    }
  }
  return tiles;
}

/** `images/screens/<key>-<platform>.png`, or `-1`, `-2` … when the screen needs more than one file. */
export function screenFileNames(key: string, platform: string, tileCount: number): string[] {
  if (tileCount <= 1) return [`images/screens/${key}-${platform}.png`];
  return Array.from({ length: tileCount }, (_, n) => `images/screens/${key}-${platform}-${n + 1}.png`);
}

export const cardFileName = (n: number, layout: "folders" | "flat" = "folders") => (layout === "flat" ? `SNAG-${n}.png` : `images/issues/SNAG-${n}.png`);
