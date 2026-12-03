/**
 * Screen detection from a Figma node tree (docs/PACKAGER.md "Detection rules").
 * Pure: no network, no file system. Input is the root node with children loaded
 * (and section children loaded one level deeper so label frames can be read).
 */
import type { FigmaBox, FigmaNode } from "./figma-types";

export const DEFAULT_EXCLUDE = /^(asset-|module\b|blocks\b|superlistcell|type$|note$|product grid cell|badges)/i;
export const DEFAULT_LABEL_FRAME = "TYPE";
const CANDIDATE_TYPES = new Set(["FRAME", "COMPONENT", "INSTANCE"]);
const SCREEN_ID = /^\d+:\d+$/;

export type ScreenKind = "phone" | "full" | "other";
export type CategorySource = "heading" | "section" | "fallback";
export type ExclusionReason = "not screen-sized" | "name excluded" | "hidden" | "archive" | "label frame";

export interface DetectOptions {
  includeArchive?: boolean;
  exclude?: RegExp[];
  labelFrame?: string;
  deviceWidth?: number;
}

export interface DetectedCategory {
  key: string;
  name: string;
  order: number;
  source: CategorySource;
}

export interface DetectedScreen {
  key: string;
  figmaNodeId: string;
  figmaName: string;
  displayName: string;
  stateLabel: string | null;
  categoryKey: string;
  order: number;
  include: boolean;
  includeReason: string | null;
  kind: ScreenKind;
  frame: FigmaBox;
}

export interface ExcludedNode {
  figmaNodeId: string;
  figmaName: string;
  reason: string;
}

export interface DetectResult {
  device: { width: number; viewportHeight: number };
  categories: DetectedCategory[];
  screens: DetectedScreen[];
  excluded: ExcludedNode[];
  warnings: string[];
}

export class DetectError extends Error {}

// ---------- helpers ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** `&amp;` → `&`, `&#39;` → `'`, `&#x2F;` → `/`. */
export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[body.toLowerCase()] ?? match;
  });
}

/** Most common value (rounded); ties → the smaller value, so results are deterministic. */
export function mostCommon(values: number[]): number | null {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(Math.round(v), (counts.get(Math.round(v)) ?? 0) + 1);
  let best: number | null = null;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount || (count === bestCount && best !== null && value < best)) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

function box(node: FigmaNode): FigmaBox | null {
  return node.absoluteBoundingBox ?? null;
}

function firstText(node: FigmaNode): FigmaNode | null {
  for (const child of node.children ?? []) {
    if (child.type === "TEXT") return child;
    const nested = firstText(child);
    if (nested) return nested;
  }
  return null;
}

function textOf(node: FigmaNode): string {
  return decodeEntities((node.characters ?? node.name).trim());
}

export function displayBaseName(figmaName: string): string {
  const trimmed = decodeEntities(figmaName).trim().replace(/^-\s+/, "").trim();
  return trimmed || figmaName.trim() || "Untitled";
}

// ---------- main ----------

interface Container {
  /** null = the root itself */
  section: FigmaNode | null;
  children: FigmaNode[];
}

interface Candidate {
  node: FigmaNode;
  box: FigmaBox;
  container: Container;
}

interface Label {
  text: string;
  box: FigmaBox;
  container: Container;
}

