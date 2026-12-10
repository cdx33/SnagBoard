import { z } from "zod";
import { figmaNodeUrl } from "./design-context";
import { colorWithName, fontLine, type ExpectedSpecs } from "./expected-specs";
import {
  autoLayoutSchema,
  nodeSpecSchema,
  TREE_KINDS,
  type AutoLayout,
  type DesignNode,
  type NamedColor,
  type NodeSpec,
} from "./design-tree";

/**
 * The issue's element (SPEC §4 `issues.element`, §6.2, B16): the design node an issue is about, with its spec copied
 * "from Figma" at creation / retarget. `expectedSpecs` is derived from it so Expected and Measured keep working.
 */

export const ELEMENT_SOURCES = ["hover", "picker", "alignment", "custom"] as const;
export type ElementSource = (typeof ELEMENT_SOURCES)[number];

const boxSchema = z.object({ x: z.number(), y: z.number(), w: z.number().nonnegative(), h: z.number().nonnegative() });

export const issueElementSchema = z.object({
  v: z.literal(1),
  source: z.enum(ELEMENT_SOURCES),
  nodeId: z.string().min(1).max(200).nullable(),
  name: z.string().min(1).max(200),
  /** Names joined with ` › ` (frame left out). */
  path: z.string().max(1000).nullable(),
  type: z.string().max(40).nullable(),
  kind: z.enum(TREE_KINDS).nullable(),
  box: boxSchema.nullable(),
  componentName: z.string().max(200).nullable().optional(),
  variant: z.record(z.string().max(100), z.string().max(200)).nullable().optional(),
  spec: nodeSpecSchema.nullable(),
  parent: z
    .object({ nodeId: z.string().max(200), name: z.string().max(200), autoLayout: autoLayoutSchema.nullable() })
    .nullable()
    .optional(),
  /** Picked through the shared-width guess on a build shot without a saved alignment. */
  approx: z.boolean().optional(),
});
export type IssueElement = z.infer<typeof issueElementSchema>;

const PATH_SEP = " › ";
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Snapshot of a tree node as an issue element. */
export function elementFromNode(
  nodes: readonly DesignNode[],
  index: number,
  source: ElementSource,
  approx = false,
): IssueElement {
  const n = nodes[index]!;
  const parent = n.parent >= 0 ? nodes[n.parent]! : null;
  return {
    v: 1,
    source,
    nodeId: n.nodeId,
    name: cut(n.name.trim() || n.type, 200),
    path: cut(n.path.join(PATH_SEP), 1000),
    type: cut(n.type, 40),
    kind: n.kind,
    box: n.box,
    componentName: n.componentName,
    variant: n.variant,
    spec: n.spec,
    parent: parent ? { nodeId: parent.nodeId, name: cut(parent.name, 200), autoLayout: parent.spec.autoLayout ?? null } : null,
    ...(approx ? { approx: true } : {}),
  };
}

/** A typed element name with no node (`custom`). */
export function customElement(name: string): IssueElement {
  return { v: 1, source: "custom", nodeId: null, name: cut(name.trim() || "Element", 200), path: null, type: null, kind: null, box: null, spec: null };
}

/**
 * The Expected suggestion for an element (SPEC §6.2, B17), built from its spec **for its kind**: text → font + colour;
 * icon / shape → size + fill + stroke; container → size, background, radius, padding / gap; image → size + radius.
 * Text specs are never offered for a non-text element. Null without a node (custom / no tree) or a text without font.
 */
export function expectedSuggestion(e: IssueElement | null | undefined): ExpectedSpecs | null {
  if (!e || !e.nodeId || !e.box || !e.kind) return null;
  const name = e.name.slice(0, 200);
  const s = e.spec ?? {};
  if (e.kind === "text") {
    const f = s.font;
    if (!f) return null;
    const color = s.color && /^#[0-9A-F]{6}/.test(s.color.hex) ? s.color : null;
    return {
      kind: "text",
      nodeId: e.nodeId,
      name,
      box: e.box,
      font: {
        family: f.family,
        style: f.style,
        weight: f.weight ?? 400,
        size: f.size > 0 ? f.size : 1,
        lineHeightPx: f.lineHeightPx,
        letterSpacingPx: f.letterSpacingPx,
      },
      color: color ? color.hex.slice(0, 7) : null,
      colorName: color?.name ?? null,
      styleName: s.styleName ?? null,
    };
  }
  const base = { kind: "layer" as const, nodeId: e.nodeId, name, box: e.box, nodeKind: e.kind };
  const fill = s.fills?.[0] ?? null;
  if (e.kind === "icon" || e.kind === "shape") {
    return {
      ...base,
      ...(fill ? { fill } : {}),
      ...(s.stroke ? { stroke: s.stroke } : {}),
      ...(s.stroke && s.strokeWeight ? { strokeWeight: s.strokeWeight } : {}),
    };
  }
  const radius = s.cornerRadius !== undefined ? { radius: typeof s.cornerRadius === "number" ? s.cornerRadius : ([...s.cornerRadius] as [number, number, number, number]) } : {};
  if (e.kind === "container") {
    const al = s.autoLayout;
    return { ...base, ...(fill ? { background: fill } : {}), ...radius, ...(al ? { padding: al.padding, gap: al.gap } : {}) };
  }
  return { ...base, ...radius };
}

