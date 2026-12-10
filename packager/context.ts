/**
 * Design context per screen (docs/PACKAGER.md "Design context", PACKAGE-FORMAT §1 `designContext`, B15).
 * Pure: trees and comments in, items out. The packager only collects text; the app interprets it.
 */
import {
  CONTEXT_LIMITS,
  DESIGN_CONTEXT_SOURCES,
  trimContextText,
  type DesignContext,
  type DesignContextItem,
} from "@shared/design-context";
import { decodeEntities, type DetectedCategory } from "./detect";
import type { ComponentIndex, FigmaBox, FigmaComment, FigmaNode } from "./figma-types";

export const NOTE_NAME = /^(notes?|annotations?|sticky|stickies)\b/i;
const NOTE_TYPES = new Set(["FRAME", "INSTANCE", "COMPONENT", "GROUP"]);
/** A label above a screen is never itself screen-sized. */
const MAX_LABEL_HEIGHT = 600;
/** Same rule as `components` (PACKAGE-FORMAT §1): instances up to this depth (screen = 0). */
const MAX_COMPONENT_DEPTH = 6;

type Item = DesignContextItem;

/** The screen fields context needs (a scan-file screen fits). */
export interface ContextScreen {
  key: string;
  figmaNodeId: string;
  stateLabel: string | null;
  categoryKey: string;
  include: boolean;
  frame: FigmaBox;
}

// ---------- geometry ----------

const right = (b: FigmaBox) => b.x + b.width;
const bottom = (b: FigmaBox) => b.y + b.height;
const overlaps = (a: FigmaBox, b: FigmaBox) => a.x < right(b) && right(a) > b.x && a.y < bottom(b) && bottom(a) > b.y;

/** Shortest distance between the edges of two boxes (0 when they touch or overlap). */
export function edgeDistance(a: FigmaBox, b: FigmaBox): number {
  const dx = Math.max(0, a.x - right(b), b.x - right(a));
  const dy = Math.max(0, a.y - bottom(b), b.y - bottom(a));
  return Math.hypot(dx, dy);
}

// ---------- text ----------

/** TEXT descendants top to bottom (then left to right), visible only. */
function textNodes(node: FigmaNode): FigmaNode[] {
  if (node.visible === false) return [];
  if (node.type === "TEXT") return [node];
  return (node.children ?? []).flatMap(textNodes);
}

