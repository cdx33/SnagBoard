"use client";

import { cn } from "cn";
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  type UIEvent,
} from "react";
import { clientToNormalized, isInside, normalizedToClient, scrollForZoomAnchor, type Point } from "@/lib/step/coords";
import { clampZoom, fitScreenZoom, fitZoom, stepZoom, type ZoomSetting } from "@/lib/step/zoom";
import type { OverlayTransform } from "@shared/expected-specs";
import { IDENTITY, overlayStyle } from "@/lib/step/overlay";
import { isTypingTarget, useShortcuts } from "@/hooks/use-shortcuts";
import type { StepPrefs } from "@/hooks/use-project-prefs";
import { CanvasCoordsContext, type CanvasCoords, type CanvasTarget, type CanvasTool } from "./canvas-coords";
import { AlignLayer } from "./align-layer";
import { CanvasToolbar } from "./canvas-toolbar";
import { ModeChip, type CanvasMode } from "./mode-chip";

/** Space around images inside each pane (SPEC §6.1 "generous space around images"). */
export const CANVAS_PADDING = 32;
/** Extra room under the images for the floating toolbar + mode chip, so the bottom can be scrolled clear of them. */
const TOOLBAR_SPACE = 96;

export interface CanvasImage {
  url: string;
  /** Natural pixel size. */
  width: number;
  height: number;
}

export interface ScreenCanvasProps {
  frame: { width: number; height: number };
  design: CanvasImage;
  /** Build shot to show (current or an older one), or null for the drop zone. */
  build: CanvasImage | null;
  prefs: StepPrefs;
  setPrefs: (change: Partial<StepPrefs>) => void;
  /** Left margin (specs legend). Hidden on narrow screens. */
  legend?: ReactNode;
  /** Drawn on top of the design image (specs outlines/highlights). */
  designLayer?: ReactNode;
  /** Drawn on the build shot under the issue layer (B16 targeting outline). */
  buildLayer?: ReactNode;
  /** Pins/boxes: rendered on top of each image, sized to the displayed image. */
  renderLayer?: (target: CanvasTarget, size: { width: number; height: number }) => ReactNode;
  /** Above the pins (colour picker click layer). */
  topLayer?: (target: CanvasTarget) => ReactNode;
  /** Overlay alignment of the build shot (drawn only in Overlay, SPEC §6.1). */
  overlayTransform?: OverlayTransform | null;
  /** Align mode on: dragging the build shot moves it, its corner handle scales it. */
  align?: { onChange: (t: OverlayTransform) => void } | null;
  /** Toolbar Align button (absent on read-only layouts). */
  alignButton?: { active: boolean; onToggle: () => void } | null;
  /** Floating Align panel (while Align is on). */
  alignPanel?: ReactNode;
  /** Toolbar "?" button + Tools & shortcuts popover. */
  help?: ReactNode;
  /** Device viewport height (design px) for "Fit screen". */
  viewportHeight: number;
  /** Current tool (owned by the step so `C`/`H` work everywhere). */
  tool: CanvasTool;
  onToolChange: (tool: CanvasTool) => void;
  /** False on read-only layouts: no Comment tool. */
  canComment: boolean;
  /** Extra toolbar controls (issue filter). */
  toolbarExtra?: ReactNode;
  /** Receives the live coordinate helpers (for centring an issue from outside the canvas). */
  coordsRef?: RefObject<CanvasCoords | null>;
  designHeader?: ReactNode;
  buildHeader?: ReactNode;
  /** Shown in the build pane when there is no build shot. */
  buildEmpty: ReactNode;
  /** Shown over the build pane (e.g. "Uploading…"). */
  buildBusy?: ReactNode;
  /** Floating panel in the build pane (B18 Stitch tray). */
  buildPanel?: ReactNode;
  /** Every file of a drop (one = upload, several = stitch). */
  onDropFiles?: (files: File[]) => void;
  /** Single column (narrow screens): which image to show. */
  narrow?: { target: CanvasTarget; switcher: ReactNode } | null;
  className?: string;
}

type Panes = { design: HTMLDivElement | null; build: HTMLDivElement | null; overlay: HTMLDivElement | null };

const fraction = (pos: number, max: number) => (max > 0 ? pos / max : 0);

