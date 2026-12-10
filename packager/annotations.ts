/**
 * Screen subtree → annotations JSON (docs/PACKAGER.md "Annotations", PACKAGE-FORMAT §1). Pure.
 * All coordinates are in frame units (origin = top-left of the screen frame).
 */
import type { Annotations, AnnotationText } from "@shared/package-schema";
import type { ComponentIndex, FigmaBox, FigmaColor, FigmaNode, FigmaPaint, FigmaStyleMeta, FigmaTypeStyle } from "./figma-types";
import { EMPTY_TOKENS, fontTokenName, type TokenNames } from "./tokens";
import { buildTree } from "./tree";

export const IGNORED_SUBTREES = /^(status bar|home indicator|keyboard)$/i;
const AUTO_NAME = /^(Frame|Group|Rectangle|Vector|Ellipse|Line) ?\d*$/i;
const LAYER_TYPES = new Set(["FRAME", "INSTANCE", "COMPONENT"]);
const MAX_LAYER_DEPTH = 4;
/** PACKAGE-FORMAT §1 `components`: visible instances up to this depth (screen frame = 0). */
const MAX_COMPONENT_DEPTH = 6;
const MAX_TEXT = 120;

type Kind = "text" | "fill" | "stroke";
type FontSpec = AnnotationText["font"];

export const round = (n: number) => Math.round(n * 100) / 100;

