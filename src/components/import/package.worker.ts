/// Web Worker: parses a .snagpkg.zip off the main thread (B03) and serves its files on request.
import JSZip from "jszip";
import type { Manifest } from "@shared/package-schema";
import { validatePackageFiles } from "@shared/package-validate";

export type WorkerRequest = { type: "load"; id: number; data: ArrayBuffer } | { type: "read"; id: number; path: string };
export type WorkerResponse =
  | { type: "loaded"; id: number; manifest: Manifest | null; errors: string[] }
  | { type: "file"; id: number; bytes: ArrayBuffer | null }
  | { type: "error"; id: number; message: string };

interface WorkerScope {
  onmessage: ((e: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
}
const scope = globalThis as unknown as WorkerScope;

let zip: JSZip | null = null;

async function read(path: string): Promise<Uint8Array | null> {
  const file = zip?.file(path);
  return file ? file.async("uint8array") : null;
}

scope.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === "load") {
      try {
        zip = await JSZip.loadAsync(msg.data);
      } catch {
        scope.postMessage({ type: "loaded", id: msg.id, manifest: null, errors: ["This file is not a valid zip. Choose a .snagpkg.zip made by the packager."] });
        return;
      }
      const { manifest, errors } = await validatePackageFiles(read);
      scope.postMessage({ type: "loaded", id: msg.id, manifest, errors });
    } else {
      const bytes = await read(msg.path);
      if (!bytes) {
        scope.postMessage({ type: "file", id: msg.id, bytes: null });
        return;
      }
      const copy = bytes.slice().buffer;
      scope.postMessage({ type: "file", id: msg.id, bytes: copy }, [copy]);
    }
  } catch (err) {
    scope.postMessage({ type: "error", id: msg.id, message: err instanceof Error ? err.message : "Could not read the package." });
  }
};
