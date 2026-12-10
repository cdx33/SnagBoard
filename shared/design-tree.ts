import { z } from "zod";

/**
 * Element tree of a screen (PACKAGE-FORMAT §1 `tree`, B16): every visible node in compact form, written by the
 * packager; expanded here into readable nodes and used for hover picking, levels, box snapping and the issue element
 * (SPEC §6.1, §6.2). Pure — runs in the browser, on the server and in the packager.
 */

// ---------- compact (package) form ----------

export const treeColorSchema = z.string().regex(/^#[0-9A-F]{6}([0-9A-F]{2})?$/, "Colour must be uppercase #RRGGBB or #RRGGBBAA");
const quad = z.tuple([z.number(), z.number(), z.number(), z.number()]);
export const TREE_KINDS = ["text", "icon", "container", "image", "shape"] as const;
export type TreeKind = (typeof TREE_KINDS)[number];

export const treeSpecSchema = z.object({
  // text
  ff: z.string().optional(),
  fs: z.string().optional(),
  fw: z.number().optional(),
  sz: z.number().optional(),
  lh: z.number().nullable().optional(),
  ls: z.number().optional(),
  tc: z.string().nullable().optional(),
  ta: z.string().nullable().optional(),
  col: treeColorSchema.nullable().optional(),
  op: z.number().optional(),
  sn: z.string().nullable().optional(),
  ch: z.string().max(120).optional(),
  mx: z.boolean().optional(),
  // paint
  f: z.array(treeColorSchema).optional(),
  fn: z.string().nullable().optional(),
  st: treeColorSchema.nullable().optional(),
  sw: z.number().optional(),
  r: z.union([z.number(), quad]).optional(),
  // container
  al: z
    .object({ d: z.enum(["H", "V"]), p: quad, g: z.number(), pa: z.string().optional(), ca: z.string().optional() })
    .optional(),
  fx: z
    .array(
      z.object({
        t: z.enum(["drop", "inner"]),
        c: treeColorSchema,
        x: z.number(),
        y: z.number(),
        bl: z.number(),
        sp: z.number().optional(),
      }),
    )
    .optional(),
  // image
  sm: z.string().optional(),
  o: z.number().optional(),
});
export type TreeSpec = z.infer<typeof treeSpecSchema>;

export const treeNodeSchema = z.object({
  id: z.string().min(1),
  p: z.number().int().min(-1),
  n: z.string(),
  t: z.string().min(1),
  k: z.enum(TREE_KINDS),
  b: quad,
  vb: quad.optional(),
  c: z.string().nullable().optional(),
  vp: z.record(z.string(), z.string()).optional(),
  s: treeSpecSchema.optional(),
});
export type TreeNode = z.infer<typeof treeNodeSchema>;

export const treeSchema = z
  .object({ v: z.literal(1), nodes: z.array(treeNodeSchema) })
  .superRefine((t, ctx) => {
    for (let i = 0; i < t.nodes.length; i++) {
      if (t.nodes[i]!.p >= i) {
        ctx.addIssue({ code: "custom", message: `Tree node ${i} must come after its parent`, path: ["nodes", i, "p"] });
        return;
      }
    }
  });
export type DesignTree = z.infer<typeof treeSchema>;

// ---------- readable form ----------

export type Box = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };

export const namedColorSchema = z.object({ hex: treeColorSchema, name: z.string().max(200).nullable() });
export type NamedColor = z.infer<typeof namedColorSchema>;

export const autoLayoutSchema = z.object({
  direction: z.enum(["horizontal", "vertical"]),
  padding: z.object({ top: z.number(), right: z.number(), bottom: z.number(), left: z.number() }),
  gap: z.number(),
  primaryAlign: z.string().max(40).nullable(),
  counterAlign: z.string().max(40).nullable(),
});
export type AutoLayout = z.infer<typeof autoLayoutSchema>;

/** Readable spec (issue element snapshot, exports). Keys present when known; "from Figma". */
export const nodeSpecSchema = z.object({
  font: z
    .object({
      family: z.string().max(200),
      style: z.string().max(200),
      weight: z.number().nullable(),
      size: z.number(),
      lineHeightPx: z.number().nullable(),
      letterSpacingPx: z.number(),
      textCase: z.string().max(40).nullable(),
      textAlign: z.string().max(40).nullable(),
    })
    .optional(),
  color: namedColorSchema.nullable().optional(),
  opacity: z.number().optional(),
  styleName: z.string().max(200).nullable().optional(),
  characters: z.string().max(120).optional(),
  mixed: z.boolean().optional(),
  fills: z.array(namedColorSchema).max(20).optional(),
  stroke: namedColorSchema.nullable().optional(),
  strokeWeight: z.number().optional(),
  cornerRadius: z.union([z.number(), quad]).optional(),
  autoLayout: autoLayoutSchema.optional(),
  shadows: z
    .array(
      z.object({
        type: z.enum(["drop", "inner"]),
        color: treeColorSchema,
        x: z.number(),
        y: z.number(),
        blur: z.number(),
        spread: z.number().optional(),
      }),
    )
    .max(10)
    .optional(),
  scaleMode: z.string().max(20).optional(),
  layerOpacity: z.number().optional(),
});
export type NodeSpec = z.infer<typeof nodeSpecSchema>;