export function detectScreens(root: FigmaNode, options: DetectOptions = {}): DetectResult {
  const labelFrameName = (options.labelFrame ?? DEFAULT_LABEL_FRAME).trim().toLowerCase();
  const excludes = [DEFAULT_EXCLUDE, ...(options.exclude ?? [])];
  const warnings: string[] = [];
  const excluded: ExcludedNode[] = [];

  if (CANDIDATE_TYPES.has(root.type)) return singleFrame(root);
  if (root.type !== "CANVAS" && root.type !== "SECTION") {
    throw new DetectError(`The link points to a ${root.type}. Link a page, a section or a frame.`);
  }

  // 1. Containers: the root, plus each SECTION child (archive sections skipped).
  const containers: Container[] = [{ section: null, children: [] }];
  for (const child of root.children ?? []) {
    if (child.type !== "SECTION") {
      containers[0].children.push(child);
      continue;
    }
    if (child.visible === false) continue;
    if (/archive/i.test(child.name) && !options.includeArchive) {
      for (const node of child.children ?? []) {
        if (CANDIDATE_TYPES.has(node.type)) excluded.push({ figmaNodeId: node.id, figmaName: node.name, reason: "archive" });
      }
      continue;
    }
    containers.push({ section: child, children: child.children ?? [] });
  }

  // 2. Label frames and candidates.
  const labels: Label[] = [];
  const candidates: Candidate[] = [];
  for (const container of containers) {
    for (const node of container.children) {
      if (!CANDIDATE_TYPES.has(node.type) || !SCREEN_ID.test(node.id)) continue;
      const b = box(node);
      if (node.visible === false) {
        excluded.push({ figmaNodeId: node.id, figmaName: node.name, reason: "hidden" });
        continue;
      }
      if (node.name.trim().toLowerCase() === labelFrameName) {
        const text = firstText(node);
        if (text && b) {
          labels.push({ text: textOf(text), box: b, container });
          excluded.push({ figmaNodeId: node.id, figmaName: node.name, reason: "label frame" });
          continue;
        }
      }
      if (!b) continue;
      candidates.push({ node, box: b, container });
    }
  }

  // 3. Device width W.
  const width = options.deviceWidth ?? mostCommon(candidates.filter((c) => c.box.height >= 600).map((c) => c.box.width));
  if (!width) throw new DetectError("No screen-sized frames found (nothing at least 600 px high). Check the link.");
  if (options.deviceWidth) warnings.push(`Device width set to ${options.deviceWidth} by --device-width`);

  // 4. Screens.
  const screenCandidates: Candidate[] = [];
  for (const c of candidates) {
    const name = c.node.name.trim();
    if (excludes.some((re) => re.test(name))) {
      excluded.push({ figmaNodeId: c.node.id, figmaName: c.node.name, reason: "name excluded" });
    } else if (Math.abs(c.box.width - width) <= 2 && c.box.height >= 1.6 * width) {
      screenCandidates.push(c);
    } else {
      excluded.push({ figmaNodeId: c.node.id, figmaName: c.node.name, reason: "not screen-sized" });
    }
  }
  if (screenCandidates.length === 0) throw new DetectError(`No screens found at device width ${width}.`);

  // 5. Viewport height H and kinds.
  const viewportHeight = mostCommon(screenCandidates.map((c) => c.box.height)) ?? Math.round(width * 2);
  const kindOf = (h: number): ScreenKind =>
    Math.abs(h - viewportHeight) <= viewportHeight * 0.02 ? "phone" : h > viewportHeight * 1.1 ? "full" : "other";

  // 6. Categories.
  interface CategoryDraft {
    id: string;
    name: string;
    source: CategorySource;
    x: number;
    y: number;
    screens: Candidate[];
  }
  const drafts = new Map<string, CategoryDraft>();
  const draftFor = (id: string, make: () => Omit<CategoryDraft, "screens" | "id">): CategoryDraft => {
    let d = drafts.get(id);
    if (!d) {
      d = { id, ...make(), screens: [] };
      drafts.set(id, d);
    }
    return d;
  };

  const rootScreens = screenCandidates.filter((c) => c.container.section === null);
  const topOfScreens = Math.min(...rootScreens.map((c) => c.box.y));
  const headings = containers[0].children
    .filter((n) => n.type === "TEXT" && n.visible !== false && box(n))
    .map((n) => ({ node: n, box: box(n) as FigmaBox }))
    .filter((h) => h.box.y + h.box.height <= topOfScreens && textOf(h.node).length > 0);

  for (const c of screenCandidates) {
    const section = c.container.section;
    if (section) {
      const sb = box(section);
      draftFor(section.id, () => ({ name: decodeEntities(section.name.trim()), source: "section", x: sb?.x ?? 0, y: sb?.y ?? 0 })).screens.push(c);
      continue;
    }
    let heading: (typeof headings)[number] | null = null;
    for (const h of headings) {
      if (h.box.x <= c.box.x + 10 && (!heading || h.box.x > heading.box.x)) heading = h;
    }
    if (heading) {
      const hb = heading.box;
      const node = heading.node;
      draftFor(node.id, () => ({ name: textOf(node), source: "heading", x: hb.x, y: hb.y })).screens.push(c);
    } else {
      draftFor("__fallback", () => ({ name: "Uncategorised", source: "fallback", x: Infinity, y: Infinity })).screens.push(c);
    }
  }
  if (drafts.has("__fallback") && headings.length > 0) {
    warnings.push(`${drafts.get("__fallback")?.screens.length} screens have no heading to their left → "Uncategorised"`);
  }

  const orderedDrafts = [...drafts.values()].sort((a, b) => a.x - b.x || a.y - b.y);

  // 7. Labels, order, names.
  const labelFor = (c: Candidate): string | null => {
    let best: Label | null = null;
    for (const l of labels) {
      if (l.container !== c.container) continue;
      const spans = l.box.x <= c.box.x + 5 && c.box.x + 5 <= l.box.x + l.box.width;
      if (spans && l.box.y < c.box.y && (!best || l.box.y > best.box.y)) best = l;
    }
    return best?.text || null;
  };

  const categories: DetectedCategory[] = [];
  const screens: DetectedScreen[] = [];
  orderedDrafts.forEach((d, i) => {
    const key = `c${i + 1}`;
    categories.push({ key, name: d.name, order: i + 1, source: d.source });
    for (const c of orderRows(d.screens)) {
      const placeholder = c.container.section !== null && /placeholder/i.test(c.container.section.name);
      screens.push({
        key: c.node.id.replace(":", "-"),
        figmaNodeId: c.node.id,
        figmaName: c.node.name,
        displayName: displayBaseName(c.node.name),
        stateLabel: labelFor(c),
        categoryKey: key,
        order: screens.length + 1,
        include: !placeholder,
        includeReason: placeholder ? "placeholder section" : null,
        kind: kindOf(c.box.height),
        frame: { ...c.box },
      });
    }
  });

  assignUniqueDisplayNames(screens);

  const other = screens.filter((s) => s.kind === "other").length;
  if (other > 0) warnings.push(`${other} screens are neither phone height (${viewportHeight}) nor full length`);

  return { device: { width, viewportHeight }, categories, screens, excluded, warnings };
}

