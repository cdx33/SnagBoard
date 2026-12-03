/** Phone ↔ full-length variant pairs and identical duplicates (docs/PACKAGER.md). Pure given pixel buffers. */
import type { GrayImage } from "./images";

/** Tuned on the example file — see docs/PACKAGER.md "Variant pairs". */
export const VARIANT_THRESHOLD = 0.9;
const REGION_TOP = 0.07;
const REGION_BOTTOM = 0.75;
/** Below this per-pixel variance a region is "flat" (e.g. blank); then compare means instead. */
const FLAT_VARIANCE = 4;
/** Flat regions: mean difference at which similarity reaches 0 (grey levels). */
const FLAT_TOLERANCE = 25;

export interface VariantScreen {
  key: string;
  categoryKey: string;
  kind: "phone" | "full" | "other";
  stateLabel: string | null;
  frame: { x: number; y: number; width: number; height: number };
}

export interface PairCandidate {
  phoneKey: string;
  fullKey: string;
  similarity: number;
  accepted: boolean;
}

/**
 * Pearson correlation (clamped to 0..1) of rows 7–75 % of the phone image against the same rows of the full image,
 * both 64 px wide grayscale. Correlation ignores the shared background colour, which made the plain mean difference
 * score unrelated screens of the same app above 0.94 (see docs/PACKAGER.md "Variant pairs").
 * Flat regions (no variance) count as similar only when their mean difference is tiny.
 */
export function similarity(phone: GrayImage, full: GrayImage): number {
  const width = Math.min(phone.width, full.width);
  const start = Math.floor(phone.height * REGION_TOP);
  const end = Math.min(Math.floor(phone.height * REGION_BOTTOM), full.height);
  if (end <= start || width === 0) return 0;
  const n = (end - start) * width;
  let sumA = 0;
  let sumB = 0;
  for (let y = start; y < end; y++) {
    for (let x = 0; x < width; x++) {
      sumA += phone.data[y * phone.width + x];
      sumB += full.data[y * full.width + x];
    }
  }
  const meanA = sumA / n;
  const meanB = sumB / n;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  let absDiff = 0;
  for (let y = start; y < end; y++) {
    for (let x = 0; x < width; x++) {
      const a = phone.data[y * phone.width + x];
      const b = full.data[y * full.width + x];
      cov += (a - meanA) * (b - meanB);
      varA += (a - meanA) ** 2;
      varB += (b - meanB) ** 2;
      absDiff += Math.abs(a - b);
    }
  }
  if (varA / n < FLAT_VARIANCE || varB / n < FLAT_VARIANCE) return Math.max(0, 1 - absDiff / n / FLAT_TOLERANCE);
  return Math.max(0, Math.min(1, cov / Math.sqrt(varA * varB)));
}

export function findVariantPairs(
  screens: VariantScreen[],
  gray: ReadonlyMap<string, GrayImage>,
  deviceWidth: number,
  threshold = VARIANT_THRESHOLD,
): PairCandidate[] {
  const phones = screens.filter((s) => s.kind === "phone");
  const fulls = screens.filter((s) => s.kind === "full");
  const candidates: PairCandidate[] = [];
  for (const f of fulls) {
    for (const p of phones) {
      if (p.categoryKey !== f.categoryKey) continue;
      if (Math.abs(p.frame.width - f.frame.width) > 2) continue;
      if (Math.abs(p.frame.y - f.frame.y) > 200) continue;
      if (Math.abs(p.frame.x - f.frame.x) > 2.5 * deviceWidth) continue;
      if ((p.stateLabel ?? null) !== (f.stateLabel ?? null)) continue;
      const pg = gray.get(p.key);
      const fg = gray.get(f.key);
      if (!pg || !fg) continue;
      candidates.push({ phoneKey: p.key, fullKey: f.key, similarity: round4(similarity(pg, fg)), accepted: false });
    }
  }
  // Greedy by highest similarity; each screen in at most one pair.
  const used = new Set<string>();
  for (const c of [...candidates].sort((a, b) => b.similarity - a.similarity)) {
    if (c.similarity < threshold || used.has(c.phoneKey) || used.has(c.fullKey)) continue;
    c.accepted = true;
    used.add(c.phoneKey);
    used.add(c.fullKey);
  }
  return candidates.sort((a, b) => b.similarity - a.similarity);
}

/** Screens with the same frame size and dHash distance 0. Returns groups of ≥ 2 keys, in input order. */
export function findDuplicates(screens: { key: string; frame: { width: number; height: number }; hash: string }[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const s of screens) {
    const id = `${Math.round(s.frame.width)}x${Math.round(s.frame.height)}:${s.hash}`;
    groups.set(id, [...(groups.get(id) ?? []), s.key]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

const round4 = (n: number) => Math.round(n * 10000) / 10000;
