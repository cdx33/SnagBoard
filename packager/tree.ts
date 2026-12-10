/**
 * Screen subtree → element tree (docs/PACKAGER.md "Annotations" → Tree, PACKAGE-FORMAT §1 `tree`, B16). Pure.
 * Every visible node in pre-order with compact keys; boxes in frame units, visible boxes clipped by the frame and by
 * `clipsContent` ancestors.
 */
import type { DesignTree, TreeKind, TreeNode, TreeSpec } from "@shared/design-tree";
import { firstSolid, fontStyleName, IGNORED_SUBTREES, resolveTextStyle, round, toHex } from "./annotations";
import type { ComponentIndex, FigmaColor, FigmaNode, FigmaPaint, FigmaStyleMeta } from "./figma-types";
import { EMPTY_TOKENS, type TokenNames } from "./tokens";

/** PACKAGE-FORMAT §1: one screen's tree above this many bytes of JSON → a build warning. */
export const TREE_WARN_BYTES = 2 * 1024 * 1024;
const MAX_CHARS = 120;
const ICON_VECTORS = new Set(["VECTOR", "BOOLEAN_OPERATION", "STAR", "REGULAR_POLYGON"]);
const VECTOR_TYPES = new Set([...ICON_VECTORS, "LINE", "ELLIPSE", "RECTANGLE"]);
const CONTAINERS = new Set(["FRAME", "GROUP", "INSTANCE", "COMPONENT", "COMPONENT_SET", "SECTION"]);
const ICON_CONTAINERS = new Set(["FRAME", "GROUP", "INSTANCE", "COMPONENT"]);
const ICON_NAME = /(^|[^a-z])(icons?|ic|glyph|chevron|arrow|close|logo)([^a-z]|$)/i;
/** An icon by name / component is at most this size; one made of vectors only at most VECTOR_ICON_MAX. */
const ICON_MAX = 64;
const VECTOR_ICON_MAX = 96;

type Quad = [number, number, number, number];

const visible = (p: FigmaPaint) => p.visible !== false;
const solids = (paints: FigmaPaint[] | undefined) => (paints ?? []).filter((p) => p.type === "SOLID" && visible(p) && p.color);

/** `#RRGGBB`, or `#RRGGBBAA` when the paint (or effect colour) has alpha < 1. */
function paintHex(color: FigmaColor, opacity = 1): string {
  const hex = toHex(color);
  const a = Math.min(1, Math.max(0, color.a * opacity));
  return a < 0.999 ? `${hex}${Math.round(a * 255).toString(16).padStart(2, "0").toUpperCase()}` : hex;
}

const fillHexes = (paints: FigmaPaint[] | undefined) => solids(paints).map((p) => paintHex(p.color!, p.opacity ?? 1));

function radius(node: FigmaNode): number | Quad | undefined {
  const r = node.rectangleCornerRadii;
  if (r && r.length === 4) {
    const q = r.map(round) as Quad;
    return q.every((v) => v === q[0]) ? q[0] : q;
  }
  return node.cornerRadius !== undefined ? round(node.cornerRadius) : undefined;
}

function isVectorOnly(node: FigmaNode): boolean {
  const kids = (node.children ?? []).filter((c) => c.visible !== false);
  if (kids.length === 0) return false;
  return kids.every((c) => (VECTOR_TYPES.has(c.type) && !(c.fills ?? []).some((p) => p.type === "IMAGE")) || (ICON_CONTAINERS.has(c.type) && isVectorOnly(c)));
}

const hasImage = (node: FigmaNode) => (node.fills ?? []).some((p) => p.type === "IMAGE" && visible(p));