export interface DesignNode {
  index: number;
  nodeId: string;
  /** Parent index, −1 = the screen frame. */
  parent: number;
  /** Last index of this node's subtree (pre-order), for "drawn above" checks. */
  end: number;
  depth: number;
  name: string;
  type: string;
  kind: TreeKind;
  box: Box;
  visibleBox: Box;
  /** Names from the top level down to this node (frame left out). */
  path: string[];
  componentName: string | null;
  variant: Record<string, string> | null;
  spec: NodeSpec;
  /** The nearest icon ancestor-or-self (index), −1 when none. Picking resolves inside-icon nodes to it. */
  icon: number;
  /** Paints something that hides what is below it (a fill, an image). */
  opaque: boolean;
}

const toBox = (q: readonly [number, number, number, number]): Box => ({ x: q[0], y: q[1], w: q[2], h: q[3] });

type ColorNamer = (hex: string) => string | null;

function named(hex: string, nameOf: ColorNamer, styleName?: string | null): NamedColor {
  return { hex, name: styleName ?? nameOf(hex.slice(0, 7)) };
}

/** Compact spec → readable spec. `nameOf` gives a colour's token name (annotations `colors`). */
export function readableSpec(s: TreeSpec | undefined, kind: TreeKind, nameOf: ColorNamer): NodeSpec {
  if (!s) return {};
  const out: NodeSpec = {};
  if (kind === "text" && s.ff !== undefined && s.sz !== undefined) {
    out.font = {
      family: s.ff,
      style: s.fs ?? "",
      weight: s.fw ?? null,
      size: s.sz,
      lineHeightPx: s.lh ?? null,
      letterSpacingPx: s.ls ?? 0,
      textCase: s.tc ?? null,
      textAlign: s.ta ?? null,
    };
    out.color = s.col ? named(s.col, nameOf) : null;
    if (s.op !== undefined) out.opacity = s.op;
    out.styleName = s.sn ?? null;
    if (s.ch !== undefined) out.characters = s.ch;
    if (s.mx) out.mixed = true;
  }
  if (s.f && s.f.length > 0) out.fills = s.f.map((hex, i) => named(hex, nameOf, i === 0 ? s.fn : null));
  if (s.st !== undefined) out.stroke = s.st ? named(s.st, nameOf) : null;
  if (s.sw !== undefined) out.strokeWeight = s.sw;
  if (s.r !== undefined) out.cornerRadius = s.r;
  if (s.al) {
    out.autoLayout = {
      direction: s.al.d === "H" ? "horizontal" : "vertical",
      padding: { top: s.al.p[0], right: s.al.p[1], bottom: s.al.p[2], left: s.al.p[3] },
      gap: s.al.g,
      primaryAlign: s.al.pa ?? null,
      counterAlign: s.al.ca ?? null,
    };
  }
  if (s.fx && s.fx.length > 0) {
    out.shadows = s.fx.map((e) => ({
      type: e.t,
      color: e.c,
      x: e.x,
      y: e.y,
      blur: e.bl,
      ...(e.sp !== undefined ? { spread: e.sp } : {}),
    }));
  }
  if (s.sm !== undefined) out.scaleMode = s.sm;
  if (s.o !== undefined) out.layerOpacity = s.o;
  return out;
}

/** Expand the compact tree into readable nodes (same order and indices). */
export function expandTree(tree: DesignTree, colors: readonly { hex: string; name?: string | null }[] = []): DesignNode[] {
  const names = new Map(colors.filter((c) => c.name).map((c) => [c.hex, c.name as string]));
  const nameOf: ColorNamer = (hex) => names.get(hex) ?? null;
  const out: DesignNode[] = [];
  for (let i = 0; i < tree.nodes.length; i++) {
    const t = tree.nodes[i]!;
    const parent = t.p >= 0 && t.p < i ? out[t.p]! : null;
    const parentIcon = parent ? parent.icon : -1;
    const box = toBox(t.b);
    const spec = readableSpec(t.s, t.k, nameOf);
    out.push({
      index: i,
      nodeId: t.id,
      parent: parent ? parent.index : -1,
      end: i,
      depth: parent ? parent.depth + 1 : 1,
      name: t.n,
      type: t.t,
      kind: t.k,
      box,
      visibleBox: t.vb ? toBox(t.vb) : box,
      path: parent ? [...parent.path, t.n] : [t.n],
      componentName: t.c ?? null,
      variant: t.vp ?? null,
      spec,
      icon: parentIcon >= 0 ? parentIcon : t.k === "icon" ? i : -1,
      opaque: t.k === "image" || (t.s?.f?.length ?? 0) > 0,
    });
  }
  // subtree ends: walk backwards so a child's end is known before its parent's
  for (let i = out.length - 1; i >= 0; i--) {
    const n = out[i]!;
    if (n.parent >= 0) out[n.parent]!.end = Math.max(out[n.parent]!.end, n.end);
  }
  return out;
}

