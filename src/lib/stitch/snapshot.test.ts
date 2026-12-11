import { describe, expect, it, vi } from "vitest";
import { snapshotFiles } from "./snapshot";

/** A file that can be read only until `expire()` is called — like a pasted or dragged temporary file after the event. */
function temporary(name: string, bytes: number[]) {
  const file = new File([new Uint8Array(bytes)], name, { type: "image/png", lastModified: 42 });
  let live = true;
  const gone = () => Promise.reject(new DOMException("A requested file or directory could not be found", "NotFoundError"));
  const read = file.arrayBuffer.bind(file);
  file.arrayBuffer = () => (live ? read() : gone());
  return { file, expire: () => (live = false) };
}

describe("snapshotFiles", () => {
  it("copies the bytes, name, type and date; the copy stays readable after the original is gone", async () => {
    const a = temporary("IMG_1.png", [1, 2, 3]);
    const pending = snapshotFiles([a.file]); // the read is started synchronously…
    a.expire(); // …so the file can disappear right after the event
    const { files, problems } = await pending;
    expect(problems).toEqual([]);
    expect(files).toHaveLength(1);
    expect(files[0]).not.toBe(a.file);
    expect(files[0]!.name).toBe("IMG_1.png");
    expect(files[0]!.type).toBe("image/png");
    expect(files[0]!.lastModified).toBe(42);
    expect([...new Uint8Array(await files[0]!.arrayBuffer())]).toEqual([1, 2, 3]);
  });

  it("names a file that cannot be read, keeps the others in order", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ok1 = temporary("a.png", [1]);
    const bad = temporary("Screenshot 2026-12-11 at 10.00.00.png", [2]);
    const ok2 = temporary("c.png", [3]);
    bad.expire();
    const { files, problems } = await snapshotFiles([ok1.file, bad.file, ok2.file]);
    expect(files.map((f) => f.name)).toEqual(["a.png", "c.png"]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("Screenshot 2026-12-11 at 10.00.00.png");
  });

  it("calls a nameless pasted file 'Pasted screenshot' in the error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = temporary("", [1]);
    bad.expire();
    const { files, problems } = await snapshotFiles([bad.file]);
    expect(files).toEqual([]);
    expect(problems[0]).toContain("Pasted screenshot");
  });
});
