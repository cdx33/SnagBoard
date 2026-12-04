import "server-only";
import sharp from "sharp";
import { COMPARE_COLUMN_WIDTH, columnHeight, tileRows } from "@/lib/exports/compare";
import { CROP_MAX_OUTPUT, SEVERITY_HEX, cropPlan, type CropMarker } from "@/lib/exports/crop";
import type { Severity } from "@shared/constants";
import type { IssueGeometry } from "@/lib/issues/types";
import { ApiError } from "../http";
import { labelChip } from "./pixel-text";

/** Image work for `crop.png` and `compare.png` (SPEC §9), with sharp. */

const FETCH_TIMEOUT_MS = 20_000;

export async function fetchImage(url: string): Promise<Buffer> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.error("image fetch failed", err);
    throw new ApiError("internal", "Couldn't load the image. Try again.");
  }
}

function markerSvg(marker: CropMarker, severity: Severity, scale: number, size: { width: number; height: number }): string {
  const colour = SEVERITY_HEX[severity];
  const stroke = Math.max(3, Math.round(2 * scale));
  let shape: string;
  if (marker.kind === "pin") {
    const r = Math.max(12, Math.round(7 * scale));
    shape = `<circle cx="${marker.cx}" cy="${marker.cy}" r="${r}" fill="${colour}" fill-opacity="0.85" stroke="#ffffff" stroke-width="${stroke}"/>`;
  } else {
    const badge = Math.max(12, Math.round(8 * scale));
    shape =
      `<rect x="${marker.left}" y="${marker.top}" width="${marker.width}" height="${marker.height}" fill="${colour}" fill-opacity="0.12" stroke="${colour}" stroke-width="${stroke}"/>` +
      `<rect x="${marker.left}" y="${marker.top}" width="${badge}" height="${badge}" fill="${colour}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}">${shape}</svg>`;
}

/**
 * The pin/box area of an image with the marker drawn on it. `scale` = image px per design px (marker
 * and line sizes follow it).
 */
export async function renderCrop(input: Buffer, geometry: IssueGeometry, severity: Severity, scale: number): Promise<Buffer> {
  const meta = await sharp(input).metadata();
  if (!meta.width || !meta.height) throw new ApiError("internal", "Couldn't read the image.");
  const { region, marker } = cropPlan(geometry, { w: meta.width, h: meta.height }, scale);
  const cut = await sharp(input).extract(region).png().toBuffer();
  const marked = await sharp(cut).composite([{ input: Buffer.from(markerSvg(marker, severity, scale, region)), top: 0, left: 0 }]).png().toBuffer();
  // Resize in a second step: sharp applies `composite` after `resize`, which would leave the overlay too big.
  return sharp(marked).resize({ width: CROP_MAX_OUTPUT, height: CROP_MAX_OUTPUT, fit: "inside", withoutEnlargement: true }).png().toBuffer();
}

const BACKGROUND = { r: 243, g: 244, b: 246, alpha: 1 };
const PLACEHOLDER = { r: 229, g: 231, b: 235, alpha: 1 };

async function column(input: Buffer | null, top: number, height: number): Promise<{ png: Buffer; totalHeight: number }> {
  if (!input) return { png: await sharp({ create: { width: COMPARE_COLUMN_WIDTH, height, channels: 4, background: PLACEHOLDER } }).png().toBuffer(), totalHeight: 0 };
  const scaled = await sharp(input).resize({ width: COMPARE_COLUMN_WIDTH }).png().toBuffer({ resolveWithObject: true });
  const rows = Math.max(0, Math.min(height, scaled.info.height - top));
  if (rows === 0) return { png: await sharp({ create: { width: COMPARE_COLUMN_WIDTH, height, channels: 4, background: BACKGROUND } }).png().toBuffer(), totalHeight: scaled.info.height };
  const slice = await sharp(scaled.data).extract({ left: 0, top, width: COMPARE_COLUMN_WIDTH, height: rows }).png().toBuffer();
  // A shorter column is padded with the page grey so both halves of the tile have the same height.
  const png = rows === height ? slice : await sharp({ create: { width: COMPARE_COLUMN_WIDTH, height, channels: 4, background: BACKGROUND } }).composite([{ input: slice, top: 0, left: 0 }]).png().toBuffer();
  return { png, totalHeight: scaled.info.height };
}

/** Size of the scaled columns from the files themselves (the stored sizes are only used to link tiles). */
export async function compareHeights(design: Buffer, build: Buffer | null): Promise<{ design: number; build: number }> {
  const size = async (b: Buffer) => {
    const m = await sharp(b).metadata();
    if (!m.width || !m.height) throw new ApiError("internal", "Couldn't read the image.");
    return columnHeight({ w: m.width, h: m.height });
  };
  return { design: await size(design), build: build ? await size(build) : 0 };
}

/** One tile: design (left) and build (right) 600 px each, up to 1600 px tall. "No build shot" fills the right half when there is none. */
export async function renderCompareTile(design: Buffer, build: Buffer | null, tile: number, totalHeight: number): Promise<Buffer> {
  const { top, height } = tileRows(totalHeight, tile);
  const [left, right] = await Promise.all([column(design, top, height), column(build, top, height)]);
  const designChip = labelChip("DESIGN", 8, 8);
  const rightChip = build ? labelChip("BUILD", COMPARE_COLUMN_WIDTH + 8, 8) : labelChip("NO BUILD SHOT", COMPARE_COLUMN_WIDTH + 8, 8);
  const overlay = `<svg xmlns="http://www.w3.org/2000/svg" width="${COMPARE_COLUMN_WIDTH * 2}" height="${height}">${designChip.svg}${rightChip.svg}<rect x="${COMPARE_COLUMN_WIDTH - 1}" y="0" width="2" height="${height}" fill="#9ca3af"/></svg>`;
  return sharp({ create: { width: COMPARE_COLUMN_WIDTH * 2, height, channels: 4, background: BACKGROUND } })
    .composite([
      { input: left.png, top: 0, left: 0 },
      { input: right.png, top: 0, left: COMPARE_COLUMN_WIDTH },
      { input: Buffer.from(overlay), top: 0, left: 0 },
    ])
    .png()
    .toBuffer();
}

