/**
 * Overlap and fixed-band finding for stitched build shots (SPEC §6.1 Stitch). Pure: runs in a Worker, on the main
 * thread or in tests. Input = each part as grayscale, already scaled to the stitched width and then reduced to a
 * few columns (`GRAY_COLUMNS`) at full row resolution, so results are exact stitched rows.
 */

export interface GrayImage {
  width: number;
  height: number;
  /** Row-major, one byte per pixel. */
  data: Uint8Array;
}

/** Columns the browser reduces every part to: rows keep their full resolution. */
export const GRAY_COLUMNS = 96;

/** A pixel "differs" above this many gray levels; a row matches when few pixels differ and the mean stays low. */
const PIXEL_DIFF = 24;
const ROW_DIFF_SHARE = 0.1;
const ROW_MEAN = 5;
/** Share of a band's rows that must match (the rest are odd rows inside it). */
const BAND_MIN_MATCH = 0.75;
/** Odd rows tolerated inside a band (a clock that changed between shots). */
const BAND_GAP = 4;
const BAND_MAX_SHARE = 0.25;
/** Overlap must start inside the bottom 60 % of the upper part. */
const SEARCH_SHARE = 0.6;
const MIN_OVERLAP_SHARE = 0.03;
/** Coarse search works on about this many rows per part. */
const COARSE_ROWS = 300;
/** Above this mean abs diff (gray levels) there is no match. */
const NO_MATCH = 12;

function rowMatches(a: GrayImage, ra: number, b: GrayImage, rb: number): boolean {
  const w = Math.min(a.width, b.width);
  const oa = ra * a.width;
  const ob = rb * b.width;
  let sum = 0;
  let differ = 0;
  for (let x = 0; x < w; x++) {
    const d = Math.abs(a.data[oa + x]! - b.data[ob + x]!);
    if (d > PIXEL_DIFF) differ++;
    else sum += d;
  }
  // A few clearly different pixels (a clock) are allowed; the rest must be (nearly) identical.
  return differ <= w * ROW_DIFF_SHARE && sum / Math.max(1, w - differ) <= ROW_MEAN;
}

function bandLength(images: readonly GrayImage[], fromBottom: boolean): number {
  const first = images[0]!;
  const max = Math.floor(Math.min(...images.map((i) => i.height)) * BAND_MAX_SHARE);
  let band = 0;
  let matched = 0;
  let bandMatched = 0;
  let gap = 0;
  for (let r = 0; r < max; r++) {
    const ok = images.every((img, i) => i === 0 || rowMatches(first, fromBottom ? first.height - 1 - r : r, img, fromBottom ? img.height - 1 - r : r));
    if (ok) {
      matched++;
      gap = 0;
      // Odd rows are only allowed inside a band that is mostly matching rows.
      if (matched >= (r + 1) * BAND_MIN_MATCH) {
        band = r + 1;
        bandMatched = matched;
      }
    } else if (++gap > BAND_GAP || r === 0) break;
  }
  return bandMatched >= 2 ? band : 0;
}

/** Fixed bands: rows identical in every part at the top (status bar, sticky header) and the bottom (tab bar, CTA). */
export function detectBands(images: readonly GrayImage[]): { top: number; bottom: number } {
  if (images.length < 2) return { top: 0, bottom: 0 };
  return { top: bandLength(images, false), bottom: bandLength(images, true) };
}

/** Averages every `f` rows (the coarse copy for the first search). */
export function shrinkRows(img: GrayImage, f: number): GrayImage {
  if (f <= 1) return img;
  const height = Math.ceil(img.height / f);
  const data = new Uint8Array(img.width * height);
  for (let r = 0; r < height; r++) {
    const from = r * f;
    const to = Math.min(img.height, from + f);
    for (let x = 0; x < img.width; x++) {
      let s = 0;
      for (let y = from; y < to; y++) s += img.data[y * img.width + x]!;
      data[r * img.width + x] = Math.round(s / (to - from));
    }
  }
  return { width: img.width, height, data };
}

/** Mean abs diff between `rows` rows of a (from `ya`) and b (from `yb`), sampling every `step` rows. */
function regionDiff(a: GrayImage, ya: number, b: GrayImage, yb: number, rows: number, step = 1): number {
  const w = Math.min(a.width, b.width);
  let sum = 0;
  let n = 0;
  for (let k = 0; k < rows; k += step) {
    const oa = (ya + k) * a.width;
    const ob = (yb + k) * b.width;
    for (let x = 0; x < w; x++) sum += Math.abs(a.data[oa + x]! - b.data[ob + x]!);
    n += w;
  }
  return n ? sum / n : Infinity;
}

/** How much rows differ from their neighbours in a region (0 = flat: no vertical structure to match on). */
function rowVariation(img: GrayImage, y: number, rows: number): number {
  if (rows < 2) return 0;
  return regionDiff(img, y, img, y + 1, rows - 1);
}

