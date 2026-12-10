"use client";

import { cn } from "cn";
import { ChevronLeftIcon, ChevronRightIcon, MinusIcon, PlusIcon, XIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type WheelEvent } from "react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { Segmented } from "@/components/app/segmented";
import { Button } from "@/components/ui/button";
import { clampIndex, LIGHTBOX_PADDING, lightboxFit, paneSizes } from "@/lib/images/lightbox";
import { scrollForZoomAnchor } from "@/lib/step/coords";
import { clampZoom, stepZoom, zoomLabel } from "@/lib/step/zoom";
import { setLightboxOpen } from "./lightbox-store";
import type { LightboxImage, LightboxItem } from "./types";

/** Height of a pane's caption row (px). */
const CAPTION = 24;
const GAP = 8;
const WHEEL_STEP = 1.1;
/** Placeholder size until an image of unknown size has loaded. */
const UNKNOWN_SIZE = { width: 1200, height: 800 };
const paneKey = (p: LightboxImage) => p.src ?? p.label;

type Zoom = "fit" | number;

/**
 * Large image viewer (SPEC §11.1): ← → through `items`, zoom Fit / 100 % / + / −, drag to pan, Ctrl/⌘+wheel zooms
 * around the cursor, double-click toggles Fit / 100 %, Esc closes. Panes of one item share the zoom and scroll
 * together. Never touches the URL. Focus is trapped (Radix) and returns to the opener.
 */