/** Rows (same row if |Δy| ≤ 200 from the row's first screen), top to bottom, then left to right. */
export function orderRows<T extends { box: FigmaBox }>(items: T[]): T[] {
  const byY = [...items].sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const rows: T[][] = [];
  for (const item of byY) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(item.box.y - row[0].box.y) <= 200) row.push(item);
    else rows.push([item]);
  }
  return rows.flatMap((row) => row.sort((a, b) => a.box.x - b.box.x));
}

/**
 * Make display names unique (rule 8). Duplicates get the state label in brackets when that makes the
 * whole group unique, else ` (2)`, ` (3)`… in project order. Mutates `screens` (already in order).
 */
export function assignUniqueDisplayNames(screens: { displayName: string; stateLabel: string | null }[]): void {
  const groups = new Map<string, typeof screens>();
  for (const s of screens) {
    const list = groups.get(s.displayName) ?? [];
    list.push(s);
    groups.set(s.displayName, list);
  }
  const taken = new Set(groups.keys());
  for (const [base, group] of groups) {
    if (group.length < 2) continue;
    const labelled = group.map((s) => (s.stateLabel ? `${base} (${s.stateLabel})` : null));
    const labelsWork =
      labelled.every((n): n is string => n !== null && !taken.has(n)) && new Set(labelled).size === labelled.length;
    if (labelsWork) {
      group.forEach((s, i) => {
        s.displayName = labelled[i] as string;
        taken.add(s.displayName);
      });
      continue;
    }
    let n = 2;
    for (const s of group.slice(1)) {
      while (taken.has(`${base} (${n})`)) n++;
      s.displayName = `${base} (${n})`;
      taken.add(s.displayName);
      n++;
    }
  }
}

function singleFrame(root: FigmaNode): DetectResult {
  const b = box(root);
  if (!b) throw new DetectError("The linked frame has no size.");
  return {
    device: { width: Math.round(b.width), viewportHeight: Math.round(b.height) },
    categories: [{ key: "c1", name: "Uncategorised", order: 1, source: "fallback" }],
    screens: [
      {
        key: root.id.replace(":", "-"),
        figmaNodeId: root.id,
        figmaName: root.name,
        displayName: displayBaseName(root.name),
        stateLabel: null,
        categoryKey: "c1",
        order: 1,
        include: true,
        includeReason: null,
        kind: "phone",
        frame: { ...b },
      },
    ],
    excluded: [],
    warnings: ["The link points to a single frame: the package has one screen."],
  };
}
