"use client";

import { cn } from "cn";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { pinInThumb } from "@/lib/images/lightbox";

/**
 * A thumbnail that enlarges (SPEC §11.1): a button with alt text; optional pin dot / box (issue rows) drawn where the
 * issue sits, when that part of the frame is in the (top-cropped) thumb.
 */
export const ThumbButton = forwardRef<
  HTMLButtonElement,
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
    src: string;
    name: string;
    /** Thumbnail pixel size (for the aspect ratio). */
    thumbW: number;
    thumbH: number;
    /** Display height in CSS px. */
    height: number;
    pin?: { x: number; y: number; w?: number | null; h?: number | null; frameW: number; frameH: number } | null;
    pinClassName?: string;
  }
>(function ThumbButton({ src, name, thumbW, thumbH, height, pin, pinClassName, className, ...rest }, ref) {
  const width = Math.round((thumbW / Math.max(1, thumbH)) * height);
  const at = pin ? pinInThumb(pin, { w: pin.frameW, h: pin.frameH }, { w: thumbW, h: thumbH }) : null;
  const visibleH = pin ? Math.min(pin.frameH, (thumbH / Math.max(1, thumbW)) * pin.frameW) : 1;
  return (
    <button
      ref={ref}
      type="button"
      aria-label={`Enlarge ${name}`}
      title={name}
      className={cn(
        "relative block shrink-0 overflow-hidden rounded border bg-neutral-100 outline-none hover:ring-2 hover:ring-indigo-300 focus-visible:ring-2 focus-visible:ring-indigo-500",
        className,
      )}
      style={{ width, height }}
      {...rest}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={name} width={width} height={height} loading="lazy" decoding="async" className="size-full object-cover object-top" />
      {at && pin ? (
        pin.w && pin.h ? (
          <span
            aria-hidden
            className={cn("absolute border-2 border-rose-500 bg-rose-500/10", pinClassName)}
            style={{ left: `${at.left * 100}%`, top: `${at.top * 100}%`, width: `${pin.w * 100}%`, height: `${((pin.h * pin.frameH) / visibleH) * 100}%` }}
          />
        ) : (
          <span
            aria-hidden
            className={cn("absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white bg-rose-500 shadow", pinClassName)}
            style={{ left: `${at.left * 100}%`, top: `${at.top * 100}%` }}
          />
        )
      ) : null}
    </button>
  );
});