export function buildTree(
  screen: FigmaNode,
  styles: Record<string, FigmaStyleMeta> = {},
  tokens: TokenNames = EMPTY_TOKENS,
  index: ComponentIndex = {},
): DesignTree {
  void tokens; // colour names are resolved in the app from the annotations' `colors` (which use the tokens)
  const origin = screen.absoluteBoundingBox;
  if (!origin) throw new Error(`Screen ${screen.id} has no bounding box`);
  const styleName = (id: string | undefined) => (id ? styles[id]?.name ?? null : null);
  const nodes: TreeNode[] = [];

  const componentOf = (node: FigmaNode): { c?: string | null; vp?: Record<string, string> } => {
    if (node.type !== "INSTANCE") return {};
    const meta = node.componentId ? index.components?.[node.componentId] : undefined;
    const set = meta?.componentSetId ? index.componentSets?.[meta.componentSetId] : undefined;
    const c = set ? set.name.trim() : meta ? meta.name.trim() : null;
    const vp: Record<string, string> = {};
    for (const [key, prop] of Object.entries(node.componentProperties ?? {})) {
      if (prop.type === "VARIANT" && prop.value !== undefined) vp[key.split("#")[0]!.trim()] = String(prop.value);
    }
    if (Object.keys(vp).length === 0 && set && meta) {
      for (const part of meta.name.split(",")) {
        const [k, v] = part.split("=");
        if (k && v) vp[k.trim()] = v.trim();
      }
    }
    return { c, ...(Object.keys(vp).length > 0 ? { vp } : {}) };
  };

  const kindOf = (node: FigmaNode, w: number, h: number, insideIcon: boolean): TreeKind => {
    if (node.type === "TEXT") return "text";
    if (insideIcon) return "shape";
    const kids = (node.children ?? []).filter((c) => c.visible !== false);
    if (hasImage(node) && kids.length === 0) return "image";
    if (ICON_VECTORS.has(node.type)) return w <= VECTOR_ICON_MAX && h <= VECTOR_ICON_MAX ? "icon" : "shape";
    if (ICON_CONTAINERS.has(node.type)) {
      const comp = componentOf(node).c ?? "";
      if (w <= ICON_MAX && h <= ICON_MAX && (ICON_NAME.test(node.name) || ICON_NAME.test(comp))) return "icon";
      if (w <= VECTOR_ICON_MAX && h <= VECTOR_ICON_MAX && isVectorOnly(node)) return "icon";
    }
    return CONTAINERS.has(node.type) ? "container" : "shape";
  };

  /** Solid fills of an icon and its vectors, unique, most used first. */
  const iconPaint = (node: FigmaNode): TreeSpec => {
    const counts = new Map<string, number>();
    let stroke: string | null = null;
    let weight = 0;
    let fn: string | null = null;
    const walk = (n: FigmaNode) => {
      if (n.visible === false) return;
      for (const hex of fillHexes(n.fills)) counts.set(hex, (counts.get(hex) ?? 0) + 1);
      fn ??= solids(n.fills).length > 0 ? styleName(n.styles?.fill) : null;
      const s = solids(n.strokes)[0];
      if (!stroke && s?.color) {
        stroke = paintHex(s.color, s.opacity ?? 1);
        weight = round(n.strokeWeight ?? 1);
      }
      for (const c of n.children ?? []) walk(c);
    };
    walk(node);
    const f = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
    return { ...(f.length ? { f } : {}), ...(fn ? { fn } : {}), st: stroke, sw: stroke ? weight : 0 };
  };

  const paint = (node: FigmaNode): TreeSpec => {
    const out: TreeSpec = {};
    const f = fillHexes(node.fills);
    if (f.length) {
      out.f = f;
      const fn = styleName(node.styles?.fill);
      if (fn) out.fn = fn;
    }
    const s = solids(node.strokes)[0];
    if (s?.color) {
      out.st = paintHex(s.color, s.opacity ?? 1);
      out.sw = round(node.strokeWeight ?? 1);
    }
    const r = radius(node);
    if (r !== undefined) out.r = r;
    return out;
  };

  const specOf = (node: FigmaNode, kind: TreeKind): TreeSpec => {
    let spec: TreeSpec = {};
    if (kind === "text") {
      const t = resolveTextStyle(node);
      if (t) {
        const st = t.style;
        const fill = firstSolid(t.fills);
        spec = {
          ff: st.fontFamily ?? "Unknown",
          fs: fontStyleName(st),
          fw: st.fontWeight ?? 400,
          sz: st.fontSize && st.fontSize > 0 ? st.fontSize : 1,
          lh: st.lineHeightPx !== undefined ? round(st.lineHeightPx) : null,
          ls: round(st.letterSpacing ?? 0),
          tc: st.textCase ?? null,
          ta: st.textAlignHorizontal ?? null,
          col: fill?.color ? toHex(fill.color) : null,
          op: fill?.color ? round(Math.min(1, Math.max(0, (fill.opacity ?? 1) * fill.color.a))) : 1,
          sn: styleName(node.styles?.text),
          ch: t.characters.slice(0, MAX_CHARS),
          ...(t.mixed ? { mx: true } : {}),
        };
      }
    } else if (kind === "icon") {
      spec = iconPaint(node);
    } else if (kind === "image") {
      const img = (node.fills ?? []).find((p) => p.type === "IMAGE" && visible(p));
      const r = radius(node);
      spec = { ...(r !== undefined ? { r } : {}), ...(img?.scaleMode ? { sm: img.scaleMode } : {}) };
    } else {
      spec = paint(node);
      if (kind === "container") {
        if (node.layoutMode === "HORIZONTAL" || node.layoutMode === "VERTICAL") {
          spec.al = {
            d: node.layoutMode === "HORIZONTAL" ? "H" : "V",
            p: [node.paddingTop ?? 0, node.paddingRight ?? 0, node.paddingBottom ?? 0, node.paddingLeft ?? 0].map(round) as Quad,
            g: round(node.itemSpacing ?? 0),
            pa: node.primaryAxisAlignItems ?? "MIN",
            ca: node.counterAxisAlignItems ?? "MIN",
          };
        }
        const fx = (node.effects ?? [])
          .filter((e) => (e.type === "DROP_SHADOW" || e.type === "INNER_SHADOW") && e.visible !== false && e.color)
          .map((e) => ({
            t: e.type === "INNER_SHADOW" ? ("inner" as const) : ("drop" as const),
            c: `${toHex(e.color!)}${Math.round(Math.min(1, Math.max(0, e.color!.a)) * 255).toString(16).padStart(2, "0").toUpperCase()}`,
            x: round(e.offset?.x ?? 0),
            y: round(e.offset?.y ?? 0),
            bl: round(e.radius ?? 0),
            ...(e.spread ? { sp: round(e.spread) } : {}),
          }));
        if (fx.length) spec.fx = fx;
      }
    }
    if (node.opacity !== undefined && node.opacity < 1) spec.o = round(node.opacity);
    return spec;
  };

  type Clip = { x1: number; y1: number; x2: number; y2: number };

  const visit = (node: FigmaNode, parent: number, clip: Clip, insideIcon: boolean) => {
    if (node.visible === false) return;
    if (IGNORED_SUBTREES.test(node.name.trim())) return;
    const abs = node.absoluteBoundingBox;
    if (!abs) return;
    const x = round(abs.x - origin.x);
    const y = round(abs.y - origin.y);
    const w = round(abs.width);
    const h = round(abs.height);
    const vx1 = Math.max(x, clip.x1);
    const vy1 = Math.max(y, clip.y1);
    const vx2 = Math.min(x + w, clip.x2);
    const vy2 = Math.min(y + h, clip.y2);
    if (vx2 < vx1 || vy2 < vy1) return; // entirely outside the frame / a clipping parent
    const kind = kindOf(node, w, h, insideIcon);
    const vb: Quad = [round(vx1), round(vy1), round(vx2 - vx1), round(vy2 - vy1)];
    const b: Quad = [x, y, w, h];
    const spec = specOf(node, kind);
    const entry: TreeNode = {
      id: node.id,
      p: parent,
      n: node.name,
      t: node.type,
      k: kind,
      b,
      ...(vb.some((v, i) => v !== b[i]) ? { vb } : {}),
      ...componentOf(node),
      ...(Object.keys(spec).length > 0 ? { s: spec } : {}),
    };
    const me = nodes.length;
    nodes.push(entry);
    const childClip = node.clipsContent ? { x1: vx1, y1: vy1, x2: vx2, y2: vy2 } : clip;
    for (const child of node.children ?? []) visit(child, me, childClip, insideIcon || kind === "icon");
  };

  const frameClip = { x1: 0, y1: 0, x2: origin.width, y2: origin.height };
  for (const child of screen.children ?? []) visit(child, -1, frameClip, false);
  return { v: 1, nodes };
}

/** Size of a tree as stored (bytes of JSON), for the 2 MB warning. */
export function treeBytes(tree: DesignTree): number {
  return Buffer.byteLength(JSON.stringify(tree), "utf8");
}
