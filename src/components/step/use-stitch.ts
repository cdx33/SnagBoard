"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LIMITS } from "@shared/constants";
import { isBuildShotType } from "@/lib/step/build-shot";
import type { BuildShotStitch, StitchPart } from "@/lib/stitch/types";
import type { StepBuildShot } from "@/lib/step/types";

/** One screenshot in the Stitch tray: a new file, or a saved part (re-stitch). */
export interface StitchItem {
  id: string;
  name: string;
  /** Preview URL: an object URL for a file, the storage URL for a saved part. */
  src: string;
  file?: File;
  saved?: StitchPart;
}

export interface StitchSession {
  items: StitchItem[];
  initial: BuildShotStitch | null;
}

const naturalOrder = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

let nextId = 0;
const newId = () => `stitch-${++nextId}`;

/** Checks one file (type, size); returns the error to show, or null. */
export function fileProblem(file: File): string | null {
  if (!isBuildShotType(file.type)) return `${file.name || "That file"} isn't a PNG, JPG or WebP image.`;
  if (file.size > LIMITS.buildShotMaxBytes) return `${file.name || "That image"} is larger than 15 MB. Use a smaller screenshot.`;
  return null;
}

/**
 * Stitch tray + preview state (SPEC §6.1 Stitch). Files are sorted by name within one drop or choice (natural order:
 * IMG_9 before IMG_10), then appended in the order they come; the tray holds at most 6.
 */
export function useStitch() {
  const [tray, setTray] = useState<StitchItem[] | null>(null);
  const [session, setSession] = useState<StitchSession | null>(null);
  const urls = useRef(new Set<string>());
  const trayRef = useRef(tray);
  useEffect(() => {
    trayRef.current = tray;
  });

  const revoke = useCallback((items: readonly StitchItem[]) => {
    for (const item of items) {
      if (item.file && urls.current.delete(item.src)) URL.revokeObjectURL(item.src);
    }
  }, []);
  useEffect(() => {
    const set = urls.current;
    return () => set.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  /** Opens the tray (empty, or with what it already holds). */
  const openTray = useCallback(() => setTray((t) => t ?? []), []);

  /** Adds files to the tray (opening it). A batch that would go over 6 is refused as a whole. */
  const addFiles = useCallback((files: readonly File[]) => {
    const ok: File[] = [];
    for (const f of files) {
      const problem = fileProblem(f);
      if (problem) toast.error(problem);
      else ok.push(f);
    }
    const list = trayRef.current ?? [];
    if (list.length + ok.length > LIMITS.stitchMaxParts) {
      toast.error(`Stitch up to ${LIMITS.stitchMaxParts} screenshots.`);
      setTray(list);
      return;
    }
    const added = [...ok]
      .sort((a, b) => naturalOrder.compare(a.name, b.name))
      .map((file): StitchItem => {
        const src = URL.createObjectURL(file);
        urls.current.add(src);
        return { id: newId(), name: file.name || "Pasted screenshot", src, file };
      });
    const next = [...list, ...added];
    trayRef.current = next;
    setTray(next);
  }, []);

  const remove = useCallback(
    (id: string) => {
      const t = trayRef.current;
      if (!t) return;
      revoke(t.filter((i) => i.id === id));
      setTray(t.filter((i) => i.id !== id));
    },
    [revoke],
  );

  /** Moves an item to another position (drag or ← / →). */
  const move = useCallback(
    (id: string, to: number) =>
      setTray((t) => {
        if (!t) return t;
        const from = t.findIndex((i) => i.id === id);
        if (from < 0 || to < 0 || to >= t.length || from === to) return t;
        const next = [...t];
        const [item] = next.splice(from, 1);
        next.splice(to, 0, item!);
        return next;
      }),
    [],
  );

  const cancelTray = useCallback(() => {
    if (trayRef.current) revoke(trayRef.current);
    trayRef.current = null;
    setTray(null);
  }, [revoke]);

  /** Tray → preview. The tray stays filled until the stitched shot is saved (Cancel in the preview goes back to it). */
  const stitch = useCallback(() => {
    if (!tray || tray.length < LIMITS.stitchMinParts) return;
    setSession({ items: tray, initial: null });
  }, [tray]);

  /** Re-stitch a saved shot: its parts and seams. */
  const restitch = useCallback((shot: StepBuildShot) => {
    if (!shot.stitch) return;
    setSession({
      items: shot.stitch.parts.map((p, i) => ({ id: newId(), name: `Screenshot ${i + 1}`, src: p.url, saved: p })),
      initial: shot.stitch,
    });
  }, []);

  const closeSession = useCallback(() => setSession(null), []);
  /** After a save: empty the tray (new files) and close the preview. */
  const finished = useCallback(() => {
    if (session && !session.initial) cancelTray();
    setSession(null);
  }, [cancelTray, session]);

  return { tray, session, openTray, addFiles, remove, move, cancelTray, stitch, restitch, closeSession, finished };
}

export type StitchApi = ReturnType<typeof useStitch>;