export function Lightbox({
  items,
  index,
  onIndexChange,
  open,
  onOpenChange,
  returnFocus,
}: {
  items: readonly LightboxItem[];
  index: number;
  onIndexChange: (index: number) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Element focused on close (the thumbnail that opened it). */
  returnFocus?: HTMLElement | null;
}) {
  const i = clampIndex(index, items.length);
  const item = items[i];
  const [modeLabel, setModeLabel] = useState<string | null>(null);
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [body, setBody] = useState({ width: 0, height: 0 });
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const paneRefs = useRef<(HTMLDivElement | null)[]>([]);
  const pending = useRef<{ pane: number; scrollLeft: number; scrollTop: number } | null>(null);
  const syncing = useRef(false);
  const urls = useImageCache(open);

  useEffect(() => {
    if (!open) return;
    setLightboxOpen(true);
    return () => setLightboxOpen(false);
  }, [open]);

  // A new item starts at Fit, keeping the chosen view when the next item has it.
  const [shownId, setShownId] = useState<string | null>(null);
  if (item && item.id !== shownId) {
    setShownId(item.id);
    setZoom("fit");
  }

  const mode = item ? (item.modes.find((m) => m.label === modeLabel) ?? item.modes[0]!) : null;
  // Images without a known size (issue cards) use their natural size once loaded.
  const [natural, setNatural] = useState<Record<string, { width: number; height: number }>>({});
  const panes = useMemo(
    () => (mode?.panes ?? []).map((p) => (p.width > 0 && p.height > 0 ? p : { ...p, ...(natural[paneKey(p)] ?? UNKNOWN_SIZE) })),
    [mode, natural],
  );

  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const measure = () => setBody({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, item?.id]);

  const paneBox = useMemo(() => {
    const n = Math.max(1, panes.length);
    return { width: Math.max(0, (body.width - GAP * (n - 1)) / n), height: Math.max(0, body.height - CAPTION) };
  }, [body, panes.length]);
  const fit = useMemo(() => lightboxFit(paneBox, panes), [paneBox, panes]);
  const z = zoom === "fit" ? fit : zoom;
  const sizes = paneSizes(panes, z);

  // Neighbours load early so ← → feels instant.
  useEffect(() => {
    if (!open) return;
    for (const n of [items[i - 1], items[i + 1]]) for (const m of n?.modes ?? []) for (const p of m.panes) if (p.src) new Image().src = p.src;
  }, [open, items, i]);

  const syncFrom = useCallback((from: number) => {
    const src = paneRefs.current[from];
    if (!src || syncing.current) return;
    syncing.current = true;
    const fx = src.scrollWidth > src.clientWidth ? src.scrollLeft / (src.scrollWidth - src.clientWidth) : 0;
    const fy = src.scrollHeight > src.clientHeight ? src.scrollTop / (src.scrollHeight - src.clientHeight) : 0;
    paneRefs.current.forEach((el, k) => {
      if (!el || k === from) return;
      el.scrollLeft = fx * (el.scrollWidth - el.clientWidth);
      el.scrollTop = fy * (el.scrollHeight - el.clientHeight);
    });
    requestAnimationFrame(() => {
      syncing.current = false;
    });
  }, []);

  useLayoutEffect(() => {
    const p = pending.current;
    if (!p) return;
    pending.current = null;
    const el = paneRefs.current[p.pane];
    if (!el) return;
    el.scrollLeft = p.scrollLeft;
    el.scrollTop = p.scrollTop;
    syncFrom(p.pane);
  });


  const zoomAt = (pane: number, to: number, anchor?: { x: number; y: number }) => {
    const el = paneRefs.current[pane];
    const next = clampZoom(to);
    if (el && anchor) {
      const r = el.getBoundingClientRect();
      pending.current = {
        pane,
        ...scrollForZoomAnchor({ anchor, paneLeft: r.left, paneTop: r.top, scrollLeft: el.scrollLeft, scrollTop: el.scrollTop, padding: LIGHTBOX_PADDING, fromZoom: z, toZoom: next }),
      };
    }
    setZoom(next);
  };

  const go = (d: number) => {
    const next = clampIndex(i + d, items.length);
    if (next !== i) onIndexChange(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const t = e.target as HTMLElement;
    if (t.closest("input, textarea, [contenteditable='true']")) return;
    const k = e.key;
    if (k === "ArrowLeft" || k === "ArrowRight") {
      e.preventDefault();
      go(k === "ArrowLeft" ? -1 : 1);
    } else if (k === "0") setZoom("fit");
    else if (k === "1") setZoom(1);
    else if (k === "+" || k === "=") setZoom(stepZoom(z, 1));
    else if (k === "-" || k === "_") setZoom(stepZoom(z, -1));
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/80" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-testid="lightbox"
          onKeyDown={onKeyDown}
          onCloseAutoFocus={(e) => {
            if (returnFocus?.isConnected) {
              e.preventDefault();
              returnFocus.focus();
            }
          }}
          className="fixed inset-0 z-50 flex flex-col bg-neutral-950 text-neutral-100 outline-none"
        >
          <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 px-3 py-2">
            <div className="flex min-w-0 flex-1 flex-col">
              <DialogPrimitive.Title className="truncate text-sm font-semibold">{item?.title ?? "Image"}</DialogPrimitive.Title>
              {item?.subtitle ? <p className="truncate text-xs text-neutral-400">{item.subtitle}</p> : null}
            </div>
            {items.length > 1 ? (
              <span className="text-xs text-neutral-400 tabular-nums" data-testid="lightbox-counter">
                {i + 1} / {items.length}
              </span>
            ) : null}
            {item && item.modes.length > 1 ? (
              <Segmented
                label="View"
                options={item.modes.map((m) => ({ value: m.label, label: m.label }))}
                value={mode!.label}
                onChange={(v) => setModeLabel(v)}
                className="border-white/10 bg-white/10 text-neutral-900"
              />
            ) : null}
            <div className="flex items-center gap-1" role="group" aria-label="Zoom">
              <Button size="sm" variant={zoom === "fit" ? "secondary" : "ghost"} className="text-inherit" onClick={() => setZoom("fit")} title="Fit (0)">
                Fit
              </Button>
              <Button size="sm" variant={zoom === 1 ? "secondary" : "ghost"} className="text-inherit" onClick={() => setZoom(1)} title="Actual pixels (1)">
                100 %
              </Button>
              <Button size="icon-sm" variant="ghost" className="text-inherit" aria-label="Zoom out" title="Zoom out (−)" onClick={() => setZoom(stepZoom(z, -1))}>
                <MinusIcon />
              </Button>
              <span className="w-12 text-center text-xs tabular-nums" aria-live="polite" data-testid="lightbox-zoom">
                {zoomLabel(z)}
              </span>
              <Button size="icon-sm" variant="ghost" className="text-inherit" aria-label="Zoom in" title="Zoom in (+)" onClick={() => setZoom(stepZoom(z, 1))}>
                <PlusIcon />
              </Button>
            </div>
            {item?.href ? (
              <Button asChild size="sm" variant="secondary">
                <Link href={item.href} onClick={() => onOpenChange(false)}>
                  {item.hrefLabel ?? "Open"}
                </Link>
              </Button>
            ) : null}
            <DialogPrimitive.Close asChild>
              <Button size="icon-sm" variant="ghost" className="text-inherit" aria-label="Close">
                <XIcon />
              </Button>
            </DialogPrimitive.Close>
          </header>
          <div className="relative flex min-h-0 flex-1">
            {items.length > 1 ? (
              <>
                <NavButton side="left" disabled={i === 0} onClick={() => go(-1)} />
                <NavButton side="right" disabled={i === items.length - 1} onClick={() => go(1)} />
              </>
            ) : null}
            <div ref={bodyRef} className="flex min-h-0 flex-1 gap-2 px-12 py-2">
              {panes.map((p, k) => (
                <ZoomPane
                  key={`${item?.id}-${mode?.label}-${k}`}
                  image={p}
                  size={sizes[k]!}
                  urls={urls}
                  paneRef={(el) => {
                    paneRefs.current[k] = el;
                  }}
                  onScroll={() => syncFrom(k)}
                  onWheelZoom={(dir, anchor) => zoomAt(k, dir > 0 ? z * WHEEL_STEP : z / WHEEL_STEP, anchor)}
                  onToggle={(anchor) => zoomAt(k, zoom === "fit" ? 1 : fit, zoom === "fit" ? anchor : undefined)}
                  onNatural={(width, height) => {
                    const key = paneKey(p);
                    if (natural[key]?.width !== width || natural[key]?.height !== height) setNatural((n) => ({ ...n, [key]: { width, height } }));
                  }}
                />
              ))}
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function NavButton({ side, disabled, onClick }: { side: "left" | "right"; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={side === "left" ? "Previous image" : "Next image"}
      className={cn(
        "absolute top-1/2 z-10 -translate-y-1/2 rounded-full bg-white/10 p-2 text-white hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-20",
        side === "left" ? "left-2" : "right-2",
      )}
    >
      {side === "left" ? <ChevronLeftIcon className="size-5" /> : <ChevronRightIcon className="size-5" />}
    </button>
  );
}

type UrlCache = Map<LightboxImage["load"], Promise<string>>;

/** Object URLs from `load` (wizard ZIP images), revoked when the Lightbox closes. */
function useImageCache(open: boolean): UrlCache {
  const [cache] = useState<UrlCache>(() => new Map());
  useEffect(() => {
    if (open) return;
    for (const p of cache.values()) void p.then((u) => URL.revokeObjectURL(u)).catch(() => undefined);
    cache.clear();
  }, [open, cache]);
  return cache;
}

function useImageSrc(image: LightboxImage, urls: UrlCache): string | null {
  const [loaded, setLoaded] = useState<{ load: LightboxImage["load"]; url: string } | null>(null);
  useEffect(() => {
    if (image.src || !image.load) return;
    let alive = true;
    let p = urls.get(image.load);
    if (!p) {
      p = image.load();
      urls.set(image.load, p);
    }
    const load = image.load;
    p.then((url) => alive && setLoaded({ load, url })).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [image, urls]);
  if (image.src) return image.src;
  return loaded && loaded.load === image.load ? loaded.url : null;
}

function ZoomPane({
  image,
  size,
  urls,
  paneRef,
  onScroll,
  onWheelZoom,
  onToggle,
  onNatural,
}: {
  onNatural: (width: number, height: number) => void;
  image: LightboxImage;
  size: { width: number; height: number };
  urls: UrlCache;
  paneRef: (el: HTMLDivElement | null) => void;
  onScroll: () => void;
  onWheelZoom: (dir: 1 | -1, anchor: { x: number; y: number }) => void;
  onToggle: (anchor: { x: number; y: number }) => void;
}) {
  const src = useImageSrc(image, urls);
  const el = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; id: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Ctrl/⌘ + wheel zooms (non-passive so the page doesn't zoom instead).
  const wheel = useRef(onWheelZoom);
  useEffect(() => {
    wheel.current = onWheelZoom;
  });
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const on = (e: globalThis.WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      wheel.current(e.deltaY < 0 ? 1 : -1, { x: e.clientX, y: e.clientY });
    };
    node.addEventListener("wheel", on, { passive: false });
    return () => node.removeEventListener("wheel", on);
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType === "touch" || !el.current) return;
    drag.current = { x: e.clientX, y: e.clientY, left: el.current.scrollLeft, top: el.current.scrollTop, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !el.current) return;
    el.current.scrollLeft = d.left - (e.clientX - d.x);
    el.current.scrollTop = d.top - (e.clientY - d.y);
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
    setDragging(false);
  };

  return (
    <figure className="flex min-w-0 flex-1 flex-col">
      <figcaption className="h-6 truncate text-center text-xs text-neutral-400">{image.label}</figcaption>
      <div
        ref={(node) => {
          el.current = node;
          paneRef(node);
        }}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onDoubleClick={(e) => onToggle({ x: e.clientX, y: e.clientY })}
        onWheel={(e: WheelEvent<HTMLDivElement>) => {
          if (e.ctrlKey || e.metaKey) e.preventDefault();
        }}
        data-testid="lightbox-pane"
        className={cn("min-h-0 flex-1 overflow-auto rounded bg-neutral-900 select-none", dragging ? "cursor-grabbing" : "cursor-grab")}
      >
        <div className="flex justify-center" style={{ padding: LIGHTBOX_PADDING, minWidth: size.width + LIGHTBOX_PADDING * 2 }}>
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={image.alt} draggable={false} onLoad={(e) => onNatural(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)} style={{ width: size.width, height: size.height, maxWidth: "none" }} className="block bg-white shadow-lg" />
          ) : (
            <div style={{ width: size.width, height: size.height }} className="animate-pulse rounded bg-neutral-800" aria-label="Loading image" />
          )}
        </div>
      </div>
    </figure>
  );
}

/**
 * Open state for one Lightbox over a set: `open(index)` remembers the focused element (the thumbnail) so focus
 * returns there on close.
 */
export function useLightbox() {
  const [state, setState] = useState<{ open: boolean; index: number; from: HTMLElement | null }>({ open: false, index: 0, from: null });
  const open = useCallback((index: number) => {
    const from = typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setState({ open: true, index, from });
  }, []);
  const props = {
    open: state.open,
    index: state.index,
    returnFocus: state.from,
    onIndexChange: (index: number) => setState((s) => ({ ...s, index })),
    onOpenChange: (o: boolean) => setState((s) => ({ ...s, open: o })),
  };
  return { open, props };
}

/** A Lightbox whose set is chosen when it opens (`show(items, index)`); render `element` once. */
export function useLightboxSet() {
  const { open, props } = useLightbox();
  const [items, setItems] = useState<readonly LightboxItem[]>([]);
  const show = useCallback(
    (next: readonly LightboxItem[], index: number) => {
      setItems(next);
      open(index);
    },
    [open],
  );
  const element = props.open && items.length ? <Lightbox {...props} items={items} /> : null;
  return { show, element };
}