export interface OverlapResult {
  /** Rows of the lower part's content (below its top band) that repeat the end of the upper part's content. */
  overlap: number;
  confidence: number;
}

interface Range {
  /** First content row. */
  start: number;
  /** Rows of content. */
  length: number;
}

function contentRange(img: GrayImage, top: number, bottom: number): Range {
  return { start: top, length: Math.max(0, img.height - top - bottom) };
}

/** Overlaps `lo..hi` scored on `u`/`l` (rows in those images' units). */
function search(u: GrayImage, ur: Range, l: GrayImage, lr: Range, lo: number, hi: number, step = 1) {
  const scores: { ov: number; score: number }[] = [];
  for (let ov = lo; ov <= hi; ov++) {
    const rowStep = Math.max(1, Math.floor(ov / 240)) * step;
    scores.push({ ov, score: regionDiff(u, ur.start + ur.length - ov, l, lr.start, ov, rowStep) });
  }
  return scores;
}

/**
 * Finds the overlap between consecutive parts. `bands` are cut from the content first (top band of the lower part,
 * bottom band of the upper part). A coarse search on shrunk rows, then a full-resolution refinement.
 */
export function findOverlap(upper: GrayImage, lower: GrayImage, bands: { top: number; bottom: number }): OverlapResult {
  const ur = contentRange(upper, bands.top, bands.bottom);
  const lr = contentRange(lower, bands.top, bands.bottom);
  const maxOv = Math.min(Math.floor(ur.length * SEARCH_SHARE), lr.length - 1);
  const minOv = Math.max(4, Math.ceil(ur.length * MIN_OVERLAP_SHARE));
  if (maxOv < minOv) return { overlap: 0, confidence: 0 };

  // Coarse: about COARSE_ROWS rows per part.
  const f = Math.max(1, Math.round(Math.max(upper.height, lower.height) / COARSE_ROWS));
  const cu = shrinkRows(upper, f);
  const cl = shrinkRows(lower, f);
  const cur: Range = { start: Math.ceil(ur.start / f), length: Math.floor((ur.start + ur.length) / f) - Math.ceil(ur.start / f) };
  const clr: Range = { start: Math.ceil(lr.start / f), length: Math.floor((lr.start + lr.length) / f) - Math.ceil(lr.start / f) };
  const coarse = search(cu, cur, cl, clr, Math.max(2, Math.floor(minOv / f)), Math.min(Math.floor(maxOv / f), clr.length - 1, cur.length));
  if (!coarse.length) return { overlap: 0, confidence: 0 };
  const best = coarse.reduce((a, b) => (b.score < a.score ? b : a));
  const second = coarse.filter((s) => Math.abs(s.ov - best.ov) > 2).reduce((a, b) => Math.min(a, b.score), Infinity);

  // Fine: full rows around the coarse result.
  const r = f + 2;
  const fine = search(upper, ur, lower, lr, Math.max(minOv, best.ov * f - r), Math.min(maxOv, best.ov * f + r));
  if (!fine.length) return { overlap: 0, confidence: 0 };
  const top = fine.reduce((a, b) => (b.score < a.score || (b.score === a.score && b.ov > a.ov) ? b : a));
  if (top.score > NO_MATCH) return { overlap: 0, confidence: 0 };

  // Confidence: a clear winner, a good absolute match and enough vertical structure in the overlap.
  const distinct = Number.isFinite(second) ? Math.min(1, Math.max(0, (second - best.score) / Math.max(4, second))) : 0.5;
  const absolute = top.score <= 3 ? 1 : Math.max(0, (NO_MATCH - top.score) / (NO_MATCH - 3));
  const texture = Math.min(1, rowVariation(lower, lr.start, top.ov) / 3);
  const confidence = Math.round(Math.min(1, distinct * 1.6) * absolute * texture * 100) / 100;
  return { overlap: top.ov, confidence };
}

export interface StitchAnalysis {
  bands: { top: number; bottom: number };
  /** Seams with Keep sticky bars on (bands cut) and off (parts joined as they are). */
  sticky: OverlapResult[];
  plain: OverlapResult[];
}

export function analyzeParts(images: readonly GrayImage[]): StitchAnalysis {
  const bands = detectBands(images);
  const none = { top: 0, bottom: 0 };
  const sticky: OverlapResult[] = [];
  const plain: OverlapResult[] = [];
  for (let i = 0; i + 1 < images.length; i++) {
    sticky.push(findOverlap(images[i]!, images[i + 1]!, bands));
    plain.push(bands.top || bands.bottom ? findOverlap(images[i]!, images[i + 1]!, none) : sticky[i]!);
  }
  return { bands, sticky, plain };
}
