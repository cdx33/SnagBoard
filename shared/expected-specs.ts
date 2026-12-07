import { z } from "zod";
import { LIMITS } from "./constants";
import { boxSchema, fontSpecSchema, hexColorSchema, type Annotations } from "./package-schema";

/**
 * Expected specs of an issue (SPEC §4 `issues.expectedSpecs`, §6.2): the annotated element the issue was created over,
 * copied from the screen's annotations at creation time (frame px). Also the overlay alignment of a build shot (§4).
 */

const name = z.string().min(1).max(200);
const nodeId = z.string().min(1).max(200);

export const expectedSpecsSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    nodeId,
    name,
    box: boxSchema,
    font: fontSpecSchema,
    color: hexColorSchema.nullable(),
    colorName: z.string().max(200).nullable(),
    styleName: z.string().max(200).nullable(),
  }),
  z.object({ kind: z.literal("layer"), nodeId, name, box: boxSchema }),
]);
export type ExpectedSpecs = z.infer<typeof expectedSpecsSchema>;

export const overlayTransformSchema = z.object({
  /** Offset of the build shot's top-left from the design's, in design (frame) px. */
  dx: z.number().finite(),
  dy: z.number().finite(),
  /** × the fitted width (1 = the build shot shown at the design's width). */
  scale: z.number().min(LIMITS.overlayScale.min).max(LIMITS.overlayScale.max),
});
export type OverlayTransform = z.infer<typeof overlayTransformSchema>;

const num = (n: number) => String(Math.round(n * 100) / 100);

type FontLike = { family: string; style: string; size: number; lineHeightPx: number | null; letterSpacingPx: number };

/** `Gotham Medium 14/14` (+ ` · ls 1` when letter spacing ≠ 0). */
export function fontLine(f: FontLike): string {
  const base = `${`${f.family} ${f.style}`.trim()} ${num(f.size)}/${f.lineHeightPx === null ? "auto" : num(f.lineHeightPx)}`;
  return f.letterSpacingPx ? `${base} · ls ${num(f.letterSpacingPx)}` : base;
}

/** `#542338 (Cherry Cocoa)` or `#542338`. */
export function colorWithName(hex: string, colorName: string | null | undefined): string {
  return colorName ? `${hex} (${colorName})` : hex;
}

/**
 * One line for exports, the draft form and the colour picker:
 * text → `Gotham Medium 14/14 · ls 1 · #542338 (Cherry Cocoa)`; layer → `image-VGallery · 430×500`.
 */
export function specLine(s: ExpectedSpecs): string {
  if (s.kind === "layer") return `${s.name} · ${num(s.box.w)}×${num(s.box.h)}`;
  const font = fontLine(s.font);
  return s.color ? `${font} · ${colorWithName(s.color, s.colorName)}` : font;
}

/** The text spec line without the token name: `Gotham Medium 14/14 · #542338` (Shift+click in the colour picker). */
export function plainSpecLine(s: ExpectedSpecs): string {
  return s.kind === "text" ? specLine({ ...s, colorName: null }) : specLine(s);
}

type Box = { x: number; y: number; w: number; h: number };
export type AnnotatedElement =
  | { kind: "text"; index: number; box: Box }
  | { kind: "layer"; index: number; box: Box };

const contains = (b: Box, p: { x: number; y: number }) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;

/** Smallest annotated box (text or named layer) containing `p` (frame px); texts win ties. Null when none. */
export function hitTest(a: Annotations, p: { x: number; y: number }, kinds: "all" | "text" = "all"): AnnotatedElement | null {
  let best: AnnotatedElement | null = null;
  let bestArea = Infinity;
  for (let index = 0; index < a.texts.length; index++) {
    const b = a.texts[index]!.box;
    if (contains(b, p) && b.w * b.h < bestArea) {
      best = { kind: "text", index, box: b };
      bestArea = b.w * b.h;
    }
  }
  if (kinds === "all") {
    for (let index = 0; index < a.layers.length; index++) {
      const b = a.layers[index]!.box;
      if (contains(b, p) && b.w * b.h < bestArea) {
        best = { kind: "layer", index, box: b };
        bestArea = b.w * b.h;
      }
    }
  }
  return best;
}

/** The colour name for a hex from the annotations' colour list (exact match). */
export function colorNameOf(a: Annotations, hex: string | null | undefined): string | null {
  if (!hex) return null;
  return a.colors.find((c) => c.hex === hex)?.name ?? null;
}

/** ExpectedSpecs for an element of the annotations. */
export function specsOf(a: Annotations, el: AnnotatedElement): ExpectedSpecs {
  if (el.kind === "layer") {
    const l = a.layers[el.index]!;
    return { kind: "layer", nodeId: l.nodeId, name: l.name, box: l.box };
  }
  const t = a.texts[el.index]!;
  const { family, style, weight, size, lineHeightPx, letterSpacingPx } = t.font;
  return {
    kind: "text",
    nodeId: t.nodeId,
    name: t.name,
    box: t.box,
    font: { family, style, weight, size, lineHeightPx, letterSpacingPx },
    color: t.color,
    colorName: colorNameOf(a, t.color),
    styleName: t.styleName,
  };
}

/** Expected specs at a frame point (smallest box wins), or null. */
export function specsAt(a: Annotations, p: { x: number; y: number }, kinds: "all" | "text" = "all"): ExpectedSpecs | null {
  const el = hitTest(a, p, kinds);
  return el ? specsOf(a, el) : null;
}
