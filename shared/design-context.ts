import { z } from "zod";

/**
 * Design notes — the designer's context around a screen in Figma (PACKAGE-FORMAT §1 `designContext`, B15).
 * Collected by the packager, stored per screen by the app (`screens.designContext`), shown in the step's Notes tab and
 * given to Claude as data. Pure; used by the packager, the app (browser + server) and the renderers.
 */

export const DESIGN_CONTEXT_SOURCES = ["label", "note", "category_note", "annotation", "component", "comment"] as const;
export type DesignContextSource = (typeof DESIGN_CONTEXT_SOURCES)[number];

/** Sources that feature matching reads (SPEC §8.3) — never comments. */
export const MATCHABLE_SOURCES = ["label", "note", "category_note", "annotation", "component"] as const;
export type MatchableSource = (typeof MATCHABLE_SOURCES)[number];

export const CONTEXT_LIMITS = {
  /** Characters per item (packager trims; the schema allows exactly this). */
  itemChars: 500,
  /** Items per screen. */
  items: 30,
  /** Compact renderings (issues.md Compact, report, tasks). */
  compactItems: 5,
  compactChars: 200,
  /** Label search window above the screen (Figma px). */
  nearLabelPx: 400,
  /** Notes within this edge distance of a screen belong to it (Figma px). */
  nearNotePx: 300,
  /** `matchedName` of an occurrence found in a note. */
  matchedChars: 120,
} as const;

export const designContextItemSchema = z.object({
  source: z.enum(DESIGN_CONTEXT_SOURCES),
  text: z.string().min(1).max(CONTEXT_LIMITS.itemChars),
  nodeId: z.string().max(200).nullable(),
  /** Layer name (annotation), component name (component) or note node name. */
  nodeName: z.string().max(200).nullable().optional(),
  /** Comments only. */
  author: z.string().max(200).nullable().optional(),
  createdAt: z.string().max(40).nullable().optional(),
  resolved: z.boolean().optional(),
});

export const designContextSchema = z.object({
  section: z.string().max(200).nullable(),
  heading: z.string().max(200).nullable(),
  items: z.array(designContextItemSchema).max(CONTEXT_LIMITS.items),
});

export type DesignContextItem = z.infer<typeof designContextItemSchema>;
export type DesignContext = z.infer<typeof designContextSchema>;

