import type { Annotations } from "@shared/package-schema";
import { hitTest, type ExpectedSpecs, type OverlayTransform } from "@shared/expected-specs";
import type { PlatformFacts } from "@shared/visual-facts";
import { deltaE2000, hexDeltaE, isColorMatch, rgbToHex, rgbToLab, type Rgb } from "@/lib/step/color";
import { buildToFrame } from "@/lib/step/overlay";

/**
 * Visual facts (SPEC §9.4), pure: works on raw RGB(A) pixels of a build shot, so it is tested with synthetic images
 * and run on the server after sharp decodes the shot. No DOM, no I/O.
 */

export interface RawImage {
  data: Uint8Array;
  width: number;
  height: number;
  /** 3 (RGB) or 4 (RGBA; alpha is ignored — the server flattens on white first). */
  channels: number;
}

type Box = { x: number; y: number; w: number; h: number };
type Size = { width: number; height: number };

/** Pin neighbourhood for the dominant/ink colours, in design px (SPEC §9.4). */
export const PIN_REGION_DESIGN_PX = 24;
/** A colour this far (ΔE00) from the dominant one counts as ink (text or icon). */
export const INK_MIN_DELTA_E = 10;
/** Ink must cover at least this share of the region (anti-aliasing noise stays out). */
export const INK_MIN_SHARE = 0.01;
/** Offsets are reported only when the box and the element overlap this much ("clearly measurable"). */
export const OFFSET_MIN_IOU = 0.5;
/** At most this many pixels are counted per region (larger regions are sampled on a grid). */
const MAX_REGION_PIXELS = 40_000;

function pixel(img: RawImage, x: number, y: number): Rgb {
  const cx = Math.min(img.width - 1, Math.max(0, Math.round(x)));
  const cy = Math.min(img.height - 1, Math.max(0, Math.round(y)));
  const i = (cy * img.width + cx) * img.channels;
  return { r: img.data[i]!, g: img.data[i + 1]!, b: img.data[i + 2]! };
}

const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** Median (per channel) of the 3×3 pixels around an image-px point. */
export function sampleAt(img: RawImage, x: number, y: number): Rgb {
  const list: Rgb[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) list.push(pixel(img, x + dx, y + dy));
  return { r: median(list.map((c) => c.r)), g: median(list.map((c) => c.g)), b: median(list.map((c) => c.b)) };
}

export interface RegionColours {
  dominant: Rgb;
  ink: Rgb | null;
}

/**
 * Most common colour in a region (image px), in 5-bit-per-channel buckets (the bucket's mean is returned), and the
 * most common colour that clearly differs from it (ΔE00 > 10, ≥ 1 % of the region): the text or icon colour.
 */
export function regionColours(img: RawImage, region: Box): RegionColours {
  const x0 = Math.max(0, Math.floor(region.x));
  const y0 = Math.max(0, Math.floor(region.y));
  const x1 = Math.min(img.width, Math.max(x0 + 1, Math.ceil(region.x + region.w)));
  const y1 = Math.min(img.height, Math.max(y0 + 1, Math.ceil(region.y + region.h)));
  const area = (x1 - x0) * (y1 - y0);
  const step = Math.max(1, Math.ceil(Math.sqrt(area / MAX_REGION_PIXELS)));
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * img.width + x) * img.channels;
      const r = img.data[i]!;
      const g = img.data[i + 1]!;
      const b = img.data[i + 2]!;
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      const s = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      s.n++;
      s.r += r;
      s.g += g;
      s.b += b;
      buckets.set(key, s);
      total++;
    }
  }
  const sorted = [...buckets.values()].sort((a, b) => b.n - a.n);
  const mean = (s: { n: number; r: number; g: number; b: number }): Rgb => ({
    r: Math.round(s.r / s.n),
    g: Math.round(s.g / s.n),
    b: Math.round(s.b / s.n),
  });
  const first = sorted[0];
  if (!first) return { dominant: pixel(img, region.x, region.y), ink: null };
  const dominant = mean(first);
  const domLab = rgbToLab(dominant);
  const inkBucket = sorted.find((s) => s.n / total >= INK_MIN_SHARE && deltaE2000(rgbToLab(mean(s)), domLab) > INK_MIN_DELTA_E);
  return { dominant, ink: inkBucket ? mean(inkBucket) : null };
}

