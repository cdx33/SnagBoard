"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { LIMITS } from "@shared/constants";
import { useDisplayName } from "@/hooks/use-display-name";
import { postJson } from "@/lib/api-client";
import { withRetry } from "@/lib/retry";
import { uploadToStorage } from "@/lib/storage-upload";
import { ASPECT_WARNING, hasAspectWarning } from "@/lib/step/aspect";
import { buildShotPath, isBuildShotType } from "@/lib/step/build-shot";
import type { StepBuildShot, StepScreen } from "@/lib/step/types";

async function imageSize(file: File): Promise<{ width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
}

/**
 * Build shot upload (SPEC §6.1): name gate first, browser → storage (`projects/<id>/build/<key>-<ts>.<ext>`),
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
  const waiting = useRef<{ file: File; screen: StepScreen } | null>(null);

  const run = useCallback(
    async (file: File, screen: StepScreen) => {
      const type = file.type;
      if (!isBuildShotType(type)) {
        toast.error("Use a PNG, JPG or WebP image.");
        return;
      }
      if (file.size > LIMITS.buildShotMaxBytes) {
        toast.error("That image is larger than 15 MB. Use a smaller screenshot.");
        return;
      }
      setUploading(screen.key);
      try {
        const size = await imageSize(file).catch(() => {
          throw new Error("That file isn't an image we can read.");
        });
        const url = await withRetry(
          () =>
            uploadToStorage({
              pathname: buildShotPath(projectId, screen.key, type),
              body: file,
              contentType: type,
              clientPayload: { slug },
            }),
          undefined,
          2,
        );
        const { buildShot } = await postJson<{ buildShot: StepBuildShot }>(`/api/p/${slug}/s/${screen.key}/build-shots`, {
          url,
          ...size,
        });
        onUploaded(screen.key, buildShot);
        if (hasAspectWarning({ width: screen.frameW, height: screen.frameH }, size)) {
          toast.warning(`${ASPECT_WARNING}. Added anyway.`);
        } else {
          toast.success("Build shot added");
        }
      } catch (err) {
        toast.error(err instanceof Error && err.message ? err.message : "The upload failed. Try again.");
      } finally {
        setUploading(null);
      }
    },
    [onUploaded, projectId, slug],
  );

  /** Starts an upload; asks for the reviewer's name first if it isn't set. */
  const start = useCallback(
    (file: File, screen: StepScreen) => {
      if (uploading) {
        toast.info("Wait for the current upload to finish.");
        return;
      }
      if (!name) {
        waiting.current = { file, screen };
        setGateOpen(true);
        return;
      }
      void run(file, screen);
    },
    [name, run, uploading],
  );

  const gate = {
    open: gateOpen,
    onOpenChange: setGateOpen,
    onDone: () => {
      const w = waiting.current;
      waiting.current = null;
      if (w) void run(w.file, w.screen);
    },
  };

  return { uploading, start, gate };
}
