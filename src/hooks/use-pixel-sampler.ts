"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { rgbToHex } from "@/lib/step/color";

export type SamplerState = "idle" | "loading" | "ready" | "error";

/**
 * Reads pixel colours of an image (SPEC §6.1 colour picker). The image is loaded with `crossOrigin="anonymous"` into an
 * off-screen canvas once `enabled`; `sample(u, v)` takes 0..1 coordinates and returns `#RRGGBB`, or null when the pixels
 * can't be read (not loaded yet, or the storage refused CORS).
 */
export function usePixelSampler(url: string | null, enabled: boolean) {
  const ctx = useRef<{ url: string; c: CanvasRenderingContext2D; w: number; h: number } | null>(null);
  const [state, setState] = useState<{ url: string | null; state: SamplerState }>({ url: null, state: "idle" });

  useEffect(() => {
    if (!url || !enabled || ctx.current?.url === url) return;
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    // Defer the state change out of the effect body.
    queueMicrotask(() => !cancelled && setState({ url, state: "loading" }));
    img.onload = () => {
      if (cancelled) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const c = canvas.getContext("2d", { willReadFrequently: true });
        if (!c) throw new Error("no 2d context");
        c.drawImage(img, 0, 0);
        c.getImageData(0, 0, 1, 1); // throws on a tainted canvas
        ctx.current = { url, c, w: img.naturalWidth, h: img.naturalHeight };
        setState({ url, state: "ready" });
      } catch {
        setState({ url, state: "error" });
      }
    };
    img.onerror = () => !cancelled && setState({ url, state: "error" });
    img.src = url;
    return () => {
      cancelled = true;
    };
  }, [enabled, url]);

  const sample = useCallback(
    (u: number, v: number): string | null => {
      const s = ctx.current;
      if (!s || s.url !== url) return null;
      const x = Math.min(s.w - 1, Math.max(0, Math.floor(u * s.w)));
      const y = Math.min(s.h - 1, Math.max(0, Math.floor(v * s.h)));
      try {
        const d = s.c.getImageData(x, y, 1, 1).data;
        return rgbToHex({ r: d[0]!, g: d[1]!, b: d[2]! });
      } catch {
        return null;
      }
    },
    [url],
  );

  return { sample, state: state.url === url ? state.state : "idle" } as const;
}
