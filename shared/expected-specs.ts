import { z } from "zod";
import { LIMITS } from "./constants";
import { boxSchema, fontSpecSchema, hexColorSchema, type Annotations } from "./package-schema";

/**
 * Expected specs of an issue (SPEC §4 `issues.expectedSpecs`, §6.2): the annotated element the issue was created over,
 * copied from the screen's annotations at creation time (frame px). Also the overlay alignment of a build shot (§4).
 */

const name = z.string().min(1).max(200);
const nodeId = z.string().min(1).max(200);
/** `#RRGGBB` or `#RRGGBBAA` with an optional token name. */
const namedHexSchema = z.object({ hex: z.string().regex(/^#[0-9A-F]{6}([0-9A-F]{2})?$/), name: z.string().max(200).nullable() });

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
  z.object({
    kind: z.literal("layer"),
    nodeId,
    name,
    box: boxSchema,
    /** B17: the element's kind, so the line shows the values that matter for it (size is the box). */
    nodeKind: z.enum(["icon", "container", "image", "shape"]).optional(),
    fill: namedHexSchema.nullable().optional(),
    stroke: namedHexSchema.nullable().optional(),
    strokeWeight: z.number().nonnegative().optional(),
    background: namedHexSchema.nullable().optional(),
    radius: z.union([z.number(), z.tuple([z.number(), z.number(), z.number(), z.number()])]).optional(),
    padding: z.object({ top: z.number(), right: z.number(), bottom: z.number(), left: z.number() }).optional(),
    gap: z.number().optional(),
  }),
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
  if (s.kind === "layer") return layerLine(s);
  const font = fontLine(s.font);
  return s.color ? `${font} · ${colorWithName(s.color, s.colorName)}` : font;
}

type LayerSpecs = Extract<ExpectedSpecs, { kind: "layer" }>;
const named = (c: { hex: string; name: string | null }) => colorWithName(c.hex, c.name);
const radiusText = (r: number | readonly number[]) =>
  typeof r === "number" ? num(r) : r.every((v) => v === r[0]) ? num(r[0]!) : r.map(num).join("/");

/**
 * Layer Expected by kind (B17): icon / shape `24×24 · fill #542338 · stroke #000000 1.5`; container
 * `398×96 · background #FFFFFF · radius 12 · padding 8/16/8/16 · gap 12`; image `430×500 · radius 8`.
 * Without a kind (older issues, annotations): `name · W×H`.
 */
function layerLine(s: LayerSpecs): string {
  const size = `${num(s.box.w)}×${num(s.box.h)}`;
  if (!s.nodeKind) return `${s.name} · ${size}`;
  const parts = [size];
  if (s.nodeKind === "icon" || s.nodeKind === "shape") {
    if (s.fill) parts.push(`fill ${named(s.fill)}`);
    if (s.stroke) parts.push(`stroke ${named(s.stroke)}${s.strokeWeight ? ` ${num(s.strokeWeight)}` : ""}`);
  } else if (s.nodeKind === "container") {
    if (s.background) parts.push(`background ${named(s.background)}`);
    if (s.radius !== undefined) parts.push(`radius ${radiusText(s.radius)}`);
    if (s.padding) parts.push(`padding ${[s.padding.top, s.padding.right, s.padding.bottom, s.padding.left].map(num).join("/")}`);
    if (s.gap !== undefined) parts.push(`gap ${num(s.gap)}`);
  } else if (s.radius !== undefined) {
    parts.push(`radius ${radiusText(s.radius)}`);
  }
  return parts.join(" · ");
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
