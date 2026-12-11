import { readImageSize } from "@shared/image-size";

/**
 * What a file really is, from its first bytes (B18.2). `file.type` and the extension are not reliable (empty or
 * `application/octet-stream` from some drops and pastes, `.HEIC` on a file Safari calls `image/jpeg`), so the stitch tray and
 * the build-shot upload decide by content. Pure: no DOM, used by the browser, the diagnostics log and the unit tests.
 */

/** Bytes to read from the start of a file: enough for the PNG chunks before the image data (colour profile included). */
export const SNIFF_BYTES = 65_536;

export type ImageKind = "png" | "jpeg" | "webp" | "heic" | "gif" | "unknown";

export interface PngInfo {
  bitDepth: number;
  /** 0 grey, 2 RGB, 3 palette, 4 grey + alpha, 6 RGBA. */
  colourType: number;
  interlaced: boolean;
  /** A colour profile chunk (`iCCP`, e.g. Display P3), or the newer `cICP` signal, is present. */
  profile: boolean;
}

export interface ImageSniff {
  kind: ImageKind;
  /** Pixel size when the header says (PNG, WebP). */
  width?: number;
  height?: number;
  png?: PngInfo;
  /** HEIC / HEIF `ftyp` brand. */
  brand?: string;
}

/** Major or compatible brands of HEIC / HEIF files (iPhone photos are `heic`; `mif1` is the generic HEIF brand). */
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"]);

const ascii = (b: Uint8Array, at: number, len: number) => String.fromCharCode(...b.subarray(at, at + len));

function pngInfo(b: Uint8Array): PngInfo | undefined {
  if (b.length < 29) return undefined;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const info: PngInfo = { bitDepth: b[24]!, colourType: b[25]!, interlaced: b[28] === 1, profile: false };
  let at = 33; // after the signature (8) and IHDR (4 length + 4 type + 13 data + 4 CRC)
  while (at + 8 <= b.length) {
    const length = view.getUint32(at);
    const type = ascii(b, at + 4, 4);
    if (type === "iCCP" || type === "cICP") info.profile = true;
    if (type === "IDAT" || type === "IEND") break;
    at += 12 + length;
  }
  return info;
}

export function sniffImage(bytes: Uint8Array): ImageSniff {
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG") {
    const size = readImageSize(bytes);
    return { kind: "png", ...(size ? { width: size.width, height: size.height } : {}), png: pngInfo(bytes) };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { kind: "jpeg" };
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    const size = readImageSize(bytes);
    return { kind: "webp", ...(size ? { width: size.width, height: size.height } : {}) };
  }
  if (bytes.length >= 4 && ascii(bytes, 0, 3) === "GIF") return { kind: "gif" };
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    // ISO base media: the major brand, then 4-byte compatible brands up to the end of the box.
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const end = Math.min(bytes.length, Math.max(16, view.getUint32(0)));
    const brands = [ascii(bytes, 8, 4)];
    for (let at = 16; at + 4 <= end; at += 4) brands.push(ascii(bytes, at, 4));
    const brand = brands.find((x) => HEIC_BRANDS.has(x));
    if (brand) return { kind: "heic", brand };
  }
  return { kind: "unknown" };
}

/** Kinds the app stores as build shots (SPEC §6.1) and the MIME type to tell a decoder. */
export const ACCEPTED_MIME: Partial<Record<ImageKind, "image/png" | "image/jpeg" | "image/webp">> = {
  png: "image/png",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

/** What to tell the user about a file the app can't take (`name: …`), or null when it is a PNG / JPEG / WebP. */
export function unsupportedMessage(name: string, sniff: ImageSniff): string | null {
  if (ACCEPTED_MIME[sniff.kind]) return null;
  if (sniff.kind === "heic") return `${name}: HEIC isn't supported — export as PNG or JPEG.`;
  return `${name} isn't a PNG, JPG or WebP image.`;
}

/** A short plain description for the log and for "the browser couldn't decode this …" ("16-bit PNG with a colour profile"). */
export function describeImage(sniff: ImageSniff): string {
  if (sniff.kind !== "png" || !sniff.png) return sniff.kind === "unknown" ? "file" : sniff.kind.toUpperCase();
  const bits: string[] = [];
  if (sniff.png.bitDepth === 16) bits.push("16-bit");
  if (sniff.png.interlaced) bits.push("interlaced");
  const base = [...bits, "PNG"].join(" ");
  return sniff.png.profile ? `${base} with a colour profile` : base;
}
