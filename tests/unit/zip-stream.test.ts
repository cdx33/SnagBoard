import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { crc32, ZipWriter, zipStream, type ZipEntry } from "@/server/claude/zip-stream";

/** The streaming ZIP writer of Export for Claude: a standard ZIP that jszip (and unzip) read back byte for byte. */

async function collect(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function* entries(list: ZipEntry[]): AsyncGenerator<ZipEntry> {
  for (const e of list) yield e;
}

describe("zip-stream", () => {
  it("computes the standard CRC-32", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("streams text (deflated) and binary (stored) entries that unzip to the same bytes", async () => {
    const png = new Uint8Array(5000).map((_, i) => (i * 31) % 251);
    const text = `# Issues — Café ✓\n${"SNAG-12 · P2 · Price\n".repeat(500)}`;
    const zip = await collect(
      zipStream(
        entries([
          { name: "README.md", data: text, compress: true },
          { name: "images/issues/SNAG-12.png", data: png, compress: false },
          { name: "empty.md", data: "", compress: true },
        ]),
        new Date("2026-12-07T09:05:00Z"),
      ),
    );
    expect(zip.length).toBeLessThan(text.length + png.length); // the text was compressed
    const read = await JSZip.loadAsync(zip, { checkCRC32: true });
    expect(Object.keys(read.files)).toEqual(["README.md", "images/issues/SNAG-12.png", "empty.md"]);
    expect(await read.file("README.md")!.async("string")).toBe(text);
    expect(await read.file("images/issues/SNAG-12.png")!.async("uint8array")).toEqual(png);
    expect(await read.file("empty.md")!.async("string")).toBe("");
  });

  it("refuses the same name twice (an image is never written twice)", () => {
    const z = new ZipWriter();
    z.add({ name: "a.png", data: new Uint8Array([1]), compress: false });
    expect(() => z.add({ name: "a.png", data: new Uint8Array([1]), compress: false })).toThrow(/Duplicate/);
  });

  it("reports an error from the source as a stream error", async () => {
    async function* broken(): AsyncGenerator<ZipEntry> {
      yield { name: "a.md", data: "a", compress: true };
      throw new Error("boom");
    }
    await expect(collect(zipStream(broken()))).rejects.toThrow("boom");
  });
});
