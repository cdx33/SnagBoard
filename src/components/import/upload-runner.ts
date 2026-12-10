import { LIMITS } from "@shared/constants";
import type { Manifest, ManifestScreen } from "@shared/package-schema";
import { postJson } from "@/lib/api-client";
import { splitIntoBatches } from "@/lib/import/batches";
import { withRetry } from "@/lib/retry";
import { uploadToStorage } from "@/lib/storage-upload";
import { projectFilePath, type ImportPlan, type RegisterScreen } from "@/lib/import/schemas";
import { designContextFromAnnotations } from "@/lib/import/design-context";

/**
 * Browser upload loop (SPEC §10 step 6): per screen upload image, thumb and annotations straight to
 * storage with signed URLs (4 screens at a time, 3 retries with backoff), register finished screens in batches, then finish.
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

function contentTypeFor(path: string): string {
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".json")) return "application/json";
  return "image/webp";
}

async function uploadFile(projectId: string, packagePath: string, opts: RunImportOptions): Promise<string> {
  const bytes = await opts.read(packagePath);
  const contentType = contentTypeFor(packagePath);
  return withRetry(
    () =>
      uploadToStorage({
        pathname: projectFilePath(projectId, packagePath),
        body: new Blob([bytes], { type: contentType }),
        contentType,
        clientPayload: { projectId },
        signal: opts.signal,
      }),
    opts.signal,
  );
}

async function uploadScreen(s: ManifestScreen, opts: RunImportOptions): Promise<RegisterScreen> {
  const [imageUrl, thumbUrl, annotationsUrl, designContext] = await Promise.all([
    uploadFile(opts.projectId, s.image.path, opts),
    uploadFile(opts.projectId, s.thumb.path, opts),
    uploadFile(opts.projectId, s.annotationsPath, opts),
    opts.read(s.annotationsPath).then(designContextFromAnnotations),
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
    imageHash: s.hash,
    designContext,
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
