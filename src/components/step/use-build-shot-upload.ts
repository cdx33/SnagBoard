"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { mutate } from "swr";
import { LIMITS, type Platform } from "@shared/constants";
import { useDisplayName } from "@/hooks/use-display-name";
import { postJson } from "@/lib/api-client";
import { withRetry } from "@/lib/retry";
import { uploadToStorage } from "@/lib/storage-upload";
import { ASPECT_WARNING, hasAspectWarning } from "@/lib/step/aspect";
import { buildShotPartPath, buildShotPath, isBuildShotType, type BuildShotType } from "@/lib/step/build-shot";
import type { BuildShotStitch, StitchPart } from "@/lib/stitch/types";
import type { StepBuildShot, StepScreen } from "@/lib/step/types";

async function imageSize(file: File): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

/** A stitched shot ready to save (SPEC §6.1 Stitch): new parts are files, re-used parts (re-stitch) are already stored. */
export interface StitchedUpload {
  parts: ({ file: File; width: number; height: number } | { saved: StitchPart })[];
  image: { blob: Blob; width: number; height: number };
  stitch: Omit<BuildShotStitch, "parts">;
}

type Job = { kind: "file"; file: File } | { kind: "stitch"; upload: StitchedUpload };

/**
 * Build shot upload (SPEC §6.1) for one platform: name gate first, browser → storage
 * (`projects/<id>/build/<key>-<platform>-<ts>.<ext>`, stitched parts `…-<ts>-p<n>.<ext>`),
 * then metadata to our API. Warns (doesn't block) on a different aspect ratio.
 */
export function useBuildShotUpload({
  slug,
  projectId,
  onUploaded,
}: {
  slug: string;
  projectId: string;
  onUploaded: (screenKey: string, shot: StepBuildShot) => void;
}) {
  const [name] = useDisplayName();
  const [uploading, setUploading] = useState<string | null>(null);
  const [gateOpen, setGateOpen] = useState(false);
  const waiting = useRef<{ job: Job; screen: StepScreen; platform: Platform; resolve: (saved: boolean) => void } | null>(null);

  const put = useCallback(
    (pathname: string, body: Blob, type: string) =>
      withRetry(() => uploadToStorage({ pathname, body, contentType: type, clientPayload: { slug } }), undefined, 2),
    [slug],
  );

  const run = useCallback(
    async (job: Job, screen: StepScreen, platform: Platform): Promise<boolean> => {
      const file = job.kind === "file" ? job.file : null;
      if (file && !isBuildShotType(file.type)) {
        toast.error("Use a PNG, JPG or WebP image.");
        return false;
      }
      if (file && file.size > LIMITS.buildShotMaxBytes) {
        toast.error("That image is larger than 15 MB. Use a smaller screenshot.");
        return false;
      }
      setUploading(screen.key);
      try {
        const now = Date.now();
        let body: { url: string; width: number; height: number; stitch?: BuildShotStitch };
        if (file) {
          const size = await imageSize(file).catch(() => {
            throw new Error("That file isn't an image we can read.");
          });
          body = { url: await put(buildShotPath(projectId, screen.key, platform, file.type as BuildShotType, now), file, file.type), ...size };
        } else {
          const { upload } = job as Extract<Job, { kind: "stitch" }>;
          const parts: StitchPart[] = [];
          for (const [i, p] of upload.parts.entries()) {
            if ("saved" in p) {
              parts.push(p.saved);
              continue;
            }
            const type = p.file.type as BuildShotType;
            const url = await put(buildShotPartPath(projectId, screen.key, platform, type, now, i + 1), p.file, type);
            parts.push({ url, width: p.width, height: p.height });
          }
          const type = upload.image.blob.type as BuildShotType;
          const url = await put(buildShotPath(projectId, screen.key, platform, type, now), upload.image.blob, type);
          body = { url, width: upload.image.width, height: upload.image.height, stitch: { ...upload.stitch, parts } };
        }
        const { buildShot } = await postJson<{ buildShot: StepBuildShot }>(`/api/p/${slug}/s/${screen.key}/build-shots`, { ...body, platform });
        onUploaded(screen.key, buildShot);
        // The History list caches this platform's shots; refetch it (SWR would dedupe a reopen within 2 s).
        void mutate(`/api/p/${slug}/s/${screen.key}/build-shots?platform=${platform}`);
        if (hasAspectWarning({ width: screen.frameW, height: screen.frameH }, body)) {
          toast.warning(`${ASPECT_WARNING}. Added anyway.`);
        } else {
          toast.success(body.stitch ? `Stitched build shot added (${body.stitch.parts.length} screenshots)` : "Build shot added");
        }
        return true;
      } catch (err) {
        toast.error(err instanceof Error && err.message ? err.message : "The upload failed. Try again.");
        return false;
      } finally {
        setUploading(null);
      }
    },
    [onUploaded, projectId, put, slug],
  );

  const begin = useCallback(
    async (job: Job, screen: StepScreen, platform: Platform): Promise<boolean> => {
      if (uploading) {
        toast.info("Wait for the current upload to finish.");
        return false;
      }
      if (!name) {
        waiting.current?.resolve(false);
        setGateOpen(true);
        return new Promise<boolean>((resolve) => {
          waiting.current = { job, screen, platform, resolve };
        });
      }
      return run(job, screen, platform);
    },
    [name, run, uploading],
  );

  /** Starts an upload; asks for the reviewer's name first if it isn't set. */
  const start = useCallback((file: File, screen: StepScreen, platform: Platform) => void begin({ kind: "file", file }, screen, platform), [begin]);

  /** Saves a stitched shot (B18). Resolves true once saved (after the name gate if needed), false when it failed or was cancelled. */
  const startStitched = useCallback(
    async (upload: StitchedUpload, screen: StepScreen, platform: Platform) => begin({ kind: "stitch", upload }, screen, platform),
    [begin],
  );

  const gate = {
    open: gateOpen,
    onOpenChange: (open: boolean) => {
      setGateOpen(open);
      // Closed without a name: the waiting upload is cancelled. NameGate closes before `onDone`, so check after it.
      if (!open) {
        queueMicrotask(() => {
          waiting.current?.resolve(false);
          waiting.current = null;
        });
      }
    },
    onDone: () => {
      const w = waiting.current;
      waiting.current = null;
      if (w) void run(w.job, w.screen, w.platform).then(w.resolve);
    },
  };

  return { uploading, start, startStitched, gate };
}