/** The element's expected colour: text colour, else the first fill of an icon or shape (`#RRGGBB`). */
export function elementColor(e: IssueElement | null | undefined): string | null {
  if (!e?.spec) return null;
  const hex = e.kind === "text" ? e.spec.color?.hex : e.kind === "icon" || e.kind === "shape" ? e.spec.fills?.[0]?.hex : undefined;
  return hex ? hex.slice(0, 7) : null;
}

// ---------- formatting ----------

const num = (n: number) => String(Math.round(n * 100) / 100);
const size = (b: { w: number; h: number }) => `${num(b.w)}×${num(b.h)}`;
const color = (c: NamedColor) => colorWithName(c.hex, c.name);
const lower = (s: string) => s.toLowerCase().replace(/_/g, " ");

/** `Header › Actions › Close icon (icon · 24×24)`; a custom element is just its name. */
export function elementLabel(e: IssueElement): string {
  if (!e.path) return e.name;
  return e.box && e.kind ? `${e.path} (${e.kind} · ${size(e.box)})` : e.path;
}

function radiusText(r: number | readonly number[]): string {
  if (typeof r === "number") return num(r);
  return r.every((v) => v === r[0]) ? num(r[0]!) : r.map(num).join("/");
}

/** `auto layout horizontal · padding 8/16/8/16 · gap 12 · align space between / center`. */
export function autoLayoutText(a: AutoLayout): string {
  const p = a.padding;
  const parts = [`auto layout ${a.direction}`, `padding ${[p.top, p.right, p.bottom, p.left].map(num).join("/")}`, `gap ${num(a.gap)}`];
  const align = [a.primaryAlign, a.counterAlign].filter((v): v is string => !!v).map(lower);
  if (align.length > 0) parts.push(`align ${align.join(" / ")}`);
  return parts.join(" · ");
}

/**
 * One line with the element's spec "from Figma" (SPEC §6.2, §9):
 * text `Gotham Medium 14/14 · ls 1 · #542338 (Cherry Cocoa) · upper · align left`;
 * icon `24×24 · fill #542338 · stroke #000000 1.5`; container `398×96 · background #FFFFFF · radius 12 · auto layout …`.
 */
export function specText(e: IssueElement): string | null {
  const s: NodeSpec | null = e.spec;
  if (!s || !e.box) return null;
  const parts: string[] = [];
  if (e.kind === "text" && s.font) {
    parts.push(fontLine(s.font));
    if (s.color) parts.push(color(s.color));
    if (s.font.textCase && s.font.textCase !== "ORIGINAL") parts.push(lower(s.font.textCase));
    if (s.font.textAlign && s.font.textAlign !== "LEFT") parts.push(`align ${lower(s.font.textAlign)}`);
    if (s.styleName) parts.push(`style ${s.styleName}`);
    if (s.mixed) parts.push("mixed styles");
  } else {
    parts.push(size(e.box));
    if (s.fills?.length) parts.push(`${e.kind === "container" ? "background" : "fill"} ${s.fills.map(color).join(", ")}`);
    if (s.cornerRadius !== undefined && (e.kind !== "icon" || s.cornerRadius !== 0)) parts.push(`radius ${radiusText(s.cornerRadius)}`);
    if (s.stroke) parts.push(`stroke ${color(s.stroke)}${s.strokeWeight ? ` ${num(s.strokeWeight)}` : ""}`);
    if (s.autoLayout) parts.push(autoLayoutText(s.autoLayout));
    for (const fx of s.shadows ?? []) {
      parts.push(`${fx.type === "inner" ? "inner shadow" : "shadow"} ${fx.color} ${num(fx.x)} ${num(fx.y)} blur ${num(fx.blur)}${fx.spread ? ` spread ${num(fx.spread)}` : ""}`);
    }
    if (s.scaleMode) parts.push(`scale ${lower(s.scaleMode)}`);
  }
  if (s.layerOpacity !== undefined && s.layerOpacity < 1) parts.push(`opacity ${num(s.layerOpacity)}`);
  if (e.componentName) {
    const variant = e.variant ? Object.entries(e.variant).map(([k, v]) => `${k}=${v}`).join(", ") : "";
    parts.push(`component ${e.componentName}${variant ? ` (${variant})` : ""}`);
  }
  return parts.join(" · ");
}

