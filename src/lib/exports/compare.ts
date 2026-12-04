/** Geometry of `compare.png` (SPEC §9): design and build side by side, 600 px each, tiles of ≤ 1600 px. */

export const COMPARE_COLUMN_WIDTH = 600;
export const COMPARE_TILE_MAX_HEIGHT = 1600;

interface Size {
  w: number;
  h: number;
}

/** Height of an image scaled to the column width. */
export const columnHeight = (img: Size): number => Math.max(1, Math.round((img.h * COMPARE_COLUMN_WIDTH) / img.w));

/** Tile count from the stored sizes; the taller of the two columns decides. */
export function compareLayout(design: Size, shot: { width: number; height: number } | null): { totalHeight: number; tileCount: number } {
  const totalHeight = Math.max(columnHeight(design), shot ? columnHeight({ w: shot.width, h: shot.height }) : 0);
  return { totalHeight, tileCount: Math.max(1, Math.ceil(totalHeight / COMPARE_TILE_MAX_HEIGHT)) };
}

/** Rows of tile `tile` (1-based) in the scaled columns. */
export function tileRows(totalHeight: number, tile: number): { top: number; height: number } {
  const top = (tile - 1) * COMPARE_TILE_MAX_HEIGHT;
  return { top, height: Math.min(COMPARE_TILE_MAX_HEIGHT, totalHeight - top) };
}
