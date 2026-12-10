"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "@/hooks/use-media-query";
import { isLightboxOpen } from "./lightbox-store";

/** Hover preview (SPEC §11.1): ~400 ms on a thumbnail shows a large floating image. Never on touch or while dragging. */

export const HOVER_DELAY_MS = 400;
const MAX_W = 480;
const MAX_H = 720;
const MARGIN = 12;

export interface PreviewSource {
  src: string;
  width: number;
  height: number;
  alt: string;
}

type Shown = { source: PreviewSource; rect: DOMRect };

/** Handlers for a thumbnail plus the floating preview element (render it once, anywhere). */
export function useHoverPreview() {
  const noHover = useMediaQuery("(hover: none)");
  const [shown, setShown] = useState<Shown | null>(null);
  const timer = useRef<number | null>(null);

  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setShown(null);
  }, []);

  useEffect(() => {
    if (!shown && timer.current === null) return;
    const off = () => cancel();
    window.addEventListener("scroll", off, true);
    window.addEventListener("keydown", off, true);
    window.addEventListener("pointerdown", off, true);
    return () => {
      window.removeEventListener("scroll", off, true);
      window.removeEventListener("keydown", off, true);
      window.removeEventListener("pointerdown", off, true);
    };
  }, [shown, cancel]);

  useEffect(() => cancel, [cancel]);

  const bind = useCallback(
    (source: PreviewSource | null) => ({
      onPointerEnter: (e: ReactPointerEvent<HTMLElement>) => {
        if (!source || noHover || e.pointerType !== "mouse" || e.buttons !== 0 || isLightboxOpen()) return;
        const target = e.currentTarget;
        if (timer.current !== null) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          timer.current = null;
          if (!target.isConnected || isLightboxOpen()) return;
          setShown({ source, rect: target.getBoundingClientRect() });
        }, HOVER_DELAY_MS);
      },
      onPointerLeave: cancel,
    }),
    [noHover, cancel],
  );

  const element = shown ? <Floating shown={shown} /> : null;
  return { bind, element };
}

function Floating({ shown }: { shown: Shown }) {
  const { source, rect } = shown;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scale = Math.min(1, MAX_W / source.width, MAX_H / source.height, (vh - MARGIN * 2) / source.height);
  const w = Math.round(source.width * scale);
  const h = Math.round(source.height * scale);
  const right = rect.right + MARGIN + w <= vw;
  const left = right ? rect.right + MARGIN : Math.max(MARGIN, rect.left - MARGIN - w);
  const top = Math.min(Math.max(MARGIN, rect.top + rect.height / 2 - h / 2), vh - MARGIN - h);
  return createPortal(
    <div
      aria-hidden
      data-testid="hover-preview"
      className="pointer-events-none fixed z-[60] overflow-hidden rounded-lg border bg-white shadow-2xl"
      style={{ left, top, width: w, height: h }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={source.src} alt="" width={w} height={h} className="size-full object-cover object-top" />
    </div>,
    document.body,
  );
}
