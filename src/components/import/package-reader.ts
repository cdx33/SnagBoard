import type { Manifest } from "@shared/package-schema";
import type { WorkerRequest, WorkerResponse } from "./package.worker";

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
type Pending = { resolve: (r: WorkerResponse) => void; reject: (e: Error) => void };

/** Promise wrapper around the package worker: validate once, then read files by path. */
export class PackageReader {
  private worker: Worker;
  private nextId = 1;
  private pending = new Map<number, Pending>();

  constructor() {
    this.worker = new Worker(new URL("./package.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
      const p = this.pending.get(e.data.id);
      if (!p) return;
      this.pending.delete(e.data.id);
      if (e.data.type === "error") p.reject(new Error(e.data.message));
      else p.resolve(e.data);
    };
    this.worker.onerror = () => {
      this.pending.forEach((p) => p.reject(new Error("The package reader stopped. Reload the page and try again.")));
      this.pending.clear();
    };
  }

  private send(req: WithoutId<WorkerRequest>, transfer: Transferable[] = []): Promise<WorkerResponse> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...req, id } as WorkerRequest, transfer);
    });
  }

  async load(data: ArrayBuffer): Promise<{ manifest: Manifest | null; errors: string[] }> {
    const res = await this.send({ type: "load", data }, [data]);
    if (res.type !== "loaded") throw new Error("Unexpected reply from the package reader.");
    return { manifest: res.manifest, errors: res.errors };
  }

  async read(path: string): Promise<ArrayBuffer> {
    const res = await this.send({ type: "read", path });
    if (res.type !== "file" || !res.bytes) throw new Error(`${path} is missing from the package.`);
    return res.bytes;
  }

  dispose(): void {
    this.worker.terminate();
    this.pending.forEach((p) => p.reject(new Error("Cancelled.")));
    this.pending.clear();
  }
}

/** Downloads a URL into memory with byte progress (inbox packages come straight from storage). */
export async function downloadWithProgress(url: string, onProgress: (loaded: number, total: number | null) => void): Promise<ArrayBuffer> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok || !res.body) throw new Error(`Could not download the package (${res.status}). Try again.`);
  const total = Number(res.headers.get("content-length")) || null;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress(loaded, total);
  }
  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out.buffer;
}
