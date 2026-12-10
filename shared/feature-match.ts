import { CONTEXT_LIMITS, MATCHABLE_SOURCES, type DesignContext, type MatchableSource } from "./design-context";
import type { Annotations } from "./package-schema";
import { FEATURE_LIMITS, KIND_PRIORITY, type FeatureKind } from "./features";

/**
 * Feature detection (SPEC §8.3). Pure: runs in the browser (import wizard preview) and on the server (stored
 * occurrences), so both always agree.
 */

export type Box = { x: number; y: number; w: number; h: number };

/** Lower case, runs of spaces / `-` / `_` / `/` / `.` (and dashes) → one space, trimmed. */
export function normalizeName(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\-_/.–—]+/g, " ")
    .trim();
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type CompiledRule = { rule: string; re: RegExp; regex: boolean };

/**
 * A rule is a keyword or `/regex/`. A keyword matches the normalised name at word edges, with an optional single
 * separator between its words (`multi threshold` ↔ `multi-threshold-bar`, `multithreshold`). Null = invalid/empty.
 */
export function compileRule(rule: string): CompiledRule | null {
  const raw = rule.trim();
  if (!raw) return null;
  const rx = /^\/(.+)\/[a-z]*$/s.exec(raw);
  if (rx) {
    try {
      return { rule: raw, re: new RegExp(rx[1]!, "i"), regex: true };
    } catch {
      return null;
    }
  }
  const tokens = normalizeName(raw).split(" ").filter(Boolean);
  if (tokens.length === 0) return null;
  const body = tokens.map(escapeRe).join(" ?");
  return { rule: raw, re: new RegExp(`(?<![a-z0-9])${body}(?![a-z0-9])`), regex: false };
}

export function ruleMatches(r: CompiledRule, rawName: string, normName = normalizeName(rawName)): boolean {
  if (r.regex) return r.re.test(rawName) || r.re.test(normName);
  return r.re.test(normName);
}

/** What detection needs to know about a catalogue feature. */
export type MatchFeature = { id: string; name: string; kind: FeatureKind; matchRules: readonly string[]; active?: boolean };
export type CompiledFeature = { id: string; name: string; kind: FeatureKind; rules: CompiledRule[]; invalid: string[] };

export function compileFeatures(features: readonly MatchFeature[]): CompiledFeature[] {
  return features
    .filter((f) => f.active !== false)
    .map((f) => {
      const rules: CompiledRule[] = [];
      const invalid: string[] = [];
      for (const r of f.matchRules) {
        const c = compileRule(r);
        if (c) rules.push(c);
        else if (r.trim()) invalid.push(r);
      }
      return { id: f.id, name: f.name, kind: f.kind, rules, invalid };
    });
}

/** Rules of a feature that are not valid (e.g. a broken `/regex/`), for the catalogue UI. */
export function invalidRules(rules: readonly string[]): string[] {
  return rules.filter((r) => r.trim() && !compileRule(r));
}

/** Ids of the features whose rules match `name`. */
export function matchName(features: readonly CompiledFeature[], name: string): string[] {
  const norm = normalizeName(name);
  if (!norm) return [];
  const out: string[] = [];
  for (const f of features) if (f.rules.some((r) => ruleMatches(r, name, norm))) out.push(f.id);
  return out;
}

export type DetectScreenInput = {
  key: string;
  figmaName: string;
  annotations: Annotations | null;
  /** B15: the screen's design notes (DB copy on the server, annotations in the wizard). */
  context?: DesignContext | null;
};
export type DetectedOccurrence = {
  featureId: string;
  screenKey: string;
  box: Box | null;
  matchedName: string;
  /** Set when the feature was found only in a design note (SPEC §8.3); names win. */
  via?: MatchableSource;
};
type UnmappedHit = { name: string; norm: string; box: Box };

/** Figma auto names (`Frame 1000009282`, `Component 14`) say nothing about a feature: never listed as unmapped. */
const AUTO_NAME = /^(frame|group|component|instance|rectangle|vector|ellipse|line) ?\d*$/i;
/** `_Buttons`, `.Base`: private building blocks by Figma convention — listed with the small ones. */
const PRIVATE_NAME = /^[_.]/;

const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
const inside = (inner: Box, outer: Box) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