/** A node's text: `characters` (TEXT, STICKY) or its TEXT descendants joined with `sep`. */
export function nodeText(node: FigmaNode, sep = " · "): string {
  if ((node.type === "TEXT" || node.type === "STICKY") && node.characters) return decodeEntities(node.characters).trim();
  const texts = textNodes(node)
    .map((t) => ({ t: decodeEntities(t.characters ?? "").trim(), b: t.absoluteBoundingBox }))
    .filter((t) => t.t);
  texts.sort((a, b) => (a.b && b.b ? a.b.y - b.b.y || a.b.x - b.b.x : 0));
  return texts.map((t) => t.t).join(sep);
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------- canvas: labels and notes ----------

interface Container {
  section: FigmaNode | null;
  children: FigmaNode[];
}

function containers(root: FigmaNode): Container[] {
  const out: Container[] = [{ section: null, children: root.children ?? [] }];
  for (const c of root.children ?? []) {
    if (c.type === "SECTION" && c.visible !== false) out.push({ section: c, children: c.children ?? [] });
  }
  return out;
}

export function isNote(node: FigmaNode): boolean {
  if (node.visible === false) return false;
  return node.type === "STICKY" || (NOTE_TYPES.has(node.type) && NOTE_NAME.test(node.name.trim()));
}

/** Note nodes among the root's and its sections' children (their ids are fetched at full depth by build). */
export function findNotes(root: FigmaNode): FigmaNode[] {
  return containers(root).flatMap((c) => c.children.filter(isNote));
}

/** A category's column on the canvas: where its notes sit between the heading and the first row of screens. */
export interface CategoryColumn {
  categoryKey: string;
  /** Left / right edge (min(heading x, leftmost screen x) … rightmost screen edge). */
  x0: number;
  x1: number;
  /** Heading bottom (or the section's top) … first row top. */
  top: number;
  firstRowY: number;
  /** Ids of the container's children (a note must sit in the same container). */
  container: Container;
}

/** One column per category whose screens share a container (scan screens, included or not, give the geometry). */
export function categoryColumns(root: FigmaNode, screens: readonly ContextScreen[], categories: readonly DetectedCategory[]): CategoryColumn[] {
  const conts = containers(root);
  const out: CategoryColumn[] = [];
  for (const cat of categories) {
    const own = screens.filter((s) => s.categoryKey === cat.key);
    if (own.length === 0) continue;
    const cont = conts.find((c) => c.children.some((n) => n.id === own[0]!.figmaNodeId));
    if (!cont) continue;
    const firstRowY = Math.min(...own.map((s) => s.frame.y));
    let x0 = Math.min(...own.map((s) => s.frame.x));
    const x1 = Math.max(...own.map((s) => right(s.frame)));
    // The heading: the container's TEXT whose text is the category name, above the first row (nearest wins).
    const heading = cont.children
      .filter((n) => n.type === "TEXT" && n.visible !== false && n.absoluteBoundingBox && same(nodeText(n), cat.name))
      .filter((n) => bottom(n.absoluteBoundingBox!) <= firstRowY)
      .sort((a, b) => bottom(b.absoluteBoundingBox!) - bottom(a.absoluteBoundingBox!))[0];
    let top: number;
    if (heading) {
      const hb = heading.absoluteBoundingBox!;
      top = bottom(hb);
      x0 = Math.min(x0, hb.x);
    } else if (cont.section?.absoluteBoundingBox) {
      top = cont.section.absoluteBoundingBox.y;
    } else {
      continue;
    }
    out.push({ categoryKey: cat.key, x0, x1, top, firstRowY, container: cont });
  }
  return out;
}

/** The category a note belongs to (between its heading and first row, largest horizontal overlap), or null. */
export function categoryOfNote(note: FigmaNode, columns: readonly CategoryColumn[]): string | null {
  const b = note.absoluteBoundingBox;
  if (!b) return null;
  let best: { key: string; overlap: number } | null = null;
  for (const c of columns) {
    if (!c.container.children.some((n) => n.id === note.id)) continue;
    if (b.y < c.top - 1 || bottom(b) > c.firstRowY + 1) continue;
    const overlap = Math.min(right(b), c.x1) - Math.max(b.x, c.x0);
    if (overlap <= 0) continue;
    if (!best || overlap > best.overlap) best = { key: c.categoryKey, overlap };
  }
  return best?.key ?? null;
}

/**
 * Labels (text above) and notes (near) per screen key. `deepNotes` holds the notes fetched at full depth (their text may
 * sit deeper than the depth-2 tree); missing ones fall back to the loaded tree.
 */
export function canvasContext(
  root: FigmaNode,
  screens: readonly ContextScreen[],
  categories: readonly DetectedCategory[],
  deepNotes: ReadonlyMap<string, FigmaNode> = new Map(),
): Map<string, Item[]> {
  const out = new Map<string, Item[]>();
  const screenIds = new Set(screens.map((s) => s.figmaNodeId));
  const conts = containers(root);
  const categoryOf = new Map(categories.map((c) => [c.key, c]));

  for (const s of screens) {
    if (!s.include) continue;
    const items: Item[] = [];
    const cont = conts.find((c) => c.children.some((n) => n.id === s.figmaNodeId));
    const category = categoryOf.get(s.categoryKey);
    if (cont) {
      const labels: { y: number; item: Item }[] = [];
      for (const n of cont.children) {
        if (n.visible === false || screenIds.has(n.id) || isNote(n) || n.type === "SECTION") continue;
        const b = n.absoluteBoundingBox;
        if (!b || b.height >= MAX_LABEL_HEIGHT) continue;
        if (n.type !== "TEXT" && !textNodes(n).length) continue;
        const bot = bottom(b);
        if (bot > s.frame.y + 1 || bot < s.frame.y - CONTEXT_LIMITS.nearLabelPx) continue;
        if (!(b.x < right(s.frame) && right(b) > s.frame.x)) continue;
        const text = nodeText(n);
        if (!text) continue;
        if (n.type === "TEXT" && category?.source === "heading" && same(text, category.name)) continue;
        if (s.stateLabel && same(text, s.stateLabel)) continue;
        labels.push({ y: b.y, item: { source: "label", text, nodeId: n.id } });
      }
      labels.sort((a, b) => a.y - b.y);
      items.push(...labels.map((l) => l.item));
    }
    out.set(s.key, items);
  }

  // Notes: every screen they overlap; else a category note (between the heading and the first row: every screen of
  // the category); else the nearest within 300 px (ties within 1 px).
  const columns = categoryColumns(root, screens, categories);
  for (const note of findNotes(root)) {
    const b = note.absoluteBoundingBox;
    if (!b) continue;
    const deep = deepNotes.get(note.id) ?? note;
    const text = nodeText(deep, "\n");
    if (!text) continue;
    let targets = screens.filter((s) => overlaps(b, s.frame));
    const category = targets.length === 0 ? categoryOfNote(note, columns) : null;
    if (category !== null) {
      for (const s of screens) {
        if (s.include && s.categoryKey === category) {
          out.get(s.key)?.push({ source: "category_note", text, nodeId: note.id, nodeName: note.name.trim() || null });
        }
      }
      continue;
    }
    if (targets.length === 0) {
      const near = screens.map((s) => ({ s, d: edgeDistance(b, s.frame) })).filter((x) => x.d <= CONTEXT_LIMITS.nearNotePx);
      const min = Math.min(...near.map((x) => x.d));
      targets = near.filter((x) => x.d <= min + 1).map((x) => x.s);
    }
    for (const s of targets) {
      if (!s.include) continue;
      out.get(s.key)?.push({ source: "note", text, nodeId: note.id, nodeName: note.name.trim() || null });
    }
  }
  return out;
}

// ---------- screen subtree: annotations, component descriptions, ids ----------

export interface ScreenContextResult {
  items: Item[];
  /** Every node id in the subtree (comments pinned to a layer belong to the screen). */
  ids: Set<string>;
}

export function screenContext(screen: FigmaNode, index: ComponentIndex = {}): ScreenContextResult {
  const ids = new Set<string>();
  const annotations: Item[] = [];
  const components = new Map<string, Item>();

  const visit = (node: FigmaNode, depth: number) => {
    ids.add(node.id);
    if (node.visible === false) return;
    for (const a of node.annotations ?? []) {
      const label = (a.label ?? a.labelMarkdown ?? "").trim();
      const props = (a.properties ?? []).map((p) => p.type).filter((t): t is string => !!t);
      const text = [label, props.length ? `shows: ${props.join(", ")}` : ""].filter(Boolean).join(" · ");
      if (text) annotations.push({ source: "annotation", text, nodeId: node.id, nodeName: node.name.trim() || null });
    }
    if (depth > 0 && depth <= MAX_COMPONENT_DEPTH && node.type === "INSTANCE" && node.componentId) {
      const meta = index.components?.[node.componentId];
      if (meta) {
        const set = meta.componentSetId ? index.componentSets?.[meta.componentSetId] : undefined;
        const name = (set?.name ?? meta.name).trim();
        const description = (set?.description?.trim() || meta.description?.trim()) ?? "";
        if (description && !components.has(name)) {
          components.set(name, { source: "component", text: description, nodeId: node.id, nodeName: name });
        }
      }
    }
    for (const c of node.children ?? []) visit(c, depth + 1);
  };
  visit(screen, 0);
  return { items: [...annotations, ...components.values()], ids };
}

// ---------- comments ----------

/** Comments pinned inside each screen (by node, or by point inside the frame), replies appended. */
export function matchComments(
  comments: readonly FigmaComment[],
  screens: readonly { key: string; figmaNodeId: string; frame: FigmaBox; ids: ReadonlySet<string> }[],
): Map<string, Item[]> {
  const out = new Map<string, Item[]>();
  const replies = new Map<string, FigmaComment[]>();
  for (const c of comments) {
    if (c.parent_id) replies.set(c.parent_id, [...(replies.get(c.parent_id) ?? []), c]);
  }
  const top = comments.filter((c) => !c.parent_id).sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
  for (const c of top) {
    const meta = c.client_meta ?? {};
    const nodeIds = Array.isArray(meta.node_id) ? meta.node_id : meta.node_id ? [meta.node_id] : [];
    const screen = screens.find((s) =>
      nodeIds.length
        ? nodeIds.some((id) => s.ids.has(id) || id === s.figmaNodeId)
        : typeof meta.x === "number" &&
          typeof meta.y === "number" &&
          meta.x >= s.frame.x &&
          meta.x <= right(s.frame) &&
          meta.y >= s.frame.y &&
          meta.y <= bottom(s.frame),
    );
    if (!screen) continue;
    const thread = (replies.get(c.id) ?? [])
      .sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""))
      .map((r) => ` — Reply (${r.user?.handle ?? "someone"}): ${r.message.trim()}`)
      .join("");
    const text = `${c.message.trim()}${thread}`;
    if (!c.message.trim()) continue;
    const list = out.get(screen.key) ?? [];
    list.push({
      source: "comment",
      text,
      nodeId: nodeIds.find((id) => screen.ids.has(id) || id === screen.figmaNodeId) ?? screen.figmaNodeId,
      author: c.user?.handle ?? null,
      createdAt: c.created_at ?? null,
      resolved: !!c.resolved_at,
    });
    out.set(screen.key, list);
  }
  return out;
}

// ---------- merge ----------

/** Trim, order by source, drop repeats and empties, cap at 30 items. */
export function mergeContext(section: string | null, heading: string | null, items: readonly Item[]): DesignContext {
  const order = (i: Item) => DESIGN_CONTEXT_SOURCES.indexOf(i.source);
  const seen = new Set<string>();
  const out: Item[] = [];
  const sorted = items.map((item, i) => ({ item, i })).sort((a, b) => order(a.item) - order(b.item) || a.i - b.i);
  for (const { item } of sorted) {
    const text = trimContextText(item.text);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    const clean: Item = { ...item, text };
    if (clean.nodeName) clean.nodeName = clean.nodeName.slice(0, 200);
    out.push(clean);
    if (out.length >= CONTEXT_LIMITS.items) break;
  }
  return { section, heading, items: out };
}

/** `section` / `heading` from the screen's category (scan-file names win). */
export function placeOf(category: DetectedCategory | undefined): { section: string | null; heading: string | null } {
  if (!category) return { section: null, heading: null };
  return {
    section: category.source === "section" ? category.name : null,
    heading: category.source === "heading" ? category.name : null,
  };
}
