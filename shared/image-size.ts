/**
 * Read width/height from a PNG or WebP header without decoding (PACKAGE-FORMAT §1: "read the header").
 * Works in the browser and in Node. Returns null for unknown or truncated files.
 */
export interface ImageSize {
  width: number;
  height: number;
  format: "png" | "webp";
}

export function readImageSize(bytes: Uint8Array): ImageSize | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (at: number, len: number) => String.fromCharCode(...bytes.subarray(at, at + len));

  // PNG: 8-byte signature, then the IHDR chunk (width, height big-endian at 16 and 20).
  if (bytes.length >= 24 && bytes[0] === 0x89 && ascii(1, 3) === "PNG" && ascii(12, 4) === "IHDR") {
    return { width: view.getUint32(16), height: view.getUint32(20), format: "png" };
  }

  if (bytes.length >= 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const chunk = ascii(12, 4);
    if (chunk === "VP8X") {
      // 24-bit little-endian canvas width-1 / height-1 at 24 and 27.
      const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { width: w, height: h, format: "webp" };
    }
    if (chunk === "VP8L" && bytes[20] === 0x2f) {
      const b = view.getUint32(21, true);
      return { width: (b & 0x3fff) + 1, height: ((b >> 14) & 0x3fff) + 1, format: "webp" };
    }
    if (chunk === "VP8 " && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff, format: "webp" };
    }
  }
  return null;
}
