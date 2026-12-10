"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { colorNameOf, colorWithName, hitTest, plainSpecLine, specsOf, type AnnotatedElement, type ExpectedSpecs, type OverlayTransform } from "@shared/expected-specs";
import { elementFromNode, expectedFromElement, type IssueElement } from "@shared/element";
import type { Annotations } from "@shared/package-schema";
import { toast } from "sonner";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePixelSampler } from "@/hooks/use-pixel-sampler";
import { clientToNormalized, isInside, type Point } from "@/lib/step/coords";
import { measure, otherBoxes, type Measurement } from "@/lib/step/measure";
import { buildToFrame } from "@/lib/step/overlay";
import type { CanvasCoords, CanvasTarget, CanvasTool } from "./canvas-coords";
import { copyWithToast } from "./copy-toast";
import type { Targeting } from "./use-targeting";

/** What is under the cursor (SPEC §6.1 hover inspect / colour picker). */
export interface InspectHit {
  target: CanvasTarget;
  /** 0..1 on the target image. */
  n: Point;
  /** Design frame px; null for a build point that can't be mapped to the design. */
  frame: Point | null;
  /** Design: the hovered element. Build (picker): the text element expected at that place. */
  element: AnnotatedElement | null;
  specs: ExpectedSpecs | null;
  /** Picker only: the pixel colour under the cursor. */
  pixel: string | null;
  /** B16: the design tree node (index) and its element snapshot; null without a tree or nothing there. */
  node: number | null;
  el: IssueElement | null;
  /** Build hover through the shared-width guess (no saved alignment). */
  approx: boolean;
}

interface Shot {
  url: string;
  width: number;
  height: number;
  overlay: OverlayTransform | null;
}

/** Touch screens have no hover: inspect is off there. */
const NO_HOVER = "(hover: none)";

/**
 * Hover inspect, Alt measure and the colour picker (SPEC §6.1). Listens on the window so it works over pins and in
 * every canvas layout; only points inside a canvas pane count. Ignores touch/pen and pressed buttons (dragging,
 * drawing, panning).
 */
