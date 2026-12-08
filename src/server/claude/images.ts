import "server-only";
import sharp, { type OverlayOptions } from "sharp";
import type { Severity } from "@shared/constants";
import { SEVERITY_HEX } from "@/lib/exports/crop";
import { compareLayout } from "@/lib/exports/compare";
import {
  CARD_CAPTION_LINE,
  CARD_CAPTION_SCALE,
  CARD_MARGIN,
  cardLayout,
  screenFileMarkers,
  type CardInput,
  type CardMarker,
  type PixelRect,
  type ScreenMarkerInput,
} from "@/lib/claude/card-layout";
import { compareHeights, fetchImage, renderCompareTile } from "../exports/images";
import { labelChip, pixelText, pixelTextSize } from "../exports/pixel-text";

/** Issue cards and full-screen files of Export for Claude (SPEC §9.2), with sharp. Geometry: src/lib/claude/card-layout.ts. */

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const PLACEHOLDER = { r: 229, g: 231, b: 235, alpha: 1 };
const FETCH_CONCURRENCY = 4;

/** Fetches each URL once per request, at most 4 at a time. */
export function imageCache(fetcher: (url: string) => Promise<Buffer> = fetchImage) {
  const cache = new Map<string, Promise<Buffer>>();
  let active = 0;
  const queue: (() => void)[] = [];
  const slot = () =>
    new Promise<void>((resolve) => {
      if (active < FETCH_CONCURRENCY) {
        active += 1;
        resolve();
      } else queue.push(() => resolve());
    });
  const release = () => {
    const next = queue.shift();
    if (next) next();
    else active -= 1;
  };
  return {
    get(url: string): Promise<Buffer> {
      let p = cache.get(url);
      if (!p) {
        p = slot().then(async () => {
          try {
            return await fetcher(url);
          } finally {
            release();
          }
        });
        cache.set(url, p);
      }
      return p;
    },
    /** Drop an image no longer needed (keeps memory flat across a large ZIP). */
    forget(url: string) {
      cache.delete(url);
    },
  };
}
export type ImageCache = ReturnType<typeof imageCache>;

async function sizeOf(buf: Buffer): Promise<{ width: number; height: number }> {
  const m = await sharp(buf).metadata();
  if (!m.width || !m.height) throw new Error("Couldn't read the image.");
  return { width: m.width, height: m.height };
}

/** A marker in a severity colour; with `label`, a number in the pin / box badge. */
export function markerShape(m: CardMarker, severity: Severity, label?: string): string {
  const colour = SEVERITY_HEX[severity];
  const text = label ? pixelTextSize(label, 2) : null;
  if (m.kind === "pin") {
    const r = text ? Math.max(13, text.width / 2 + 6) : 12;
    const num = text ? pixelText(label!, m.cx - text.width / 2, m.cy - text.height / 2, 2, "#ffffff") : "";
    return `<circle cx="${m.cx}" cy="${m.cy}" r="${r}" fill="${colour}" fill-opacity="0.9" stroke="#ffffff" stroke-width="3"/>${num}`;
  }
  const badgeW = text ? text.width + 8 : 14;
  const badgeH = text ? text.height + 8 : 14;
  const num = text ? pixelText(label!, m.left + 4, m.top + 4, 2, "#ffffff") : "";
  return (
    `<rect x="${m.left}" y="${m.top}" width="${Math.max(1, m.width)}" height="${Math.max(1, m.height)}" fill="${colour}" fill-opacity="0.12" stroke="${colour}" stroke-width="3"/>` +
    `<rect x="${m.left}" y="${m.top}" width="${badgeW}" height="${badgeH}" fill="${colour}"/>${num}`
  );
}

function clampRect(r: PixelRect, img: { width: number; height: number }): PixelRect | null {
  const left = Math.max(0, Math.min(img.width - 1, r.left));
  const top = Math.max(0, Math.min(img.height - 1, r.top));
  const width = Math.min(r.width, img.width - left);
  const height = Math.min(r.height, img.height - top);
  return width >= 1 && height >= 1 ? { left, top, width, height } : null;
}

async function cut(img: Buffer, size: { width: number; height: number }, src: PixelRect | null, dest: PixelRect | null) {
  const s = src ? clampRect(src, size) : null;
  if (!s || !dest) return null;
  const png = await sharp(img).extract(s).resize({ width: dest.width, height: dest.height, fit: "fill" }).png().toBuffer();
  return { input: png, left: dest.left, top: dest.top };
}

export interface CardRender {
  number: number;
  severity: Severity;
  designUrl: string;
  /** The build shot the build column uses (current, or the older one a build issue sits on). */
  shotUrl: string | null;
  /** Card geometry input; `design` / `shot` sizes are replaced by the real image sizes. */
  input: CardInput;
  designLabel: string;
  buildLabel: string | null;
}