const area = (b: Box) => Math.max(0, b.w) * Math.max(0, b.h);
const centreOf = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const inside = (b: Box, p: { x: number; y: number }) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

export function iou(a: Box, b: Box): number {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ix * iy;
  const union = area(a) + area(b) - inter;
  return union > 0 ? inter / union : 0;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface MeasureInput {
  img: RawImage;
  /** The issue's position on this shot (0..1); `w`/`h` null for a pin. */
  geometry: { x: number; y: number; w: number | null; h: number | null };
  shot: Size & { id: string; overlay: OverlayTransform | null };
  /** The design frame (screen frameW × frameH). */
  frame: Size;
  expectedSpecs: ExpectedSpecs | null;
  /** B16: the issue's element colour (text colour or icon/shape fill, `elementColor`); wins when set. */
  elementColor?: string | null;
  annotations: Annotations | null;
  at: string;
}

/** Facts for one platform (SPEC §9.4). */
export function measureFacts(m: MeasureInput): PlatformFacts {
  const { img, geometry: g, shot, frame } = m;
  const isBox = g.w !== null && g.h !== null && g.w > 0 && g.h > 0;
  const centre = isBox ? { x: g.x + g.w! / 2, y: g.y + g.h! / 2 } : { x: g.x, y: g.y };
  const sampled = sampleAt(img, centre.x * img.width, centre.y * img.height);

  // Image px per design px: the shot is fitted to the design width, then scaled by the alignment.
  const pxPerDesign = img.width / (frame.width * (shot.overlay?.scale ?? 1));
  const half = (PIN_REGION_DESIGN_PX * pxPerDesign) / 2;
  const region: Box = isBox
    ? { x: g.x * img.width, y: g.y * img.height, w: g.w! * img.width, h: g.h! * img.height }
    : { x: centre.x * img.width - half, y: centre.y * img.height - half, w: 2 * half, h: 2 * half };
  const { dominant, ink } = regionColours(img, region);

  const mappedCentre = buildToFrame(centre, shot, frame);
  const mapped = mappedCentre !== null;

  // Expected colour: the element's colour (B16), else the stored Expected (text), else the annotated text under the
  // mapped centre.
  let expected: string | null = m.elementColor ?? (m.expectedSpecs?.kind === "text" ? m.expectedSpecs.color : null);
  if (!expected && !m.expectedSpecs && mappedCentre && m.annotations) {
    const el = hitTest(m.annotations, mappedCentre, "text");
    expected = el ? (m.annotations.texts[el.index]?.color ?? null) : null;
  }
  const seen = rgbToHex(ink ?? sampled);
  const deltaE = expected ? hexDeltaE(seen, expected) : null;

  let size: PlatformFacts["size"] = null;
  let offset: PlatformFacts["offset"] = null;
  if (isBox && mapped) {
    const a = buildToFrame({ x: g.x, y: g.y }, shot, frame)!;
    const b = buildToFrame({ x: g.x + g.w!, y: g.y + g.h! }, shot, frame)!;
    const box: Box = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    let el: Box | null = m.expectedSpecs?.box ?? null;
    if (!el && m.annotations) el = hitTest(m.annotations, centreOf(box), "all")?.box ?? null;
    if (el && (inside(box, centreOf(el)) || inside(el, centreOf(box)))) {
      size = {
        box: { w: Math.round(box.w), h: Math.round(box.h) },
        expected: { w: Math.round(el.w), h: Math.round(el.h) },
        dw: Math.round(box.w - el.w),
        dh: Math.round(box.h - el.h),
      };
      if (iou(box, el) >= OFFSET_MIN_IOU) offset = { dx: Math.round(box.x - el.x), dy: Math.round(box.y - el.y) };
    }
  }

  return {
    at: m.at,
    buildShotId: shot.id,
    mapped,
    colour: {
      sampled: rgbToHex(sampled),
      dominant: rgbToHex(dominant),
      ink: ink ? rgbToHex(ink) : null,
      expected: expected ? expected.toUpperCase() : null,
      deltaE: deltaE === null ? null : round1(deltaE),
      match: deltaE === null ? null : isColorMatch(deltaE),
    },
    size,
    offset,
  };
}
