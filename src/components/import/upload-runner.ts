import { upload } from "@vercel/blob/client";
import { LIMITS } from "@shared/constants";
import type { Manifest, ManifestScreen } from "@shared/package-schema";
import { postJson } from "@/lib/api-client";
import { splitIntoBatches } from "@/lib/import/batches";
import { projectBlobPath, type ImportPlan, type RegisterScreen } from "@/lib/import/schemas";

/**
 * Browser upload loop (SPEC §10 step 6): per screen upload image, thumb and annotations straight to
 * Blob (4 screens at a time, 3 retries with backoff), register finished screens in batches, then finish.
 * Idempotent: screens already registered are skipped; paths are fixed and overwritable.
 */

export interface ImportProgress {
  phase: "uploading" | "finishing";
  done: number;
  total: number;
}

export interface RunImportOptions {
  projectId: string;
  manifest: Manifest;
  plan: ImportPlan;
  registeredKeys: readonly string[];
  read: (path: string) => Promise<ArrayBuffer>;
  signal: AbortSignal;
  onProgress: (p: ImportProgress) => void;
}

const REGISTER_EVERY = 10;
const MULTIPART_FROM_BYTES = 8 * 1024 * 1024;

function contentTypeFor(path: string): string {
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".json")) return "application/json";
  return "image/webp";
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      reject(signal.reason);
    }, { once: true });
  });
}

/** Runs `fn` with up to `retries` retries (backoff 0.5 s, 1.5 s, 4.5 s). Never retries after abort. */
export async function withRetry<T>(fn: () => Promise<T>, signal: AbortSignal, retries: number = LIMITS.uploadRetries): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      return await fn();
    } catch (err) {
      if (signal.aborted || attempt >= retries) throw err;
      await sleep(500 * 3 ** attempt, signal);
    }
  }
}

async function uploadFile(projectId: string, packagePath: string, opts: RunImportOptions): Promise<string> {
  const bytes = await opts.read(packagePath);
  const contentType = contentTypeFor(packagePath);
  const result = await withRetry(
    () =>
      upload(projectBlobPath(projectId, packagePath), new Blob([bytes], { type: contentType }), {
        access: "public",
        handleUploadUrl: "/api/blob/upload",
        clientPayload: JSON.stringify({ projectId }),
        contentType,
        multipart: bytes.byteLength >= MULTIPART_FROM_BYTES,
        abortSignal: opts.signal,
      }),
    opts.signal,
  );
  return result.url;
}

async function uploadScreen(s: ManifestScreen, opts: RunImportOptions): Promise<RegisterScreen> {
  const [imageUrl, thumbUrl, annotationsUrl] = await Promise.all([
    uploadFile(opts.projectId, s.image.path, opts),
    uploadFile(opts.projectId, s.thumb.path, opts),
    uploadFile(opts.projectId, s.annotationsPath, opts),
  ]);
  return {
    key: s.key,
    figmaNodeId: s.figmaNodeId,
    figmaName: s.figmaName,
    displayName: s.displayName,
    stateLabel: s.stateLabel,
    frameW: s.frame.width,
    frameH: s.frame.height,
    imageUrl,
    imageW: s.image.width,
    imageH: s.image.height,
    imageScale: s.image.scale,
    thumbUrl,
    thumbW: s.thumb.width,
    thumbH: s.thumb.height,
    annotationsUrl,
  };
}

export async function runImport(opts: RunImportOptions): Promise<{ slug: string }> {
  const { projectId, manifest, plan, signal } = opts;
  const byKey = new Map(manifest.screens.map((s) => [s.key, s]));
  const registered = new Set(opts.registeredKeys);
  const todo = plan.screens.filter((p) => !registered.has(p.key)).map((p) => {
    const s = byKey.get(p.key);
    if (!s) throw new Error(`Screen ${p.key} is not in this package. Choose the same package you started with.`);
    return s;
  });

  const total = plan.screens.length;
  let done = total - todo.length;
  opts.onProgress({ phase: "uploading", done, total });

  let pending: RegisterScreen[] = [];
  let registerChain: Promise<void> = Promise.resolve();
  const register = (items: RegisterScreen[]) => {
    registerChain = registerChain.then(async () => {
      for (const batch of splitIntoBatches(items, LIMITS.registerBatchBytes)) {
        await withRetry(() => postJson(`/api/projects/${projectId}/screens`, { screens: batch }, { signal }), signal);
      }
    });
    return registerChain;
  };

  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      signal.throwIfAborted();
      const screen = todo[next++]!;
      pending.push(await uploadScreen(screen, opts));
      done++;
      opts.onProgress({ phase: "uploading", done, total });
      if (pending.length >= REGISTER_EVERY) {
        const items = pending;
        pending = [];
        await register(items);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(LIMITS.uploadConcurrency, todo.length) }, worker));
  if (pending.length > 0) await register(pending);
  await registerChain;

  opts.onProgress({ phase: "finishing", done: total, total });
  return withRetry(() => postJson<{ slug: string }>(`/api/projects/${projectId}/finish`, undefined, { signal }), signal);
}
