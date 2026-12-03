/** Image rules (PACKAGE-FORMAT §1 "Image rules"): scale choice, WebP/PNG, thumbs, dHash, grayscale for similarity. */
import sharp from "sharp";

export const WEBP_MAX = 16000;
export const THUMB_WIDTH = 240;
export const THUMB_MAX_HEIGHT = 480;
export const GRAY_WIDTH = 64;

export type Scale = 1 | 2;

/** `height × 2 > 16000` → scale 1. */
export function chooseScale(frameHeight: number, requested: Scale): Scale {
  return requested === 2 && frameHeight * 2 > WEBP_MAX ? 1 : requested;
}

export interface EncodedScreen {
  data: Buffer;
  ext: "webp" | "png";
  width: number;
  height: number;
}

/** PNG from Figma → WebP q90, or kept as PNG when taller than 16000 px (WebP max is 16383). */
export async function encodeScreen(png: Buffer): Promise<EncodedScreen> {
  const meta = await sharp(png).metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;
  if (height > WEBP_MAX) return { data: png, ext: "png", width, height };
  const data = await sharp(png).webp({ quality: 90 }).toBuffer();
  return { data, ext: "webp", width, height };
}

/** 240 px wide WebP q80, cropped to max 480 px high from the top. */
export async function makeThumb(png: Buffer): Promise<{ data: Buffer; width: number; height: number }> {
  const resized = await sharp(png).resize({ width: THUMB_WIDTH }).png().toBuffer({ resolveWithObject: true });
  const height = Math.min(resized.info.height, THUMB_MAX_HEIGHT);
  const data = await sharp(resized.data)
    .extract({ left: 0, top: 0, width: resized.info.width, height })
    .webp({ quality: 80 })
    .toBuffer();
  return { data, width: resized.info.width, height };
}

/** 64-bit difference hash of the top viewport (`viewportPx` rows), as 16 hex chars. */
export async function dHash(png: Buffer, viewportPx: number): Promise<string> {
  const meta = await sharp(png).metadata();
  const width = meta.width ?? 1;
  const top = Math.max(1, Math.min(meta.height ?? 1, Math.round(viewportPx)));
  const { data } = await sharp(png)
    .extract({ left: 0, top: 0, width, height: top })
    .grayscale()
    .resize(9, 8, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += data[y * 9 + x] > data[y * 9 + x + 1] ? "1" : "0";
  let hex = "";
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

export interface GrayImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/** Grayscale at 64 px width (height keeps the aspect ratio), single channel. */
export async function toGray64(png: Buffer): Promise<GrayImage> {
  const { data, info } = await sharp(png)
    .grayscale()
    .resize({ width: GRAY_WIDTH })
    .extractChannel(0)
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8Array(data) };
}
