/** Thumbnail sizes (SPEC §11.1): S/M/L per grid, remembered per browser. Pure. */

export const THUMB_SIZES = ["s", "m", "l"] as const;
export type ThumbSize = (typeof THUMB_SIZES)[number];

export const THUMB_SIZE_LABEL: Record<ThumbSize, string> = { s: "S", m: "M", l: "L" };

/** Grids with a size control. Each has its own remembered size. */
export const THUMB_GRIDS = ["wizard", "features", "dashboard"] as const;
export type ThumbGrid = (typeof THUMB_GRIDS)[number];

/** Thumbnail height in CSS px per grid and size. */
export const THUMB_PX: Record<ThumbGrid, Record<ThumbSize, number>> = {
  wizard: { s: 72, m: 120, l: 200 },
  features: { s: 40, m: 72, l: 128 },
  dashboard: { s: 36, m: 56, l: 96 },
};

export const DEFAULT_THUMB_SIZE: ThumbSize = "m";

export const THUMBS_STORAGE_KEY = "snag:thumbs";

/** Parse the stored `{ grid: size }` map leniently. */
export function parseThumbSizes(raw: string | null): Partial<Record<ThumbGrid, ThumbSize>> {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== "object" || v === null) return {};
    const out: Partial<Record<ThumbGrid, ThumbSize>> = {};
    for (const g of THUMB_GRIDS) {
      const s = (v as Record<string, unknown>)[g];
      if (typeof s === "string" && (THUMB_SIZES as readonly string[]).includes(s)) out[g] = s as ThumbSize;
    }
    return out;
  } catch {
    return {};
  }
}