/** Occurrences on one screen + component names that matched nothing (and aren't ignored). */
export function detectScreen(
  screen: DetectScreenInput,
  features: readonly CompiledFeature[],
  ignored: ReadonlySet<string>,
): { occurrences: DetectedOccurrence[]; unmapped: UnmappedHit[] } {
  const found: DetectedOccurrence[] = [];
  const add = (featureId: string, box: Box | null, matchedName: string) => {
    if (box === null) {
      if (!found.some((o) => o.featureId === featureId && o.box === null)) found.push({ featureId, screenKey: screen.key, box, matchedName });
      return;
    }
    if (found.some((o) => o.featureId === featureId && o.box && sameBox(o.box, box))) return;
    found.push({ featureId, screenKey: screen.key, box, matchedName });
  };

  for (const id of matchName(features, screen.figmaName)) add(id, null, screen.figmaName);

  const a = screen.annotations;
  const misses: UnmappedHit[] = [];
  if (a) {
    for (const c of a.components ?? []) {
      const names = c.componentName && c.componentName !== c.name ? [c.componentName, c.name] : [c.name];
      let hit = false;
      for (const n of names) {
        for (const id of matchName(features, n)) {
          add(id, c.box, n);
          hit = true;
        }
      }
      if (!hit) {
        const label = c.componentName ?? c.name;
        const norm = normalizeName(label);
        if (norm && !AUTO_NAME.test(label.trim()) && !ignored.has(norm) && !ignored.has(normalizeName(c.name))) {
          misses.push({ name: label, norm, box: c.box });
        }
      }
    }
    for (const l of a.layers) for (const id of matchName(features, l.name)) add(id, l.box, l.name);
  }

  // Design notes (B15): lower priority — only features no name matched on this screen; one whole-screen row each.
  const notes = screen.context?.items ?? screen.annotations?.designContext?.items ?? [];
  for (const item of notes) {
    if (!(MATCHABLE_SOURCES as readonly string[]).includes(item.source)) continue;
    for (const id of matchName(features, item.text)) {
      if (found.some((o) => o.featureId === id)) continue;
      found.push({
        featureId: id,
        screenKey: screen.key,
        box: null,
        matchedName: item.text.replace(/\s+/g, " ").slice(0, CONTEXT_LIMITS.matchedChars),
        via: item.source as MatchableSource,
      });
    }
  }

  // Drop boxes nested inside another box of the same feature on this screen.
  const occurrences = found.filter(
    (o) => !o.box || !found.some((p) => p !== o && p.featureId === o.featureId && p.box && !sameBox(p.box, o.box!) && inside(o.box!, p.box)),
  );
  // Components inside a detected feature's box are part of that feature: not "unmapped".
  const boxes = occurrences.flatMap((o) => (o.box ? [o.box] : []));
  const unmapped = misses.filter((m) => !boxes.some((b) => inside(m.box, b)));
  return { occurrences, unmapped };
}

export type UnmappedName = {
  name: string;
  norm: string;
  uses: number;
  screenKeys: string[];
  sample: { screenKey: string; box: Box };
  /** Icon-sized (< 32 × 32 px everywhere) or a private `_part`: hidden until "Show small components". */
  small: boolean;
};

export type DetectionResult = {
  occurrences: DetectedOccurrence[];
  /** Distinct features found / screens with at least one feature / screens whose annotations carry components. */
  summary: { features: number; screens: number; screensWithComponents: number; totalScreens: number; screensWithTree: number };
  unmapped: UnmappedName[];
};

export function detectProject(
  screens: readonly DetectScreenInput[],
  features: readonly MatchFeature[],
  ignored: Iterable<string> = [],
): DetectionResult {
  const compiled = compileFeatures(features);
  const ignoredSet = new Set([...ignored].map(normalizeName));
  const occurrences: DetectedOccurrence[] = [];
  const unmappedMap = new Map<string, UnmappedName>();
  let screensWithComponents = 0;
  let screensWithTree = 0;
  const screensWithFeatures = new Set<string>();

  for (const s of screens) {
    if (s.annotations?.components) screensWithComponents++;
    if (s.annotations?.tree) screensWithTree++;
    const r = detectScreen(s, compiled, ignoredSet);
    occurrences.push(...r.occurrences);
    if (r.occurrences.length) screensWithFeatures.add(s.key);
    for (const u of r.unmapped) {
      const small =
        PRIVATE_NAME.test(u.name) || (u.box.w < FEATURE_LIMITS.smallComponentPx && u.box.h < FEATURE_LIMITS.smallComponentPx);
      const e = unmappedMap.get(u.norm);
      if (!e) {
        unmappedMap.set(u.norm, { name: u.name, norm: u.norm, uses: 1, screenKeys: [s.key], sample: { screenKey: s.key, box: u.box }, small });
      } else {
        e.uses++;
        if (!e.screenKeys.includes(s.key)) e.screenKeys.push(s.key);
        e.small = e.small && small;
      }
    }
  }

  const unmapped = [...unmappedMap.values()].sort(
    (a, b) => b.screenKeys.length - a.screenKeys.length || b.uses - a.uses || a.name.localeCompare(b.name),
  );
  return {
    occurrences,
    summary: {
      features: new Set(occurrences.map((o) => o.featureId)).size,
      screens: screensWithFeatures.size,
      screensWithComponents,
      totalScreens: screens.length,
      screensWithTree,
    },
    unmapped,
  };
}

export type PlacedFeature = { featureId: string; box: Box | null; kind: FeatureKind; name: string };

/** The feature an issue at frame point `p` belongs to (SPEC §6.2): smallest box, then kind priority, then name. */
export function featureAt(occurrences: readonly PlacedFeature[], p: { x: number; y: number }): string | null {
  let best: PlacedFeature | null = null;
  let bestArea = Infinity;
  for (const o of occurrences) {
    const b = o.box;
    if (!b || p.x < b.x || p.x > b.x + b.w || p.y < b.y || p.y > b.y + b.h) continue;
    const area = b.w * b.h;
    const better =
      area < bestArea ||
      (area === bestArea &&
        best !== null &&
        (KIND_PRIORITY[o.kind] < KIND_PRIORITY[best.kind] ||
          (KIND_PRIORITY[o.kind] === KIND_PRIORITY[best.kind] && o.name.localeCompare(best.name) < 0)));
    if (better) {
      best = o;
      bestArea = area;
    }
  }
  return best?.featureId ?? null;
}
