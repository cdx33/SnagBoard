/// <reference lib="webworker" />
import { analyzeParts, type GrayImage, type StitchAnalysis } from "./analyze";
import { describeError } from "./errors";
import { prepareParts, renderParts, type PartInput, type Prepared, type RenderResult } from "./engine";
import type { StitchGeometry } from "./layout";

/**
 * Stitching off the main thread (SPEC §6.1 Stitch): decode + grayscale copies, the overlap / band analysis and the final render.
 * Needs `OffscreenCanvas` and `createImageBitmap` in a worker; without them it answers `unsupported` and the page does the work
 * itself (`browser.ts`).
 */
export type WorkerRequest =
  | { op: "analyze"; grays: GrayImage[] }
  | { op: "prepare"; inputs: PartInput[] }
  | { op: "render"; inputs: PartInput[]; geometry: StitchGeometry };

export type WorkerResponse =
  | { ok: true; value: StitchAnalysis | Prepared | RenderResult }
  | { ok: false; unsupported?: boolean; error: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;

function supported(): string | null {
  if (typeof OffscreenCanvas === "undefined") return "no OffscreenCanvas in workers";
  if (typeof createImageBitmap !== "function") return "no createImageBitmap in workers";
  if (typeof OffscreenCanvas.prototype.convertToBlob !== "function") return "no OffscreenCanvas.convertToBlob";
  try {
    if (!new OffscreenCanvas(1, 1).getContext("2d", { colorSpace: "srgb" })) return "no 2D context in workers";
  } catch (e) {
    return `no 2D context in workers (${describeError(e).message})`;
  }
  return null;
}

const reply = (res: WorkerResponse, transfer: Transferable[] = []) => scope.postMessage(res, transfer);

scope.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const req = e.data;
  try {
    if (req.op === "analyze") return reply({ ok: true, value: analyzeParts(req.grays) });
    const missing = supported();
    if (missing) return reply({ ok: false, unsupported: true, error: missing });
    if (req.op === "prepare") {
      const value = await prepareParts(req.inputs);
      return reply({ ok: true, value }, value.grays.map((g) => g.data.buffer as ArrayBuffer));
    }
    return reply({ ok: true, value: await renderParts(req.inputs, req.geometry) });
  } catch (err) {
    reply({ ok: false, error: describeError(err).message });
  }
};