export function useInspector({
  coordsRef,
  annotations,
  frame,
  tool,
  designUrl,
  shot,
  targeting,
}: {
  coordsRef: RefObject<CanvasCoords | null>;
  annotations: Annotations | undefined;
  frame: { width: number; height: number };
  tool: CanvasTool;
  designUrl: string;
  /** Shown build shot with its live alignment (unsaved Align changes included). */
  shot: Shot | null;
  /** The screen's design tree (B16); null for packages made before B16. */
  targeting: Targeting | null;
}) {
  const touch = useMediaQuery(NO_HOVER);
  const enabled = !touch && annotations !== undefined;
  const picker = tool === "picker" && !touch;
  /** Comment mode with a tree also inspects the build shot, through the alignment (SPEC §6.1). */
  const buildHover = picker || (tool === "comment" && targeting !== null);
  const [hover, setHover] = useState<InspectHit | null>(null);
  const [last, setLast] = useState<{ url: string; hit: InspectHit } | null>(null);
  const [alt, setAlt] = useState(false);
  const designSampler = usePixelSampler(designUrl, picker);
  const buildSampler = usePixelSampler(shot?.url ?? null, picker);

  const resolve = useCallback(
    (target: CanvasTarget, clientX: number, clientY: number): InspectHit | null => {
      const r = coordsRef.current?.getRect(target);
      if (!r || !annotations || !isInside({ x: clientX, y: clientY }, r)) return null;
      const n = clientToNormalized({ x: clientX, y: clientY }, r);
      const sampler = target === "design" ? designSampler : buildSampler;
      const pixel = picker ? sampler.sample(n.x, n.y) : null;
      // B16: the tree's deepest meaningful node (the picker on a build shot keeps comparing with texts).
      if (targeting && !(picker && target === "build")) {
        const t = targeting.at(target, n);
        const el = t.index !== null ? elementFromNode(targeting.nodes, t.index, target === "build" ? "alignment" : "hover", t.approx) : null;
        return {
          target,
          n,
          frame: t.frame,
          element: t.index !== null ? { kind: "layer", index: -1, box: targeting.nodes[t.index]!.visibleBox } : null,
          specs: expectedFromElement(el),
          pixel,
          node: t.index,
          el,
          approx: t.approx,
        };
      }
      let framePt: Point | null;
      if (target === "design") framePt = { x: n.x * frame.width, y: n.y * frame.height };
      else framePt = shot ? buildToFrame(n, shot, frame) : null;
      const element = framePt ? hitTest(annotations, framePt, target === "design" ? "all" : "text") : null;
      return {
        target,
        n,
        frame: framePt,
        element,
        specs: element ? specsOf(annotations, element) : null,
        pixel,
        node: null,
        el: null,
        approx: false,
      };
    },
    [annotations, buildSampler, coordsRef, designSampler, frame, picker, shot, targeting],
  );

  /** Which image a pointer over a pane points at (Overlay: the build shot where it covers the design, in picker mode). */
  const targetAt = useCallback(
    (el: Element, x: number, y: number): CanvasTarget | null => {
      const pane = el.closest<HTMLElement>("[data-pane]")?.dataset.pane;
      if (pane === "design") return "design";
      if (pane === "build") return buildHover ? "build" : null;
      if (pane !== "overlay") return null;
      if (buildHover) {
        const b = coordsRef.current?.getRect("build");
        if (b && isInside({ x, y }, b)) return "build";
      }
      return "design";
    },
    [buildHover, coordsRef],
  );

  // ---------- pointer (rAF-throttled) ----------
  const resolveRef = useRef(resolve);
  const targetAtRef = useRef(targetAt);
  useEffect(() => {
    resolveRef.current = resolve;
    targetAtRef.current = targetAt;
  });
  const lastEvent = useRef<{ el: Element | null; x: number; y: number; alt: boolean } | null>(null);
  const hoverRef = useRef<InspectHit | null>(null);
  const update = useCallback(() => {
    const e = lastEvent.current;
    const target = e?.el ? targetAtRef.current(e.el, e.x, e.y) : null;
    const hit = e && target ? resolveRef.current(target, e.x, e.y) : null;
    hoverRef.current = hit;
    setHover((prev) => (sameHit(prev, hit) ? prev : hit));
    if (hit && (hit.element || hit.pixel)) setLast({ url: designUrl, hit });
  }, [designUrl]);

  useEffect(() => {
    if (!enabled) return;
    let frameReq = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      lastEvent.current = e.buttons !== 0 ? null : { el: e.target instanceof Element ? e.target : null, x: e.clientX, y: e.clientY, alt: e.altKey };
      setAlt(e.altKey);
      if (!frameReq) {
        frameReq = requestAnimationFrame(() => {
          frameReq = 0;
          update();
        });
      }
    };
    const leave = () => {
      lastEvent.current = null;
      hoverRef.current = null;
      setHover(null);
    };
    // Scrolling or zooming moves the image under a still cursor.
    const scroll = () => {
      if (lastEvent.current && !frameReq) frameReq = requestAnimationFrame(() => ((frameReq = 0), update()));
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", move);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("scroll", scroll, true);
    return () => {
      cancelAnimationFrame(frameReq);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("scroll", scroll, true);
    };
  }, [enabled, update]);

  // Re-resolve when the tool, the shot or its alignment changes under a still cursor.
  useEffect(() => {
    const t = requestAnimationFrame(update);
    return () => cancelAnimationFrame(t);
  }, [update, designSampler.state, buildSampler.state]);

  // ---------- Alt (useShortcuts ignores modifiers) ----------
  useEffect(() => {
    if (!enabled) return;
    const down = (e: KeyboardEvent) => {
      if (e.key !== "Alt") return;
      e.preventDefault(); // Windows/Linux: don't focus the browser menu bar
      setAlt(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === "Alt") setAlt(false);
    };
    const blur = () => setAlt(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [enabled]);

  // ---------- levels: `[` parent, `]` one deeper (SPEC §6.2 Levels) ----------
  const levelUp = useCallback(() => {
    const h = hoverRef.current;
    if (!targeting || !h || h.node === null) return;
    targeting.up(h.node);
    update();
  }, [targeting, update]);
  const levelDown = useCallback(() => {
    const h = hoverRef.current;
    if (!targeting || !h || h.node === null || !h.frame) return;
    targeting.down(h.node, h.frame);
    update();
  }, [targeting, update]);

  // ---------- measure ----------
  const measurement = useMemo<Measurement | null>(() => {
    if (!alt || !annotations || hover?.target !== "design" || !hover.element) return null;
    return measure(hover.element.box, otherBoxes(annotations, hover.element), frame);
  }, [alt, annotations, frame, hover]);

  // ---------- picker click ----------
  const pick = useCallback(
    (target: CanvasTarget, clientX: number, clientY: number, shift: boolean) => {
      const hit = resolve(target, clientX, clientY);
      if (!hit || !annotations) return;
      setLast({ url: designUrl, hit });
      const text = hit.specs?.kind === "text" ? hit.specs : null;
      if (shift && hit.specs) {
        void copyWithToast(plainSpecLine(hit.specs), { swatch: text?.color ?? null });
        return;
      }
      const hex = target === "design" ? (text?.color ?? hit.pixel) : hit.pixel;
      if (!hex) {
        toast.error("Couldn't read the colour here. The image may still be loading — try again.");
        return;
      }
      void copyWithToast(hex, { label: colorWithName(hex, colorNameOf(annotations, hex)), swatch: hex });
    },
    [annotations, designUrl, resolve],
  );

  const shown = hover ?? (last && last.url === designUrl ? last.hit : null);
  const samplerError =
    (shown?.target === "build" ? buildSampler.state : designSampler.state) === "error" && picker;

  return {
    enabled,
    picker,
    /** Under the cursor now (drives the outline and the measure lines). */
    hover,
    /** Shown in the Inspector: the hover, else the last inspected element of this screen. */
    shown,
    alt: alt && enabled,
    measurement,
    samplerError,
    pick,
    levelUp,
    levelDown,
  };
}

export type Inspector = ReturnType<typeof useInspector>;

function sameHit(a: InspectHit | null, b: InspectHit | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.target === b.target &&
    a.pixel === b.pixel &&
    a.element?.kind === b.element?.kind &&
    a.element?.index === b.element?.index &&
    a.node === b.node &&
    a.approx === b.approx &&
    (a.frame === null) === (b.frame === null)
  );
}
