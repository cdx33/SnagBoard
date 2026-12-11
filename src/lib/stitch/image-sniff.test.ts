import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { describeImage, sniffImage, unsupportedMessage } from "./image-sniff";
import { partLabel } from "./errors";

const raw = (w: number, h: number) => Buffer.alloc(w * h * 3, 120);
const bytes = (b: Buffer) => new Uint8Array(b.buffer, b.byteOffset, b.byteLength);

async function png(opts: { p3?: boolean; sixteen?: boolean; interlace?: boolean } = {}) {
  let img = opts.sixteen
    ? sharp(new Uint16Array(32 * 24 * 3).fill(30000), { raw: { width: 32, height: 24, channels: 3 } }).toColourspace("rgb16")
    : sharp(raw(32, 24), { raw: { width: 32, height: 24, channels: 3 } });
  if (opts.p3) img = img.withIccProfile("p3");
  return img.png({ progressive: opts.interlace }).toBuffer();
}

describe("sniffImage", () => {
  it("reads an 8-bit PNG", async () => {
    const s = sniffImage(bytes(await png()));
    expect(s).toMatchObject({ kind: "png", width: 32, height: 24, png: { bitDepth: 8, colourType: 2, interlaced: false, profile: false } });
  });

  it("sees a Display P3 profile and 16-bit depth", async () => {
    const s = sniffImage(bytes(await png({ p3: true, sixteen: true })));
    expect(s.png).toMatchObject({ bitDepth: 16, profile: true });
    expect(describeImage(s)).toBe("16-bit PNG with a colour profile");
  });

  it("sees interlacing", async () => {
    expect(sniffImage(bytes(await png({ interlace: true }))).png?.interlaced).toBe(true);
  });

  it("recognises JPEG and WebP", async () => {
    const base = sharp(raw(32, 24), { raw: { width: 32, height: 24, channels: 3 } });
    expect(sniffImage(bytes(await base.clone().jpeg().toBuffer())).kind).toBe("jpeg");
    expect(sniffImage(bytes(await base.clone().webp().toBuffer()))).toMatchObject({ kind: "webp", width: 32, height: 24 });
  });

  it("recognises HEIC / HEIF by the ftyp brand, whatever the name or type says", () => {
    const ftyp = (major: string, ...compat: string[]) => {
      const box = Buffer.alloc(16 + compat.length * 4);
      box.writeUInt32BE(box.length, 0);
      box.write("ftyp", 4, "ascii");
      box.write(major, 8, "ascii");
      compat.forEach((c, i) => box.write(c, 16 + i * 4, "ascii"));
      return { box };
    };
    expect(sniffImage(bytes(ftyp("heic").box))).toEqual({ kind: "heic", brand: "heic" });
    expect(sniffImage(bytes(ftyp("mif1", "heic").box)).kind).toBe("heic");
    expect(sniffImage(bytes(ftyp("msf1").box)).kind).toBe("heic");
    // An MP4 is an ftyp file too, but not an image.
    expect(sniffImage(bytes(ftyp("isom", "mp41").box)).kind).toBe("unknown");
  });

  it("handles garbage, empty and cut-off input", async () => {
    expect(sniffImage(new Uint8Array(0)).kind).toBe("unknown");
    expect(sniffImage(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).kind).toBe("unknown");
    expect(sniffImage(Uint8Array.from(Buffer.from("GIF89a....")) ).kind).toBe("gif");
    const cut = (await png({ p3: true })).subarray(0, 20);
    expect(sniffImage(bytes(cut)).kind).toBe("png");
  });
});

describe("messages", () => {
  it("names the file and the reason", () => {
    expect(unsupportedMessage("IMG_1.HEIC", { kind: "heic", brand: "heic" })).toBe("IMG_1.HEIC: HEIC isn't supported — export as PNG or JPEG.");
    expect(unsupportedMessage("a.gif", { kind: "gif" })).toBe("a.gif isn't a PNG, JPG or WebP image.");
    expect(unsupportedMessage("a.png", { kind: "png" })).toBeNull();
    expect(unsupportedMessage("a.jpg", { kind: "jpeg" })).toBeNull();
  });

  it("labels a part by its 1-based place and its file name", () => {
    expect(partLabel(2, "IMG_0003.png")).toBe("Screenshot 3 (IMG_0003.png)");
    expect(partLabel(0, "Screenshot 1")).toBe("Screenshot 1");
    expect(partLabel(4, "")).toBe("Screenshot 5");
  });
});
