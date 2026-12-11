import { analyzeParts, type GrayImage, type StitchAnalysis } from "./analyze";
import { describeError } from "./errors";
import { prepareParts, renderParts, type PartInput, type Prepared, type RenderResult } from "./engine";
import type { StitchGeometry } from "./layout";
import type { WorkerRequest, WorkerResponse } from "./stitch.worker";

/**
 * Browser side of stitching (SPEC §6.1 Stitch): decode, grayscale copies, analysis, final render. No server work. Each step runs in
 * a Worker when the browser can (module workers + OffscreenCanvas), and on the main thread otherwise — also when the worker
 * fails, so a Safari quirk costs speed, not the feature. The main-thread path is the one that names a file that can't be read.
 */

export { StitchDecodeError, StitchError } from "./errors";
export type { PartInput, Prepared, RenderResult } from "./engine";

function workerAvailable(): boolean {
  return typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined";
}

let announced = false;
function fallBack(step: string, reason: string) {
  if (announced) return;
  announced = true;
  console.info(`[stitch] worker unavailable for ${step}, using the main thread: ${reason}`);
}

/** One request to a fresh worker; rejects when the worker is missing, unsupported, fails or takes longer than `timeoutMs`. */
function callWorker<T>(req: WorkerRequest, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./stitch.worker.ts", import.meta.url), { type: "module" });
    } catch (e) {
      reject(e);
      return;
    }
    const done = (settle: () => void) => {
      clearTimeout(timer);
      worker.terminate();
      settle();
    };
    const timer = setTimeout(() => done(() => reject(new Error(`no answer in ${timeoutMs / 1000} s`))), timeoutMs);
    worker.onmessage = (e: MessageEvent<WorkerResponse>) =>
      done(() => (e.data.ok ? resolve(e.data.value as T) : reject(new Error(e.data.error))));
    worker.onerror = (e) => done(() => reject(new Error(e.message || "the worker failed to start")));
    worker.postMessage(req);
  });
}

async function inWorker<T>(step: string, req: WorkerRequest, timeoutMs: number): Promise<T | null> {
  if (!workerAvailable()) {
    fallBack(step, "no Worker / OffscreenCanvas");
    return null;
  }
  try {
    return await callWorker<T>(req, timeoutMs);
  } catch (e) {
    fallBack(step, describeError(e).message);
    return null;
  }
}

/** Decodes every screenshot (sizes + grayscale copies at the first one's width). Throws a `StitchDecodeError` naming the file. */
export async function prepare(inputs: readonly PartInput[]): Promise<Prepared> {
  return (await inWorker<Prepared>("decoding", { op: "prepare", inputs: [...inputs] }, 90_000)) ?? prepareParts(inputs);
}

/** The overlap / band analysis; tiny, so a quick worker timeout. */
export async function analyze(grays: GrayImage[]): Promise<StitchAnalysis> {
  return (await inWorker<StitchAnalysis>("the analysis", { op: "analyze", grays }, 10_000)) ?? analyzeParts(grays);
}

/** Aspect ratios more than 2 % apart: "Screenshot 3 has a different size — scaled to match". */
export function sizeWarnings(parts: readonly { width: number; height: number }[]): string[] {
  const first = parts[0];
  if (!first) return [];
  const ratio = first.width / first.height;
  return parts.flatMap((p, i) =>
    i > 0 && Math.abs(p.width / p.height - ratio) / ratio > 0.02 ? [`Screenshot ${i + 1} has a different size — scaled to match.`] : [],
  );
}

/** Draws the stitched image and encodes it: PNG, else WebP, else JPEG — whichever fits 15 MB first. */
export async function renderStitch(inputs: readonly PartInput[], g: StitchGeometry): Promise<RenderResult> {
  const viaWorker = await inWorker<RenderResult>("the final image", { op: "render", inputs: [...inputs], geometry: g }, 120_000);
  return viaWorker ?? renderParts(inputs, g);
}
