import "server-only";

/**
 * Tiny 5×7 pixel font drawn as SVG rectangles. Server images must not depend on system fonts (a
 * serverless runtime has none), so the few labels on `compare.png` are drawn from these bitmaps.
 */
const GLYPHS: Record<string, string[]> = {
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
};

const COLS = 5;
const ROWS = 7;
const GAP = 1;

export function pixelTextSize(text: string, scale: number): { width: number; height: number } {
  return { width: Math.max(0, text.length * (COLS + GAP) - GAP) * scale, height: ROWS * scale };
}

/** SVG `<rect>` elements for `text` (upper case letters of the font above and spaces) at (x, y). */
export function pixelText(text: string, x: number, y: number, scale: number, fill: string): string {
  const rects: string[] = [];
  [...text.toUpperCase()].forEach((ch, index) => {
    const glyph = GLYPHS[ch];
    if (!glyph) return;
    glyph.forEach((row, r) => {
      [...row].forEach((bit, c) => {
        if (bit === "1") rects.push(`<rect x="${x + (index * (COLS + GAP) + c) * scale}" y="${y + r * scale}" width="${scale}" height="${scale}" fill="${fill}"/>`);
      });
    });
  });
  return rects.join("");
}

/** A dark label chip with white pixel text, top-left at (x, y). Returns the SVG and its size. */
export function labelChip(text: string, x: number, y: number, scale = 2): { svg: string; width: number; height: number } {
  const t = pixelTextSize(text, scale);
  const pad = 4 * scale;
  const width = t.width + 2 * pad;
  const height = t.height + 2 * pad;
  return {
    svg: `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${scale}" fill="#111827" fill-opacity="0.85"/>${pixelText(text, x + pad, y + pad, scale, "#ffffff")}`,
    width,
    height,
  };
}