export function toHex(c: FigmaColor): string {
  const h = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, "0");
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`.toUpperCase();
}

export function firstSolid(paints: FigmaPaint[] | undefined): FigmaPaint | null {
  return paints?.find((p) => p.type === "SOLID" && p.visible !== false && p.color) ?? null;
}

const WEIGHT_NAMES: Record<number, string> = {
  100: "Thin", 200: "ExtraLight", 300: "Light", 400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold", 800: "ExtraBold", 900: "Black",
};

export function fontStyleName(style: FigmaTypeStyle): string {
  if (style.fontStyle) return style.fontStyle;
  const ps = style.fontPostScriptName;
  if (ps && ps.includes("-")) return ps.slice(ps.lastIndexOf("-") + 1);
  return WEIGHT_NAMES[Math.round((style.fontWeight ?? 400) / 100) * 100] ?? "Regular";
}

export function fontSpec(style: FigmaTypeStyle): FontSpec {
  return {
    family: style.fontFamily ?? "Unknown",
    style: fontStyleName(style),
    weight: style.fontWeight ?? 400,
    size: style.fontSize && style.fontSize > 0 ? style.fontSize : 1,
    lineHeightPx: style.lineHeightPx !== undefined ? round(style.lineHeightPx) : null,
    letterSpacingPx: round(style.letterSpacing ?? 0),
    textCase: style.textCase ?? null,
  };
}

export function intersects(b: { x: number; y: number; w: number; h: number }, frame: { width: number; height: number }) {
  return b.x <= frame.width && b.y <= frame.height && b.x + b.w >= 0 && b.y + b.h >= 0;
}

/** A TEXT node's characters and its most used style (+ fills) — `mixed` when it has several styles. */
export function resolveTextStyle(node: FigmaNode): { characters: string; style: FigmaTypeStyle; fills: FigmaPaint[] | undefined; mixed: boolean } | null {
  const characters = (node.characters ?? "").trim();
  if (!characters) return null;
  const base = node.style ?? {};
  const overrides = node.characterStyleOverrides ?? [];
  const mixed = overrides.some((id) => id !== 0);
  let style: FigmaTypeStyle = base;
  let fills = node.fills;
  if (mixed) {
    // Most used style across characters (0 = base style; chars beyond the overrides array use the base).
    const counts = new Map<number, number>([[0, Math.max(0, characters.length - overrides.length)]]);
    for (const id of overrides) counts.set(id, (counts.get(id) ?? 0) + 1);
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]![0];
    const override = top !== 0 ? node.styleOverrideTable?.[String(top)] : undefined;
    if (override) {
      style = { ...base, ...override };
      if (override.fills) fills = override.fills;
    }
  }
  return { characters, style, fills, mixed };
}

export function buildAnnotations(
  screen: FigmaNode,
  styles: Record<string, FigmaStyleMeta> = {},
  tokens: TokenNames = EMPTY_TOKENS,
  index: ComponentIndex = {},
): Annotations {
  const origin = screen.absoluteBoundingBox;
  if (!origin) throw new Error(`Screen ${screen.id} has no bounding box`);
  const frame = { width: origin.width, height: origin.height };
  const rel = (b: FigmaBox) => ({ x: round(b.x - origin.x), y: round(b.y - origin.y), w: round(b.width), h: round(b.height) });
  const styleName = (id: string | undefined) => (id ? styles[id]?.name ?? null : null);

  const texts: AnnotationText[] = [];
  const layers: Annotations["layers"] = [];
  const components: NonNullable<Annotations["components"]> = [];
  const componentInfo = (id: string | undefined): { componentName: string | null; variant: string | null } => {
    const meta = id ? index.components?.[id] : undefined;
    if (!meta) return { componentName: null, variant: null };
    const set = meta.componentSetId ? index.componentSets?.[meta.componentSetId] : undefined;
    return set ? { componentName: set.name.trim(), variant: meta.name.trim() } : { componentName: meta.name.trim(), variant: null };
  };
  const colors = new Map<string, { hex: string; name: string | null; uses: number; kinds: Set<Kind> }>();
  const fonts = new Map<string, FontSpec & { name: string | null; uses: number }>();

  const addColor = (paint: FigmaPaint | null, kind: Kind, name: string | null) => {
    if (!paint?.color) return;
    const hex = toHex(paint.color);
    const entry = colors.get(hex) ?? { hex, name: null, uses: 0, kinds: new Set<Kind>() };
    entry.uses++;
    entry.kinds.add(kind);
    entry.name ??= name ?? tokens.colors[hex] ?? null;
    colors.set(hex, entry);
  };

  const visit = (node: FigmaNode, depth: number) => {
    if (node.visible === false) return;
    if (depth > 0 && IGNORED_SUBTREES.test(node.name.trim())) return;
    const b = node.absoluteBoundingBox ? rel(node.absoluteBoundingBox) : null;
    if (depth > 0 && b && !intersects(b, frame)) return;

    if (node.type === "TEXT") {
      const text = visitText(node);
      if (text && b) {
        texts.push({ ...text, box: b });
        const key = JSON.stringify([text.font.family, text.font.style, text.font.size, text.font.lineHeightPx, text.font.letterSpacingPx]);
        const existing = fonts.get(key);
        const name = text.styleName ?? fontTokenName(tokens, text.font.family, text.font.style, text.font.size);
        if (existing) {
          existing.uses++;
          existing.name ??= name;
        } else {
          const { family, style, weight, size, lineHeightPx, letterSpacingPx } = text.font;
          fonts.set(key, { family, style, weight, size, lineHeightPx, letterSpacingPx, name, uses: 1 });
        }
      }
    } else {
      for (const p of node.fills ?? []) if (p.type === "SOLID" && p.visible !== false) addColor(p, "fill", styleName(node.styles?.fill));
    }
    for (const p of node.strokes ?? []) if (p.type === "SOLID" && p.visible !== false) addColor(p, "stroke", styleName(node.styles?.stroke));

    if (depth > 0 && depth <= MAX_LAYER_DEPTH && b && LAYER_TYPES.has(node.type) && !AUTO_NAME.test(node.name.trim())) {
      layers.push({ nodeId: node.id, name: node.name.trim(), box: b });
    }
    if (depth > 0 && depth <= MAX_COMPONENT_DEPTH && b && node.type === "INSTANCE") {
      components.push({ nodeId: node.id, name: node.name.trim(), ...componentInfo(node.componentId), box: b });
    }
    for (const child of node.children ?? []) visit(child, depth + 1);
  };

  const visitText = (node: FigmaNode): Omit<AnnotationText, "box"> | null => {
    const resolved = resolveTextStyle(node);
    if (!resolved) return null;
    const { characters, style, fills, mixed } = resolved;
    const fill = firstSolid(fills);
    // Every text colour counts once per text node, as kind "text".
    for (const p of fills ?? []) if (p.type === "SOLID" && p.visible !== false) addColor(p, "text", styleName(node.styles?.fill));
    return {
      nodeId: node.id,
      name: node.name,
      text: characters.slice(0, MAX_TEXT),
      font: fontSpec(style),
      color: fill?.color ? toHex(fill.color) : null,
      opacity: fill?.color ? round(Math.min(1, Math.max(0, (fill.opacity ?? 1) * fill.color.a))) : 1,
      styleName: styleName(node.styles?.text),
      mixed,
    };
  };

  visit(screen, 0);

  return {
    screenKey: screen.id.replace(":", "-"),
    frame,
    texts,
    layers,
    components,
    tree: buildTree(screen, styles, tokens, index),
    colors: [...colors.values()]
      .sort((a, b) => b.uses - a.uses || a.hex.localeCompare(b.hex))
      .map((c) => ({ hex: c.hex, name: c.name, uses: c.uses, kinds: (["text", "fill", "stroke"] as const).filter((k) => c.kinds.has(k)) })),
    fonts: [...fonts.values()].sort((a, b) => b.uses - a.uses),
  };
}
