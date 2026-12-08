import "server-only";
import { deflateRawSync } from "node:zlib";

/**
 * A small streaming ZIP writer (SPEC §9.2): each entry is compressed on its own (text deflated, PNG stored) and written
 * as soon as it is ready, so the download starts at once and memory holds one entry at a time. No ZIP64 (< 4 GB).
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export interface ZipEntry {
  name: string;
  data: Uint8Array | string;
  /** Deflate (text); false = store (PNG is already compressed). */
  compress: boolean;
}

function dosTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getUTCHours() << 11) | (d.getUTCMinutes() << 5) | Math.floor(d.getUTCSeconds() / 2),
    date: ((Math.max(1980, d.getUTCFullYear()) - 1980) << 9) | ((d.getUTCMonth() + 1) << 5) | d.getUTCDate(),
  };
}

interface Written {
  name: Uint8Array;
  crc: number;
  csize: number;
  size: number;
  method: number;
  offset: number;
}

export class ZipWriter {
  private offset = 0;
  private readonly entries: Written[] = [];
  private readonly names = new Set<string>();
  private readonly stamp: { time: number; date: number };

  constructor(at: Date = new Date()) {
    this.stamp = dosTime(at);
  }

  /** The bytes of one entry (local header + data). Names must be unique. */
  add(entry: ZipEntry): Uint8Array {
    if (this.names.has(entry.name)) throw new Error(`Duplicate ZIP entry: ${entry.name}`);
    this.names.add(entry.name);
    const raw = typeof entry.data === "string" ? new TextEncoder().encode(entry.data) : entry.data;
    const body = entry.compress ? new Uint8Array(deflateRawSync(raw, { level: 9 })) : raw;
    const name = new TextEncoder().encode(entry.name);
    const crc = crc32(raw);
    const method = entry.compress ? 8 : 0;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(20, 4);
    head.writeUInt16LE(0x0800, 6); // UTF-8 names
    head.writeUInt16LE(method, 8);
    head.writeUInt16LE(this.stamp.time, 10);
    head.writeUInt16LE(this.stamp.date, 12);
    head.writeUInt32LE(crc, 14);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(raw.length, 22);
    head.writeUInt16LE(name.length, 26);
    head.writeUInt16LE(0, 28);
    const out = Buffer.concat([head, name, body]);
    this.entries.push({ name, crc, csize: body.length, size: raw.length, method, offset: this.offset });
    this.offset += out.length;
    return out;
  }

  /** Central directory + end record. */
  finish(): Uint8Array {
    const parts: Buffer[] = [];
    let size = 0;
    for (const e of this.entries) {
      const h = Buffer.alloc(46);
      h.writeUInt32LE(0x02014b50, 0);
      h.writeUInt16LE(20, 4);
      h.writeUInt16LE(20, 6);
      h.writeUInt16LE(0x0800, 8);
      h.writeUInt16LE(e.method, 10);
      h.writeUInt16LE(this.stamp.time, 12);
      h.writeUInt16LE(this.stamp.date, 14);
      h.writeUInt32LE(e.crc, 16);
      h.writeUInt32LE(e.csize, 20);
      h.writeUInt32LE(e.size, 24);
      h.writeUInt16LE(e.name.length, 28);
      h.writeUInt32LE(e.offset, 42);
      parts.push(h, Buffer.from(e.name));
      size += 46 + e.name.length;
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(size, 12);
    end.writeUInt32LE(this.offset, 16);
    return Buffer.concat([...parts, end]);
  }

  get bytesWritten(): number {
    return this.offset;
  }
}

/** A pull-based stream of the ZIP of `entries` (produced lazily, one at a time). */
export function zipStream(entries: AsyncIterable<ZipEntry>, at?: Date): ReadableStream<Uint8Array> {
  const zip = new ZipWriter(at);
  const it = entries[Symbol.asyncIterator]();
  let done = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (done) return;
      try {
        const next = await it.next();
        if (next.done) {
          done = true;
          controller.enqueue(zip.finish());
          controller.close();
          return;
        }
        controller.enqueue(zip.add(next.value));
      } catch (err) {
        done = true;
        controller.error(err);
      }
    },
    async cancel() {
      done = true;
      await it.return?.();
    },
  });
}