/** Trim, collapse runs of spaces/tabs (line breaks kept, at most one blank line), cut to `max` with `…`. */
export function trimContextText(text: string, max: number = CONTEXT_LIMITS.itemChars): string {
  const t = text
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .split("\n")
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Number of notes (0 for none). */
export function contextNoteCount(ctx: DesignContext | null | undefined): number {
  return ctx?.items.length ?? 0;
}

export const SOURCE_TITLES: Record<DesignContextSource, string> = {
  label: "Labels",
  note: "Notes",
  category_note: "Category notes",
  annotation: "Dev Mode annotations",
  component: "Component descriptions",
  comment: "Figma comments",
};

/** Singular label used in one-line renderings (`Note: …`). */
export const SOURCE_LABELS: Record<DesignContextSource, string> = {
  label: "Label",
  note: "Note",
  category_note: "Category note",
  annotation: "Annotation",
  component: "Component",
  comment: "Comment",
};

/** Items grouped by source, in source order, empty groups left out. */
export function groupBySource(ctx: DesignContext | null | undefined): { source: DesignContextSource; items: DesignContextItem[] }[] {
  if (!ctx) return [];
  return DESIGN_CONTEXT_SOURCES.map((source) => ({ source, items: ctx.items.filter((i) => i.source === source) })).filter(
    (g) => g.items.length > 0,
  );
}

/** `Annotation (Size chip)` / `Comment (Ben, 2026-12-01, resolved)` / `Note`. */
export function itemLabel(item: DesignContextItem): string {
  const base = SOURCE_LABELS[item.source];
  if (item.source === "comment") {
    const meta = [item.author, item.createdAt?.slice(0, 10), item.resolved ? "resolved" : null].filter(Boolean);
    return meta.length ? `${base} (${meta.join(", ")})` : base;
  }
  if ((item.source === "annotation" || item.source === "component") && item.nodeName) return `${base} (${item.nodeName})`;
  return base;
}

/** One line per item (`Note: Price turns red on sale`), newlines folded to ` / `. */
export function itemLine(item: DesignContextItem, chars?: number): string {
  const text = item.text.replace(/\s*\n+\s*/g, " / ");
  return `${itemLabel(item)}: ${chars ? trimContextText(text, chars) : text}`;
}

/** `Section: Cart · Heading: pdp` or null when neither is known. */
export function placeLine(ctx: DesignContext | null | undefined): string | null {
  if (!ctx) return null;
  const parts = [ctx.section ? `Section: ${ctx.section}` : null, ctx.heading ? `Heading: ${ctx.heading}` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/**
 * Bullet lines for a Markdown block (`- Note: …`). `max` items (then `+ N more`), each cut to `chars`.
 * Empty when the screen has no notes.
 */
export function contextLines(
  ctx: DesignContext | null | undefined,
  opts: { max?: number; chars?: number; place?: boolean } = {},
): string[] {
  if (!ctx || ctx.items.length === 0) return [];
  const out: string[] = [];
  const place = opts.place ? placeLine(ctx) : null;
  if (place) out.push(`- ${place}`);
  const max = opts.max ?? ctx.items.length;
  for (const item of ctx.items.slice(0, max)) out.push(`- ${itemLine(item, opts.chars)}`);
  if (ctx.items.length > max) out.push(`- + ${ctx.items.length - max} more`);
  return out;
}

/** Parse leniently (stored jsonb / annotations): anything invalid → null. */
export function parseDesignContext(value: unknown): DesignContext | null {
  if (value === null || value === undefined) return null;
  const r = designContextSchema.safeParse(value);
  return r.success ? r.data : null;
}

/** Figma link to any node (instance ids like "I1:2;3:4" included). */
export function figmaNodeUrl(fileKey: string, nodeId: string): string {
  return `https://www.figma.com/design/${fileKey}/?node-id=${encodeURIComponent(nodeId.replace(/:/g, "-"))}`;
}

/**
 * The `- **Design notes:**` Markdown block with indented bullets (issues.md, snag-report@7, snag-tasks@5).
 * `compact` = at most 5 notes × 200 chars. Empty when the screen has no notes.
 */
export function designNotesBlock(
  ctx: DesignContext | null | undefined,
  opts: { compact?: boolean; place?: boolean; shared?: readonly SharedNote[] } = {},
): string[] {
  const { own, refs } = opts.shared ? splitShared(ctx, opts.shared) : { own: ctx ?? null, refs: [] };
  const lines = contextLines(
    own,
    opts.compact ? { max: CONTEXT_LIMITS.compactItems, chars: CONTEXT_LIMITS.compactChars, place: opts.place } : { place: opts.place },
  );
  if (refs.length) {
    if (!lines.length && opts.place && placeLine(own)) lines.push(`- ${placeLine(own)}`);
    lines.push(`- ${sharedRefsLine(refs)}`);
  }
  return lines.length ? ["- **Design notes:**", ...lines.map((l) => `  ${l}`)] : [];
}

// ---------- shared component notes (B15 follow-up) ----------

/** A component description identical on this many screens or more is shown once per project. */
export const SHARED_MIN_SCREENS = 2;

/** A component description shared by several screens of a project, shown once ("S1"). */
export interface SharedNote {
  id: string;
  componentName: string | null;
  text: string;
  nodeId: string | null;
  screenKeys: string[];
}

/**
 * The project's shared component notes: component items whose exact text is on ≥ 2 screens. Ids S1, S2 … follow the
 * first appearance in the given (screen) order; when several components share a text, the first one's name is kept.
 */
export function sharedComponentNotes(screens: readonly { key: string; designContext?: DesignContext | null }[]): SharedNote[] {
  const byText = new Map<string, SharedNote>();
  for (const s of screens) {
    for (const item of s.designContext?.items ?? []) {
      if (item.source !== "component") continue;
      const note = byText.get(item.text) ?? { id: "", componentName: item.nodeName ?? null, text: item.text, nodeId: item.nodeId, screenKeys: [] };
      if (!note.screenKeys.includes(s.key)) note.screenKeys.push(s.key);
      byText.set(item.text, note);
    }
  }
  return [...byText.values()]
    .filter((n) => n.screenKeys.length >= SHARED_MIN_SCREENS)
    .map((n, i) => ({ ...n, id: `S${i + 1}` }));
}

/** A screen's own notes (shared component notes removed) and the shared notes it uses, in shared-id order. */
export function splitShared(
  ctx: DesignContext | null | undefined,
  shared: readonly SharedNote[],
): { own: DesignContext | null; refs: SharedNote[] } {
  if (!ctx) return { own: null, refs: [] };
  const byText = new Map(shared.map((n) => [n.text, n]));
  const isShared = (i: DesignContextItem) => i.source === "component" && byText.has(i.text);
  const refs = shared.filter((n) => ctx.items.some((i) => isShared(i) && i.text === n.text));
  return { own: { ...ctx, items: ctx.items.filter((i) => !isShared(i)) }, refs };
}

/** Shared notes used by any of these screens (the ones an output references). */
export function sharedNotesUsed(shared: readonly SharedNote[], screenKeys: Iterable<string>): SharedNote[] {
  const keys = new Set(screenKeys);
  return shared.filter((n) => n.screenKeys.some((k) => keys.has(k)));
}

/** `S1 (Product Grid Cell / SuperGrid)` */
export function sharedRef(n: SharedNote): string {
  return n.componentName ? `${n.id} (${n.componentName})` : n.id;
}

/** `Shared component notes: S1 (Grid cell), S2 (Badge)` */
export function sharedRefsLine(refs: readonly SharedNote[]): string {
  return `Shared component notes: ${refs.map(sharedRef).join(", ")}`;
}

/** `- **S1** · Product Grid Cell / SuperGrid · 43 screens: text` (one line per note; text folded, cut in compact mode). */
export function sharedNoteLine(n: SharedNote, opts: { compact?: boolean } = {}): string {
  const text = n.text.replace(/\s*\n+\s*/g, " / ");
  const head = [`**${n.id}**`, n.componentName, `${n.screenKeys.length} screens`].filter(Boolean).join(" · ");
  return `- ${head}: ${opts.compact ? trimContextText(text, CONTEXT_LIMITS.compactChars) : text}`;
}

/** The `## Shared component notes` section (issues.md, report, tasks); empty when none is used. */
export function sharedNotesSection(used: readonly SharedNote[], opts: { compact?: boolean; heading?: string } = {}): string[] {
  if (used.length === 0) return [];
  return [opts.heading ?? "## Shared component notes", "", ...used.map((n) => sharedNoteLine(n, opts)), ""];
}
