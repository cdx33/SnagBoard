import sharp from "sharp";

/**
 * Test-time image fixtures for the stitch format specs (B18.2): iOS-Simulator-shaped screenshots (1290 × 2796, Display P3,
 * 8 or 16 bit), plain PNG / JPEG / WebP, a HEIC-looking file and a damaged PNG. Generated with `sharp`, nothing is committed.
 *
 * The long "page" is made of random flat-colour blocks in rows of random height, not per-pixel noise, so a 16-bit PNG
 * stays far below the 15 MB upload limit while every row is still distinct enough for the overlap match.
 */

export const W = 1290;
export const VIEWPORT = 2796;
export const STATUS = 162;
export const TAB = 240;
export const INNER = VIEWPORT - STATUS - TAB; // 2394

export type Kind = "png" | "png-p3" | "png-p3-16bit" | "jpeg" | "jpeg-p3" | "webp" | "webp-p3";

export const KINDS: Record<Kind, { ext: string; mime: string; lossy: boolean; label: string }> = {
  png: { ext: "png", mime: "image/png", lossy: false, label: "PNG (sRGB)" },
  "png-p3": { ext: "png", mime: "image/png", lossy: false, label: "PNG, Display P3 (Simulator)" },
  "png-p3-16bit": { ext: "png", mime: "image/png", lossy: false, label: "PNG, Display P3, 16-bit" },
  jpeg: { ext: "jpg", mime: "image/jpeg", lossy: true, label: "JPEG" },
  "jpeg-p3": { ext: "jpg", mime: "image/jpeg", lossy: true, label: "JPEG, Display P3" },
  webp: { ext: "webp", mime: "image/webp", lossy: true, label: "WebP" },
  "webp-p3": { ext: "webp", mime: "image/webp", lossy: true, label: "WebP, Display P3" },
};

export interface Shot {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const pages = new Map<number, Buffer>();

/** The whole page, RGB 8-bit: status bar, textured content, tab bar. Cached per height. */
function page(height: number): Buffer {
  const cached = pages.get(height);
  if (cached) return cached;
  const rand = rng(11);
  const px = Buffer.alloc(W * height * 3);
  const row = Buffer.alloc(W * 3);
  const paint = (from: number, to: number, r: number, g: number, b: number) => {
    for (let x = from; x < to; x++) {
      row[x * 3] = r;
      row[x * 3 + 1] = g;
      row[x * 3 + 2] = b;
    }
  };
  let y = 0;
  while (y < height) {
    const h = 3 + Math.floor(rand() * 7);
    if (y < STATUS) {
      paint(0, W, 250, 250, 250);
      if (y > 60 && y < 110) paint(60, 210, 20, 20, 20);
    } else if (y >= height - TAB) {
      paint(0, W, 245, 245, 250);
      const cell = 129;
      for (let x = 0; x < W; x += cell) if ((x / cell + Math.floor(y / 60)) % 2) paint(x, Math.min(W, x + cell), 40, 40, 60);
    } else {
      paint(0, W, 235, 235, 235);
      let x = 0;
      while (x < W) {
        const w = 20 + Math.floor(rand() * 260);
        paint(x, Math.min(W, x + w), 40 + Math.floor(rand() * 200), 40 + Math.floor(rand() * 200), 40 + Math.floor(rand() * 200));
        x += w + Math.floor(rand() * 40);
      }
    }
    const end = Math.min(height, y + h, y < STATUS ? STATUS : y >= height - TAB ? height : height - TAB);
    for (let r = y; r < end; r++) row.copy(px, r * W * 3);
    y = end;
  }
  pages.set(height, px);
  return px;
}

/** Screenshot at scroll `s`: the page's status bar, content from STATUS + s, the page's tab bar (RGB 8-bit, W × VIEWPORT). */
function raw(scroll: number, height: number): Buffer {
  const p = page(height);
  const out = Buffer.alloc(W * VIEWPORT * 3);
  const row = W * 3;
  p.copy(out, 0, 0, STATUS * row);
  p.copy(out, STATUS * row, (STATUS + scroll) * row, (STATUS + scroll + INNER) * row);
  p.copy(out, (STATUS + INNER) * row, (height - TAB) * row, height * row);
  return out;
}

async function encode(rgb: Buffer, kind: Kind): Promise<Buffer> {
  const p3 = kind.includes("p3");
  if (kind === "png-p3-16bit") {
    const wide = new Uint16Array(rgb.length);
    for (let i = 0; i < rgb.length; i++) wide[i] = rgb[i]! * 257;
    // The raw depth comes from the typed array: a Uint16Array is read as 16-bit samples.
    return sharp(wide, { raw: { width: W, height: VIEWPORT, channels: 3 } })
      .toColourspace("rgb16")
      .withIccProfile("p3")
      .png()
      .toBuffer();
  }
  let img = sharp(rgb, { raw: { width: W, height: VIEWPORT, channels: 3 } });
  if (p3) img = img.withIccProfile("p3");
  if (kind.startsWith("png")) return img.png().toBuffer();
  if (kind.startsWith("jpeg")) return img.jpeg({ quality: 92, chromaSubsampling: "4:4:4" }).toBuffer();
  return img.webp({ quality: 92 }).toBuffer();
}

/** Page height for the given scroll offsets: the last screenshot ends exactly where the page's tab bar starts. */
export const pageHeight = (scrolls: readonly number[]) => scrolls[scrolls.length - 1]! + VIEWPORT;

/** The overlap the app should detect between screenshot i and i + 1 (stitched px; every part is 1290 px wide). */
export const expectedOverlap = (scrolls: readonly number[], i: number) => INNER - (scrolls[i + 1]! - scrolls[i]!);

/** Screenshots of one page, one per scroll offset, all of the same kind (or `kinds[i]` when given). */
export async function shots(kinds: Kind | readonly Kind[], scrolls: readonly number[]): Promise<Shot[]> {
  const height = pageHeight(scrolls);
  return Promise.all(
    scrolls.map(async (s, i) => {
      const kind = typeof kinds === "string" ? kinds : kinds[i % kinds.length]!;
      const { ext, mime } = KINDS[kind];
      return { name: `Simulator Screenshot ${i + 1}.${ext}`, mimeType: mime, buffer: await encode(raw(s, height), kind) };
    }),
  );
}

/** Bytes that start like a HEIC file (ISO-BMFF `ftyp` box, brand `heic`); the app only has to recognise and refuse it. */
export function heicLike(): Buffer {
  const ftyp = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.from([0, 0, 0, 0]), Buffer.from("mif1heic")]);
  return Buffer.concat([ftyp, Buffer.from([0, 0, 0, 16]), Buffer.from("meta"), Buffer.alloc(8), Buffer.alloc(2048, 7)]);
}

/** A PNG with a valid signature and header whose image data is garbage: every decoder rejects it. */
export async function damagedPng(): Promise<Buffer> {
  const real = await sharp({ create: { width: 64, height: 64, channels: 3, background: "#336699" } }).png().toBuffer();
  const header = real.subarray(0, 8 + 25); // signature + IHDR chunk
  return Buffer.concat([header, Buffer.alloc(3000, 0x5a)]);
}