/** `Actions · auto layout horizontal · padding 8/16/8/16 · gap 12` — only when the parent has auto layout. */
export function parentText(e: IssueElement): string | null {
  return e.parent?.autoLayout ? `${e.parent.name} · ${autoLayoutText(e.parent.autoLayout)}` : null;
}

/** "via alignment" / "approximate" tag for build-side picks, else null. */
export function elementSourceTag(e: IssueElement): string | null {
  if (e.approx) return "approximate";
  return e.source === "alignment" ? "via alignment" : null;
}

/** The element's facts for outputs (SPEC §9 Element): label, node id, Figma node link, spec and parent "from Figma". */
export interface ElementFacts {
  label: string;
  nodeId: string;
  figmaNode: string | null;
  spec: string | null;
  parent: string | null;
  tag: string | null;
}

/** `Save button — Card › Add button (container · 200×48)` when the reviewer typed another name than the node's. */
const withTyped = (label: string, e: IssueElement, typed?: string) =>
  typed && typed.trim() && typed.trim() !== e.name ? `${typed.trim()} — ${label}` : label;

/** Null for issues without a node (older issues, typed names). */
export function elementFacts(e: IssueElement | null | undefined, fileKey: string | null): ElementFacts | null {
  if (!e?.nodeId) return null;
  return {
    label: elementLabel(e),
    nodeId: e.nodeId,
    figmaNode: fileKey ? figmaNodeUrl(fileKey, e.nodeId) : null,
    spec: specText(e),
    parent: parentText(e),
    tag: elementSourceTag(e),
  };
}

/**
 * Markdown bullets (snag-report@8, snag-tasks@6, issues.md, hub):
 * `- **Element:** Header › Actions › Close icon (icon · 24×24) · node `I1:2;3:4` · [Figma node](…)`,
 * `- **Element spec (from Figma):** …`, `- **Parent (from Figma):** …`. Empty without a node.
 */
export function elementMarkdown(e: IssueElement | null | undefined, fileKey: string | null, typedName?: string): string[] {
  const f = elementFacts(e, fileKey);
  if (!f) return [];
  const head = [withTyped(f.label, e!, typedName), `node \`${f.nodeId}\``];
  if (f.figmaNode) head.push(`[Figma node](${f.figmaNode})`);
  if (f.tag) head.push(f.tag === "approximate" ? "approximate (build shot not aligned)" : f.tag);
  const lines = [`- **Element:** ${head.join(" · ")}`];
  if (f.spec) lines.push(`- **Element spec (from Figma):** ${f.spec}`);
  if (f.parent) lines.push(`- **Parent (from Figma):** ${f.parent}`);
  return lines;
}

/** The same as plain text lines (CSV / Jira description). */
export function elementPlain(e: IssueElement | null | undefined, fileKey: string | null, typedName?: string): string[] {
  const f = elementFacts(e, fileKey);
  if (!f) return [];
  const lines = [`Element: ${withTyped(f.label, e!, typedName)} · node ${f.nodeId}${f.tag ? ` · ${f.tag}` : ""}`];
  if (f.figmaNode) lines.push(`Figma node: ${f.figmaNode}`);
  if (f.spec) lines.push(`Element spec (from Figma): ${f.spec}`);
  if (f.parent) lines.push(`Parent (from Figma): ${f.parent}`);
  return lines;
}

/** Parse leniently (stored jsonb): anything invalid → null. */
export function parseElement(value: unknown): IssueElement | null {
  if (value === null || value === undefined) return null;
  const r = issueElementSchema.safeParse(value);
  return r.success ? r.data : null;
}