// ---------- geometry ----------

export const containsPoint = (b: Box, p: Point) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
const area = (b: Box) => b.w * b.h;
const nonEmpty = (n: DesignNode) => n.visibleBox.w > 0 && n.visibleBox.h > 0 && n.spec.layerOpacity !== 0;

/** Intersection over union of two boxes (0..1). */
export function iou(a: Box, b: Box): number {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ix * iy;
  const union = area(a) + area(b) - inter;
  return union > 0 ? inter / union : 0;
}

const isDescendant = (nodes: readonly DesignNode[], i: number, ancestor: number) =>
  i > ancestor && i <= nodes[ancestor]!.end;

/** Is `i` an ancestor-or-self of `j`? */
export const isAncestorOrSelf = (nodes: readonly DesignNode[], i: number, j: number) => i === j || isDescendant(nodes, j, i);

/**
 * Candidates under a point that aren't hidden by something drawn above them: a node drawn later in pre-order and
 * outside its subtree, that paints a fill or an image, covers it.
 */
export function visibleAt(nodes: readonly DesignNode[], p: Point): number[] {
  const hits: number[] = [];
  for (const n of nodes) if (nonEmpty(n) && containsPoint(n.visibleBox, p)) hits.push(n.index);
  return hits.filter((i) => {
    const end = nodes[i]!.end;
    return !hits.some((j) => j > end && nodes[j]!.opaque);
  });
}

/** Nodes whose visible box contains `p`, top level → deepest along the topmost branch. */
export function chainAt(nodes: readonly DesignNode[], p: Point): number[] {
  const hits = visibleAt(nodes, p);
  if (hits.length === 0) return [];
  const top = Math.max(...hits);
  const chain: number[] = [];
  for (let i = top; i >= 0; i = nodes[i]!.parent) chain.unshift(i);
  return chain;
}

const AUTO_NAME = /^(Frame|Group|Rectangle|Vector|Ellipse|Line|Polygon|Star|Union|Subtract|Intersect|Exclude) ?\d*$/i;

/** Named container or component — a meaningful target when nothing more specific is under the cursor. */
function meaningful(n: DesignNode): boolean {
  if (n.kind === "image" || n.kind === "icon" || n.kind === "text") return true;
  if (n.type === "INSTANCE" || n.type === "COMPONENT") return true;
  return n.kind === "container" && !AUTO_NAME.test(n.name.trim());
}

/**
 * The deepest meaningful node under `p` (SPEC §6.1): a node inside an icon resolves to the icon; icons win, then
 * texts (smallest box first); otherwise the topmost node's nearest image / instance / named container ancestor.
 */
export function pickAt(nodes: readonly DesignNode[], p: Point): number | null {
  const hits = visibleAt(nodes, p);
  if (hits.length === 0) return null;
  const smallest = (list: number[]) =>
    list.reduce((best, i) => {
      const a = area(nodes[i]!.visibleBox);
      const b = area(nodes[best]!.visibleBox);
      return a < b || (a === b && i > best) ? i : best;
    });
  const icons = [...new Set(hits.map((i) => nodes[i]!.icon).filter((i) => i >= 0))];
  if (icons.length > 0) return smallest(icons);
  const texts = hits.filter((i) => nodes[i]!.kind === "text");
  if (texts.length > 0) return smallest(texts);
  const top = Math.max(...hits);
  for (let i = top; i >= 0; i = nodes[i]!.parent) if (meaningful(nodes[i]!)) return i;
  return top;
}

/** One level deeper from `current` toward the topmost node under `p` (current when it has nothing below `p`). */
export function deeper(nodes: readonly DesignNode[], current: number, p: Point): number {
  const below = visibleAt(nodes, p).filter((i) => isDescendant(nodes, i, current));
  if (below.length === 0) return current;
  let i = Math.max(...below);
  while (nodes[i]!.parent !== current) i = nodes[i]!.parent;
  return i;
}

