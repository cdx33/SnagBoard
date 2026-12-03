import type { Annotations, AnnotationText } from "@shared/package-schema";

/** Specs (SPEC §6.1): labels for fonts/colours and matching text boxes to a legend row. */

type FontLike = {
  family: string;
  style: string;
  size: number;
  lineHeightPx: number | null;
  letterSpacingPx: number;
};

export type SpecsSelection = { kind: "font"; key: string } | { kind: "color"; hex: string } | null;

const num = (n: number) => String(Math.round(n * 100) / 100);

export function fontKey(f: FontLike): string {
  return [f.family, f.style, num(f.size), f.lineHeightPx === null ? "auto" : num(f.lineHeightPx), num(f.letterSpacingPx)].join("|");
}

/** `Gotham Medium` */
export function fontName(f: FontLike): string {
  return `${f.family} ${f.style}`.trim();
}

/** `14/16` (size / line height). */
export function fontSize(f: FontLike): string {
  return `${num(f.size)}/${f.lineHeightPx === null ? "auto" : num(f.lineHeightPx)}`;
}

/** `ls 1` */
export function letterSpacing(f: FontLike): string {
  return `ls ${num(f.letterSpacingPx)}`;
}

export function colorNames(a: Annotations): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of a.colors) if (c.name) m.set(c.hex, c.name);
  return m;
}

/** `#3D3935 (Charcoal)` or `#3D3935`. */
export function colorLabel(hex: string, names: ReadonlyMap<string, string>): string {
  const name = names.get(hex);
  return name ? `${hex} (${name})` : hex;
}

/** Hover tooltip: `Gotham Medium · 14/14 · ls 1 · #3D3935 (Charcoal)`. */
export function textTooltip(t: AnnotationText, names: ReadonlyMap<string, string>): string {
  const parts = [fontName(t.font), fontSize(t.font), letterSpacing(t.font)];
  if (t.color) parts.push(colorLabel(t.color, names));
  return parts.join(" · ");
}

export function textMatches(t: AnnotationText, sel: SpecsSelection): boolean {
  if (!sel) return false;
  if (sel.kind === "font") return fontKey(t.font) === sel.key;
  return t.color === sel.hex;
}

/** How many text boxes a legend row highlights. */
export function countMatches(a: Annotations, sel: SpecsSelection): number {
  return a.texts.filter((t) => textMatches(t, sel)).length;
}
