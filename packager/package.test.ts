import JSZip from "jszip";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { inboxInfoSchema } from "@shared/inbox-schema";
import { readImageSize } from "@shared/image-size";
import { chooseScale, dHash, encodeScreen, makeThumb } from "./images";
import { buildInboxInfo, importUrl } from "./publish";
import { buildSample } from "./sample";
import { checkPackageZip } from "./zip";

describe("images", () => {
  it("chooses scale 1 for tall frames", () => {
    expect(chooseScale(932, 2)).toBe(2);
    expect(chooseScale(8001, 2)).toBe(1);
    expect(chooseScale(932, 1)).toBe(1);
  });

  it("encodes WebP, makes cropped thumbs and a 16-hex dHash; header reader agrees with sharp", async () => {
    const png = await sharp({ create: { width: 860, height: 3000, channels: 3, background: "#C5587A" } }).png().toBuffer();
    const screen = await encodeScreen(png);
    expect(screen).toMatchObject({ ext: "webp", width: 860, height: 3000 });
    expect(readImageSize(screen.data)).toEqual({ width: 860, height: 3000, format: "webp" });
    expect(readImageSize(png)).toEqual({ width: 860, height: 3000, format: "png" });
    const thumb = await makeThumb(png);
    expect([thumb.width, thumb.height]).toEqual([240, 480]);
    expect(readImageSize(thumb.data)).toMatchObject({ width: 240, height: 480 });
    expect(await dHash(png, 1864)).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe("sample package round-trip", () => {
  it("validates with the shared schema and has the expected pair and duplicate", async () => {
    const { zip, manifest } = await buildSample();
    expect(zip.byteLength).toBeLessThan(1024 * 1024);
    const check = await checkPackageZip(zip);
    expect(check.errors).toEqual([]);
    expect(manifest.categories).toHaveLength(3);
    expect(manifest.screens).toHaveLength(6);
    expect(manifest.variantGroups.map((v) => [v.phoneKey, v.fullKey])).toEqual([["101-3", "101-4"]]);
    expect(manifest.duplicateGroups.map((d) => d.screenKeys)).toEqual([["101-5", "101-6"]]);
  });

  it("reports missing files and wrong image sizes", async () => {
    const { zip } = await buildSample();
    const broken = await JSZip.loadAsync(zip);
    broken.remove("thumbs/101-1.webp");
    broken.file("screens/101-2.webp", await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).webp().toBuffer());
    const check = await checkPackageZip(await broken.generateAsync({ type: "uint8array" }));
    expect(check.errors.some((e) => e.includes("thumbs/101-1.webp is missing"))).toBe(true);
    expect(check.errors.some((e) => e.includes("screens/101-2.webp is 10×10"))).toBe(true);
  });

  it("rejects a manifest from another packager version", async () => {
    const zip = new JSZip();
    zip.file("manifest.json", JSON.stringify({ format: "snagpkg", version: 2 }));
    const check = await checkPackageZip(await zip.generateAsync({ type: "uint8array" }));
    expect(check.errors[0]).toContain("different packager version");
  });
});

describe("inbox info", () => {
  it("matches the shared inbox schema", async () => {
    const { manifest } = await buildSample();
    const info = buildInboxInfo(manifest, "sample-app-20261203-1200.snagpkg.zip", 44000, "https://x.public.blob.vercel-storage.com/inbox/pkg_sample0001/sample.snagpkg.zip");
    expect(inboxInfoSchema.parse(info)).toEqual(info);
    expect(info).toMatchObject({ packageId: "pkg_sample0001", name: "Sample app — App Design", screens: 6, size: 44000 });
    expect(importUrl("https://snag.example.com/", "pkg_1")).toBe("https://snag.example.com/import?inbox=pkg_1");
  });
});