/** One issue card PNG. */
export async function renderIssueCard(r: CardRender, images: ImageCache): Promise<Buffer> {
  const [designBuf, shotBuf] = await Promise.all([images.get(r.designUrl), r.shotUrl ? images.get(r.shotUrl) : Promise.resolve(null)]);
  const designSize = await sizeOf(designBuf);
  const shotSize = shotBuf ? await sizeOf(shotBuf) : null;
  const layout = cardLayout({
    ...r.input,
    design: designSize,
    shot: shotBuf && shotSize && r.input.shot ? { ...shotSize, overlay: r.input.shot.overlay ?? null } : null,
  });

  const layers: OverlayOptions[] = [];
  const d = await cut(designBuf, designSize, layout.design.src, layout.design.dest);
  if (d) layers.push(d);
  if (layout.build && shotBuf && shotSize) {
    const b = await cut(shotBuf, shotSize, layout.build.src, layout.build.dest);
    if (b) layers.push(b);
  }

  const svg: string[] = [];
  const box = (c: { x: number; y: number; w: number; h: number }) =>
    `<rect x="${c.x - 0.5}" y="${c.y - 0.5}" width="${c.w + 1}" height="${c.h + 1}" fill="none" stroke="#d1d5db" stroke-width="1"/>`;
  svg.push(box(layout.design.box), labelChip(r.designLabel, layout.design.box.x, CARD_MARGIN - 4).svg);
  if (layout.design.marker) svg.push(markerShape(layout.design.marker, r.severity));
  if (layout.build) {
    svg.push(box(layout.build.box), labelChip(r.buildLabel ?? "BUILD", layout.build.box.x, CARD_MARGIN - 4).svg);
    if (layout.build.marker) svg.push(markerShape(layout.build.marker, r.severity));
  }
  layout.caption.lines.forEach((line, n) => {
    svg.push(pixelText(line, CARD_MARGIN, layout.caption.top + n * CARD_CAPTION_LINE, CARD_CAPTION_SCALE, n === 0 ? "#111827" : "#374151"));
  });
  layers.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}">${svg.join("")}</svg>`), top: 0, left: 0 });

  // Build column with nothing to show (region outside the shot): grey placeholder under the frame.
  const base = sharp({ create: { width: layout.width, height: layout.height, channels: 4, background: WHITE } });
  const bg: OverlayOptions[] = [];
  if (layout.build && !layers.some((l) => l.left === layout.build!.dest?.left && l.top === layout.build!.dest?.top)) {
    const { x, y, w, h } = layout.build.box;
    bg.push({ input: await sharp({ create: { width: Math.max(1, w), height: Math.max(1, h), channels: 4, background: PLACEHOLDER } }).png().toBuffer(), left: x, top: y });
  }
  return base.composite([...bg, ...layers]).png({ compressionLevel: 9 }).toBuffer();
}

/** A small PNG saying the image couldn't be made (the ZIP still completes). */
export async function fallbackPng(text: string): Promise<Buffer> {
  const chip = labelChip(text, 16, 16);
  const width = Math.max(320, chip.width + 32);
  return sharp({ create: { width, height: chip.height + 32, channels: 4, background: WHITE } })
    .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${chip.height + 32}">${chip.svg}</svg>`), top: 0, left: 0 }])
    .png()
    .toBuffer();
}

export interface ScreenRender {
  designUrl: string;
  shotUrl: string | null;
  markers: ScreenMarkerInput[];
}

/** Every file of one screen + platform (design | build, 600 px columns, ≤ 1600 px per file) with numbered markers. */
export async function renderScreenFiles(r: ScreenRender, images: ImageCache): Promise<Buffer[]> {
  const [design, build] = await Promise.all([images.get(r.designUrl), r.shotUrl ? images.get(r.shotUrl) : Promise.resolve(null)]);
  const designSize = await sizeOf(design);
  const shotSize = build ? await sizeOf(build) : null;
  const heights = await compareHeights(design, build);
  const totalHeight = Math.max(heights.design, heights.build);
  const { tileCount } = compareLayout({ w: designSize.width, h: designSize.height }, shotSize);
  const perTile = screenFileMarkers(designSize, shotSize, r.markers);
  const out: Buffer[] = [];
  for (let t = 1; t <= tileCount; t += 1) {
    const tile = await renderCompareTile(design, build, t, totalHeight);
    const meta = await sizeOf(tile);
    const shapes = (perTile[t - 1] ?? []).map((m) => markerShape(m.marker, m.severity, String(m.number))).join("");
    out.push(
      shapes
        ? await sharp(tile)
            .composite([{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${meta.width}" height="${meta.height}">${shapes}</svg>`), top: 0, left: 0 }])
            .png()
            .toBuffer()
        : tile,
    );
  }
  return out;
}
