/// <reference lib="webworker" />
import { analyzeParts, type GrayImage } from "./analyze";

/** Runs the overlap / band analysis off the main thread (SPEC §6.1 Stitch). */
const scope = self as unknown as DedicatedWorkerGlobalScope;
scope.onmessage = (e: MessageEvent<GrayImage[]>) => {
  scope.postMessage(analyzeParts(e.data));
};