/** Design and build side by side (or overlaid) with zoom, pan and sync scroll. */
export function ScreenCanvas(props: ScreenCanvasProps) {
  const { frame, design, build, prefs, setPrefs, narrow } = props;
  const overlay = prefs.overlay && build !== null && !narrow;
  const [pane, setPane] = useState({ width: 0, height: 0 });
  const paneWidth = pane.width;
  const hand = props.tool === "hand";
  const [space, setSpace] = useState(false);
  const panes = useRef<Panes>({ design: null, build: null, overlay: null });
  const images = useRef<Record<CanvasTarget, HTMLDivElement | null>>({ design: null, build: null });
  const expected = useRef(new WeakMap<HTMLElement, { top: number; left: number }>());
  const pending = useRef(new Map<HTMLElement, { top: number; left: number }>());

  const fitFor = useCallback(
    (setting: "fit" | "fit-width") =>
      setting === "fit"
        ? fitScreenZoom({ width: pane.width, height: pane.height - TOOLBAR_SPACE }, frame, props.viewportHeight, CANVAS_PADDING)
        : fitZoom(pane.width, frame.width, CANVAS_PADDING),
    [frame, pane, props.viewportHeight],
  );
  const zoom = typeof prefs.zoom === "number" ? prefs.zoom : paneWidth > 0 ? fitFor(prefs.zoom) : 1;
  const zoomRef = useRef(zoom);
  const displayW = frame.width * zoom;
  const designH = displayW * (design.height / design.width);
  const buildH = build ? displayW * (build.height / build.width) : 0;
  const transform = props.overlayTransform ?? IDENTITY;
  /** Bottom of the aligned build shot in Overlay (display px). */
  const overlayBuildBottom = transform.dy * zoom + buildH * transform.scale;

  // ---------- pane width (fit) ----------
  const measured = useRef<HTMLDivElement | null>(null);
  const observer = useMemo(
    () =>
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver((entries) => {
            const el = entries[0]?.target as HTMLElement | undefined;
            if (el) setPane({ width: el.clientWidth, height: el.clientHeight });
          }),
    [],
  );
  useEffect(() => () => observer?.disconnect(), [observer]);
  const measure = useCallback(
    (el: HTMLDivElement | null) => {
      if (measured.current === el) return;
      if (measured.current) observer?.unobserve(measured.current);
      measured.current = el;
      if (el) {
        observer?.observe(el);
        setPane({ width: el.clientWidth, height: el.clientHeight });
      }
    },
    [observer],
  );

  // ---------- zoom ----------
  const visiblePanes = useCallback((): HTMLDivElement[] => {
    const p = panes.current;
    return [p.design, p.build, p.overlay].filter((el): el is HTMLDivElement => el !== null);
  }, []);

  const applyZoom = useCallback(
    (next: ZoomSetting, anchor?: Point) => {
      const from = zoomRef.current;
      const to = typeof next === "number" ? clampZoom(next) : paneWidth > 0 ? fitFor(next) : from;
      if (Math.abs(to - from) > 1e-4) {
        for (const el of visiblePanes()) {
          const r = el.getBoundingClientRect();
          const a = anchor && isInside(anchor, r) ? anchor : { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 120) };
          const pos = scrollForZoomAnchor({
              anchor: a,
              paneLeft: r.left,
              paneTop: r.top,
              scrollLeft: el.scrollLeft,
              scrollTop: el.scrollTop,
              padding: CANVAS_PADDING,
              fromZoom: from,
              toZoom: to,
            });
          pending.current.set(el, { top: pos.scrollTop, left: pos.scrollLeft });
        }
      }
      setPrefs({ zoom: typeof next === "number" ? to : next });
    },
    [fitFor, paneWidth, setPrefs, visiblePanes],
  );

  /** Where the user last was, as fractions of the scroll range (kept across layout and fit-zoom changes). */
  const lastScroll = useRef({ fy: 0, fx: 0 });
  const restoreScroll = useCallback(() => {
    const { fy, fx } = lastScroll.current;
    if (fy === 0 && fx === 0) return;
    for (const el of visiblePanes()) {
      const top = fy * (el.scrollHeight - el.clientHeight);
      const left = fx * (el.scrollWidth - el.clientWidth);
      expected.current.set(el, { top, left });
      el.scrollTo({ top, left, behavior: "instant" });
    }
  }, [visiblePanes]);

  useLayoutEffect(() => {
    zoomRef.current = zoom;
    if (pending.current.size === 0) {
      // A fit zoom that changed with the pane's size (window resize, overlay ↔ side by side): stay at the same place.
      restoreScroll();
      return;
    }
    for (const [el, pos] of pending.current) {
      expected.current.set(el, pos);
      el.scrollTo({ top: pos.top, left: pos.left, behavior: "instant" });
    }
    pending.current.clear();
  }, [zoom, restoreScroll]);

  // A new screen starts at the top.
  useLayoutEffect(() => {
    lastScroll.current = { fy: 0, fx: 0 };
    for (const el of visiblePanes()) {
      el.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [design.url, visiblePanes]);

  // Panes that mount when the layout changes (overlay ↔ side by side, narrow switch, first build shot)
  // start where the user was, instead of at the top.
  const narrowTarget = narrow?.target;
  const hasBuild = build !== null;
  useLayoutEffect(restoreScroll, [overlay, narrowTarget, hasBuild, restoreScroll]);

  // Ctrl/Cmd + wheel zooms around the cursor (non-passive so the browser doesn't zoom the page).
  const applyZoomRef = useRef(applyZoom);
  useEffect(() => {
    applyZoomRef.current = applyZoom;
  });
  const wheelTargets = useRef(new Map<HTMLElement, (e: WheelEvent) => void>());
  const bindWheel = useCallback((el: HTMLDivElement | null, prev: HTMLDivElement | null) => {
    if (prev) {
      const fn = wheelTargets.current.get(prev);
      if (fn) prev.removeEventListener("wheel", fn);
      wheelTargets.current.delete(prev);
    }
    if (!el) return;
    const fn = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.002));
      applyZoomRef.current(zoomRef.current * factor, { x: e.clientX, y: e.clientY });
    };
    el.addEventListener("wheel", fn, { passive: false });
    wheelTargets.current.set(el, fn);
  }, []);

  const paneRef = useCallback(
    (name: keyof Panes) => (el: HTMLDivElement | null) => {
      const prev = panes.current[name];
      if (prev === el) return;
      panes.current[name] = el;
      bindWheel(el, prev);
    },
    [bindWheel],
  );
  const designPaneRef = useMemo(() => paneRef("design"), [paneRef]);
  const buildPaneRef = useMemo(() => paneRef("build"), [paneRef]);
  const overlayPaneRef = useMemo(() => paneRef("overlay"), [paneRef]);
  const designRef = useCallback(
    (el: HTMLDivElement | null) => {
      designPaneRef(el);
      measure(el);
    },
    [designPaneRef, measure],
  );
  const overlayRef = useCallback(
    (el: HTMLDivElement | null) => {
      overlayPaneRef(el);
      measure(el);
    },
    [overlayPaneRef, measure],
  );

  // ---------- sync scroll ----------
  const onPaneScroll = useCallback(
    (src: HTMLDivElement) => {
      lastScroll.current = {
        fy: fraction(src.scrollTop, src.scrollHeight - src.clientHeight),
        fx: fraction(src.scrollLeft, src.scrollWidth - src.clientWidth),
      };
      const exp = expected.current.get(src);
      expected.current.delete(src);
      if (exp && Math.abs(exp.top - src.scrollTop) < 2 && Math.abs(exp.left - src.scrollLeft) < 2) return;
      if (!prefs.sync || overlay || narrow) return;
      const { design: d, build: b } = panes.current;
      const other = src === d ? b : src === b ? d : null;
      if (!other || !build) return;
      const fy = fraction(src.scrollTop, src.scrollHeight - src.clientHeight);
      const fx = fraction(src.scrollLeft, src.scrollWidth - src.clientWidth);
      const top = fy * (other.scrollHeight - other.clientHeight);
      const left = fx * (other.scrollWidth - other.clientWidth);
      if (Math.abs(other.scrollTop - top) < 1 && Math.abs(other.scrollLeft - left) < 1) return;
      expected.current.set(other, { top, left });
      other.scrollTo({ top, left, behavior: "instant" });
    },
    [build, narrow, overlay, prefs.sync],
  );

  // ---------- pan (Hand tool or Space + drag) ----------
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || isTypingTarget(e.target) || (e.target instanceof HTMLElement && e.target.closest("button, a"))) return;
      e.preventDefault();
      setSpace(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "Space") setSpace(false);
    };
    const blur = () => setSpace(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
  const panning = hand || space;
  const drag = useRef<{ el: HTMLElement; x: number; y: number; left: number; top: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    // React bubbles events from portals (issue popovers) through here: only pan for real pane clicks.
    if (!panning || e.button !== 0 || !(e.target instanceof Node) || !e.currentTarget.contains(e.target)) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    drag.current = { el, x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    setDragging(true);
    e.preventDefault();
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.el.scrollTo({ left: d.left - (e.clientX - d.x), top: d.top - (e.clientY - d.y), behavior: "instant" });
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  // ---------- shortcuts owned by the canvas ----------
  useShortcuts({
    "+": () => applyZoom(stepZoom(zoomRef.current, 1)),
    "=": () => applyZoom(stepZoom(zoomRef.current, 1)),
    "-": () => applyZoom(stepZoom(zoomRef.current, -1)),
    "0": () => applyZoom("fit"),
    s: () => setPrefs({ specsOverlay: !prefs.specsOverlay }),
    f: () => setPrefs({ featureOutlines: !prefs.featureOutlines }),
    o: () => {
      if (build && !narrow) setPrefs({ overlay: !prefs.overlay });
    },
  });

  // ---------- coordinates (B05) ----------
  const coords = useMemo<CanvasCoords>(() => {
    const getRect = (t: CanvasTarget) => {
      const el = images.current[t];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    };
    return {
      zoom,
      frame,
      panning,
      getRect,
      scrollToCenter: (t, n) => {
        const pane = overlay ? panes.current.overlay : panes.current[t];
        const r = getRect(t);
        if (!pane || !r) return;
        const pr = pane.getBoundingClientRect();
        const p = normalizedToClient(n, r);
        pane.scrollTo({
          top: pane.scrollTop + (p.y - (pr.top + pr.height / 2)),
          left: pane.scrollLeft + (p.x - (pr.left + pr.width / 2)),
          behavior: "smooth",
        });
      },
      toNormalized: (t, x, y) => {
        const r = getRect(t);
        return r ? clientToNormalized({ x, y }, r) : null;
      },
      toClient: (t, n) => {
        const r = getRect(t);
        return r ? normalizedToClient(n, r) : null;
      },
    };
  }, [frame, overlay, panning, zoom]);
  useImperativeHandle(props.coordsRef, () => coords, [coords]);

  const designImageRef = useCallback((el: HTMLDivElement | null) => {
    images.current.design = el;
  }, []);
  const buildImageRef = useCallback((el: HTMLDivElement | null) => {
    images.current.build = el;
  }, []);

  // ---------- drop ----------
  const [dropping, setDropping] = useState(false);
  const dropProps = props.onDropFiles
    ? {
        onDragOver: (e: DragEvent) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDropping(true);
        },
        onDragLeave: () => setDropping(false),
        onDrop: (e: DragEvent) => {
          setDropping(false);
          const files = Array.from(e.dataTransfer.files);
          if (!files.length) return;
          e.preventDefault();
          props.onDropFiles?.(files);
        },
      }
    : {};

  const paneClass = cn(
    "relative min-h-0 flex-1 overflow-auto overscroll-contain [scrollbar-gutter:stable]",
    panning && (dragging ? "cursor-grabbing" : "cursor-grab"),
  );
  const paneHandlers = {
    onPointerDown,
    onPointerMove,
    onPointerUp: endDrag,
    onPointerCancel: endDrag,
    onScroll: (e: UIEvent<HTMLDivElement>) => onPaneScroll(e.currentTarget),
  };

  const content = (h: number, children: ReactNode) => (
    <div
      style={{
        padding: CANVAS_PADDING,
        paddingBottom: CANVAS_PADDING + TOOLBAR_SPACE,
        width: displayW + CANVAS_PADDING * 2,
        minWidth: "100%",
        boxSizing: "border-box",
      }}
    >
      <div className="relative mx-auto" style={{ width: displayW, height: h }}>
        {children}
      </div>
    </div>
  );

  const designStage = (
    <div
      ref={designImageRef}
      data-canvas-target="design"
      className="absolute top-0 left-0 bg-white shadow-sm ring-1 ring-black/5 has-[>[data-crosshair]]:cursor-crosshair"
      style={{ width: displayW, height: designH }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- storage URL with explicit size */}
      <img
        src={design.url}
        alt="Design"
        width={design.width}
        height={design.height}
        draggable={false}
        decoding="async"
        fetchPriority="high"
        crossOrigin="anonymous"
        className="block size-full select-none"
      />
      {props.designLayer}
      {props.renderLayer?.("design", { width: displayW, height: designH })}
      {props.topLayer?.("design")}
    </div>
  );

  const buildStage = (inOverlay: boolean) =>
    build ? (
      <div
        ref={buildImageRef}
        data-canvas-target="build"
        className={cn(
          "absolute top-0 left-0 has-[>[data-crosshair]]:cursor-crosshair",
          !inOverlay && "bg-white shadow-sm ring-1 ring-black/5",
          inOverlay && props.align && "ring-2 ring-indigo-500",
        )}
        style={{ width: displayW, height: buildH, ...(inOverlay ? overlayStyle(transform, zoom) : null) }}
        data-overlay-dx={inOverlay ? transform.dx : undefined}
        data-overlay-dy={inOverlay ? transform.dy : undefined}
        data-overlay-scale={inOverlay ? transform.scale : undefined}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- storage URL with explicit size */}
        <img
          src={build.url}
          alt="Build shot"
          width={build.width}
          height={build.height}
          draggable={false}
          decoding="async"
          crossOrigin="anonymous"
          className="pointer-events-none block size-full select-none"
          style={inOverlay ? { opacity: prefs.opacity, mixBlendMode: prefs.difference ? "difference" : "normal" } : undefined}
        />
        {props.buildLayer}
        {props.renderLayer?.("build", { width: displayW, height: buildH })}
        {props.topLayer?.("build")}
        {inOverlay && props.align ? <AlignLayer transform={transform} zoom={zoom} buildWidth={displayW} onChange={props.align.onChange} /> : null}
      </div>
    ) : null;

  const header = (label: string, right?: ReactNode) => (
    <div className="flex h-9 shrink-0 items-center gap-2 px-4 text-xs">
      <span className="text-muted-foreground font-medium tracking-wide uppercase">{label}</span>
      <div className="ml-auto flex min-w-0 items-center gap-1">{right}</div>
    </div>
  );

  const buildPane = (
    <section aria-label="Build" className={cn("relative flex min-h-0 min-w-0 flex-1 flex-col", dropping && "bg-indigo-50")} {...dropProps}>
      {header("Build", props.buildHeader)}
      {build ? (
        <div ref={narrow ? measure : buildPaneRef} className={paneClass} {...paneHandlers} data-pane="build">
          {content(buildH, buildStage(false))}
        </div>
      ) : (
        <div ref={narrow ? measure : undefined} className="min-h-0 flex-1 overflow-auto" style={{ padding: CANVAS_PADDING }}>
          <div className="mx-auto" style={{ width: narrow ? "100%" : displayW, maxWidth: "100%", minHeight: Math.min(designH, 640) }}>
            {props.buildEmpty}
          </div>
        </div>
      )}
      {props.buildPanel}
      {props.buildBusy}
    </section>
  );

  const designPane = (
    <section aria-label="Design" className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {header("Design", props.designHeader)}
      <div ref={designRef} className={paneClass} {...paneHandlers} data-pane="design">
        {content(designH, designStage)}
      </div>
    </section>
  );

  let body: ReactNode;
  if (narrow) {
    body = (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex justify-center pt-3">{narrow.switcher}</div>
        {narrow.target === "design" ? designPane : buildPane}
      </div>
    );
  } else if (overlay) {
    body = (
      <section aria-label="Overlay" className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {header("Design + build overlay", props.buildHeader)}
        <div ref={overlayRef} className={paneClass} {...paneHandlers} data-pane="overlay">
          {content(Math.max(designH, overlayBuildBottom), (
            <>
              {designStage}
              {buildStage(true)}
            </>
          ))}
        </div>
        {props.buildPanel}
        {props.buildBusy}
      </section>
    );
  } else {
    body = (
      <>
        {designPane}
        <div className="w-px shrink-0 bg-neutral-300/70" />
        {buildPane}
      </>
    );
  }

  const mode: CanvasMode = overlay && props.align ? "align" : !props.canComment && props.tool !== "picker" ? "read" : props.tool;

  return (
    <CanvasCoordsContext.Provider value={coords}>
      <div className={cn("relative flex min-h-0 min-w-0 bg-neutral-200/70", props.className)} data-testid="screen-canvas" data-zoom={zoom.toFixed(3)}>
        {props.legend && !narrow && prefs.legend ? (
          <aside aria-label="Specs legend" className="w-60 shrink-0 overflow-y-auto border-r bg-white/70">
            {props.legend}
          </aside>
        ) : null}
        <div className="flex min-w-0 flex-1">{body}</div>
        {overlay ? props.alignPanel : null}
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center gap-1.5 px-4">
          {narrow ? null : <ModeChip mode={mode} />}
          <CanvasToolbar
            zoom={zoom}
            zoomSetting={prefs.zoom}
            onZoom={applyZoom}
            tool={props.tool}
            onTool={props.onToolChange}
            canComment={props.canComment}
            extra={props.toolbarExtra}
            prefs={prefs}
            setPrefs={setPrefs}
            hasBuild={build !== null}
            narrow={Boolean(narrow)}
            align={props.alignButton}
            help={props.help}
            showPanelToggle={!narrow}
          />
        </div>
      </div>
    </CanvasCoordsContext.Provider>
  );
}