/** The parent node (current when it is a top-level node). */
export function parentOf(nodes: readonly DesignNode[], current: number): number {
  const p = nodes[current]!.parent;
  return p >= 0 ? p : current;
}

/** Ancestors of a node, top level first, then the node itself. */
export function lineage(nodes: readonly DesignNode[], i: number): number[] {
  const out: number[] = [];
  for (let k = i; k >= 0; k = nodes[k]!.parent) out.unshift(k);
  return out;
}

const containsBox = (outer: Box, inner: Box, tol = 1) =>
  inner.x >= outer.x - tol &&
  inner.y >= outer.y - tol &&
  inner.x + inner.w <= outer.x + outer.w + tol &&
  inner.y + inner.h <= outer.y + outer.h + tol;

/** The smallest node that contains a drawn box (frame px), resolved to its icon; null when none. */
export function nodeContaining(nodes: readonly DesignNode[], box: Box): number | null {
  let best: number | null = null;
  for (const n of nodes) {
    if (!nonEmpty(n) || !containsBox(n.visibleBox, box)) continue;
    if (best === null || area(n.visibleBox) < area(nodes[best]!.visibleBox) || (area(n.visibleBox) === area(nodes[best]!.visibleBox) && n.index > best)) {
      best = n.index;
    }
  }
  if (best === null) return null;
  const icon = nodes[best]!.icon;
  return icon >= 0 ? icon : best;
}

/** Alternatives for a drawn box: the chosen node's ancestors (nearest first), then nodes overlapping it by IoU ≥ 0.5. */
export function alternatives(nodes: readonly DesignNode[], box: Box, chosen: number | null, max = 8): number[] {
  const out: number[] = [];
  if (chosen !== null) for (let i = nodes[chosen]!.parent; i >= 0; i = nodes[i]!.parent) out.push(i);
  const overlapping = nodes
    .filter((n) => nonEmpty(n) && n.index !== chosen && (n.icon < 0 || n.icon === n.index))
    .map((n) => ({ i: n.index, v: iou(n.visibleBox, box) }))
    .filter((x) => x.v >= 0.5)
    .sort((a, b) => b.v - a.v || a.i - b.i);
  for (const o of overlapping) if (!out.includes(o.i)) out.push(o.i);
  return out.slice(0, max);
}

// ---------- box snapping ----------

export interface EdgeIndex {
  xs: number[];
  ys: number[];
}

/** Sorted unique node edges (visible boxes) plus the frame edges, for snapping. */
export function edgeIndex(nodes: readonly DesignNode[], frame: { width: number; height: number }): EdgeIndex {
  const xs = new Set<number>([0, frame.width]);
  const ys = new Set<number>([0, frame.height]);
  for (const n of nodes) {
    if (!nonEmpty(n)) continue;
    const b = n.visibleBox;
    xs.add(b.x);
    xs.add(b.x + b.w);
    ys.add(b.y);
    ys.add(b.y + b.h);
  }
  const sort = (s: Set<number>) => [...s].sort((a, b) => a - b);
  return { xs: sort(xs), ys: sort(ys) };
}

function nearest(sorted: readonly number[], v: number, tol: number): number | null {
  let lo = 0;
  let hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < v) lo = mid + 1;
    else hi = mid;
  }
  let best: number | null = null;
  for (const k of [lo - 1, lo]) {
    const e = sorted[k];
    if (e === undefined) continue;
    const d = Math.abs(e - v);
    if (d <= tol && (best === null || d < Math.abs(best - v))) best = e;
  }
  return best;
}

export interface SnapResult {
  box: Box;
  /** Edges that snapped (frame px), for guides. */
  guides: { x: number[]; y: number[] };
}

/** Snap each edge of a box (frame px) to the nearest node edge within `tol` frame px. */
export function snapBox(index: EdgeIndex, box: Box, tol: number): SnapResult {
  const left = nearest(index.xs, box.x, tol);
  const right = nearest(index.xs, box.x + box.w, tol);
  const top = nearest(index.ys, box.y, tol);
  const bottom = nearest(index.ys, box.y + box.h, tol);
  const x1 = left ?? box.x;
  const x2 = right ?? box.x + box.w;
  const y1 = top ?? box.y;
  const y2 = bottom ?? box.y + box.h;
  const guides = {
    x: [left, right].filter((v): v is number => v !== null),
    y: [top, bottom].filter((v): v is number => v !== null),
  };
  if (x2 <= x1 || y2 <= y1) return { box, guides: { x: [], y: [] } };
  return { box: { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }, guides };
}

/** Find a node by its Figma id. */
export function nodeById(nodes: readonly DesignNode[], nodeId: string): DesignNode | null {
  return nodes.find((n) => n.nodeId === nodeId) ?? null;
}
