import { z } from "zod";
import {
  FEATURE_KINDS,
  FEATURE_LIMITS,
  cleanText,
  featureKey,
  uniqueList,
  type CatalogueEntry,
  type CatalogueFields,
  type FeatureKind,
} from "./features";

/** Excel/CSV catalogue import (SPEC §8.2, PACKAGE-FORMAT §4). Pure; the browser parses, the server re-plans. */

// ---------- CSV ----------

function sniffDelimiter(text: string): string {
  let inQuotes = false;
  const counts: Record<string, number> = { ",": 0, ";": 0, "\t": 0 };
  for (const ch of text) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "\n" || ch === "\r")) break;
    else if (!inQuotes && ch in counts) counts[ch]!++;
  }
  const [best, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]!;
  return n > 0 ? best : ",";
}

/** RFC 4180 CSV → rows of strings. Handles a BOM, CRLF, quoted fields with `""`, `,` / `;` / tab delimiters. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const delim = sniffDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"' && field === "") inQuotes = true;
    else if (ch === delim) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// ---------- columns ----------

export const IMPORT_COLUMNS = ["name", "kind", "vendor", "matchRules", "statesToCheck", "notes", "active"] as const;
export type ImportColumn = (typeof IMPORT_COLUMNS)[number];
export const IMPORT_COLUMN_LABEL: Readonly<Record<ImportColumn, string>> = {
  name: "Name",
  kind: "Kind",
  vendor: "Vendor",
  matchRules: "Match keywords",
  statesToCheck: "States to check",
  notes: "Notes",
  active: "Active",
};
const ALIASES: Readonly<Record<ImportColumn, readonly string[]>> = {
  name: ["name", "feature", "feature name", "integration", "integration name"],
  kind: ["kind", "type", "category"],
  vendor: ["vendor", "provider", "partner", "app"],
  matchRules: ["match keywords", "keywords", "match", "rules", "match rules", "figma names", "components", "figma"],
  statesToCheck: ["states to check", "states", "checklist", "states to test"],
  notes: ["notes", "note", "comments", "description"],
  active: ["active", "enabled"],
};
const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export type ColumnMapping = Partial<Record<ImportColumn, number>>;

/** Map columns from the header row (case and spacing ignored, aliases above). Each header is used once. */
export function guessColumns(headers: readonly string[]): ColumnMapping {
  const keys = headers.map((h) => headerKey(String(h ?? "")));
  const used = new Set<number>();
  const out: ColumnMapping = {};
  for (const col of IMPORT_COLUMNS) {
    for (const alias of ALIASES[col]) {
      const i = keys.findIndex((k, idx) => k === alias && !used.has(idx));
      if (i >= 0) {
        out[col] = i;
        used.add(i);
        break;
      }
    }
  }
  return out;
}

// ---------- rows ----------

export type Cell = string | number | boolean | Date | null | undefined;

const cellText = (c: Cell): string => {
  if (c === null || c === undefined) return "";
  if (c instanceof Date) return c.toISOString().slice(0, 10);
  return String(c).trim();
};

/** `;` or line breaks separate list values. */
export const splitList = (s: string): string[] => uniqueList(s.split(/[;\r\n]+/));

export function parseKind(s: string): FeatureKind | null {
  const k = s.trim().toLowerCase().replace(/s$/, "");
  return (FEATURE_KINDS as readonly string[]).includes(k) ? (k as FeatureKind) : null;
}

export function parseActive(s: string): boolean | null {
  const v = s.trim().toLowerCase();
  if (["yes", "y", "true", "1", "active", "on"].includes(v)) return true;
  if (["no", "n", "false", "0", "inactive", "off"].includes(v)) return false;
  return null;
}

/** One parsed spreadsheet row. Optional fields = the cell was empty (keep what is stored). */
export const importRowSchema = z.object({
  row: z.number().int().positive(),
  name: z.string().min(1).max(FEATURE_LIMITS.name.max),
  kind: z.enum(FEATURE_KINDS).nullable(),
  vendor: z.string().max(FEATURE_LIMITS.vendor.max).nullable(),
  matchRules: z.array(z.string().max(FEATURE_LIMITS.rule.max)).max(FEATURE_LIMITS.rules),
  statesToCheck: z.array(z.string().max(FEATURE_LIMITS.state.max)).max(FEATURE_LIMITS.states),
  notes: z.string().max(FEATURE_LIMITS.notes.max).nullable(),
  active: z.boolean().nullable(),
});
export type ImportRow = z.infer<typeof importRowSchema>;
export type SkippedRow = { row: number; name: string; reason: string };

/** Data rows (after the header row) → import rows; rows without a usable name or with a bad kind are skipped. */
export function rowsToEntries(rows: readonly (readonly Cell[])[], mapping: ColumnMapping): { entries: ImportRow[]; skipped: SkippedRow[] } {
  const entries: ImportRow[] = [];
  const skipped: SkippedRow[] = [];
  const get = (r: readonly Cell[], col: ImportColumn) => (mapping[col] === undefined ? "" : cellText(r[mapping[col]!]));
  rows.forEach((r, i) => {
    const row = i + 2; // 1-based, after the header row
    const name = cleanText(get(r, "name"));
    if (!r.some((c) => cellText(c) !== "")) return;
    if (name.length < FEATURE_LIMITS.name.min) {
      skipped.push({ row, name, reason: name ? "Name is too short" : "No name" });
      return;
    }
    if (name.length > FEATURE_LIMITS.name.max) {
      skipped.push({ row, name, reason: `Name is longer than ${FEATURE_LIMITS.name.max} characters` });
      return;
    }
    const kindText = get(r, "kind");
    const kind = kindText ? parseKind(kindText) : null;
    if (kindText && !kind) {
      skipped.push({ row, name, reason: `Unknown kind "${kindText}" (use feature, module, flow or integration)` });
      return;
    }
    const clip = (s: string, max: number) => (s.length > max ? s.slice(0, max) : s);
    const vendor = clip(cleanText(get(r, "vendor")), FEATURE_LIMITS.vendor.max);
    const notes = clip(get(r, "notes"), FEATURE_LIMITS.notes.max);
    const activeText = get(r, "active");
    entries.push({
      row,
      name,
      kind,
      vendor: vendor || null,
      matchRules: splitList(get(r, "matchRules"))
        .map((s) => clip(s, FEATURE_LIMITS.rule.max))
        .slice(0, FEATURE_LIMITS.rules),
      statesToCheck: splitList(get(r, "statesToCheck"))
        .map((s) => clip(s, FEATURE_LIMITS.state.max))
        .slice(0, FEATURE_LIMITS.states),
      notes: notes || null,
      active: activeText ? parseActive(activeText) : null,
    });
  });
  return { entries, skipped };
}

// ---------- merge by name ----------

export type ExistingFeature = CatalogueEntry & { id: string; version: number };
export type MergeUpdate = { id: string; name: string; version: number; changes: Partial<CatalogueFields> };
export type MergePlan = { create: CatalogueEntry[]; update: MergeUpdate[]; unchanged: number; skipped: SkippedRow[] };

const union = (a: readonly string[], b: readonly string[]) => uniqueList([...a, ...b]);
const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Unique key for a new feature, given the keys already taken. */
export function uniqueKey(name: string, taken: ReadonlySet<string>): string {
  const base = featureKey(name);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/**
 * Merge by name (case-insensitive): new names → create; existing → non-empty text cells replace, list cells are added.
 * Never deletes or deactivates (an explicit Active = no cell does deactivate). Rows repeating a name merge in order.
 */
export function planMerge(existing: readonly ExistingFeature[], incoming: readonly ImportRow[], skipped: readonly SkippedRow[] = []): MergePlan {
  const byName = new Map(existing.map((f) => [f.name.toLowerCase(), f]));
  const taken = new Set(existing.map((f) => f.key));
  const creates = new Map<string, CatalogueEntry>();
  const updates = new Map<string, MergeUpdate>();
  const touched = new Set<string>();

  for (const r of incoming) {
    const lower = r.name.toLowerCase();
    const pending = creates.get(lower);
    if (pending) {
      if (r.kind) pending.kind = r.kind;
      if (r.vendor) pending.vendor = r.vendor;
      if (r.notes) pending.notes = r.notes;
      if (r.active !== null) pending.active = r.active;
      pending.matchRules = union(pending.matchRules, r.matchRules);
      pending.statesToCheck = union(pending.statesToCheck, r.statesToCheck);
      continue;
    }
    const cur = byName.get(lower);
    if (!cur) {
      const key = uniqueKey(r.name, taken);
      taken.add(key);
      creates.set(lower, {
        key,
        name: r.name,
        kind: r.kind ?? "feature",
        vendor: r.vendor,
        matchRules: r.matchRules.length ? uniqueList(r.matchRules) : [r.name],
        statesToCheck: uniqueList(r.statesToCheck),
        notes: r.notes,
        active: r.active ?? true,
      });
      continue;
    }
    touched.add(cur.id);
    const prev = updates.get(cur.id);
    const base = { ...cur, ...(prev?.changes ?? {}) };
    const changes: Partial<CatalogueFields> = { ...(prev?.changes ?? {}) };
    if (r.kind && r.kind !== base.kind) changes.kind = r.kind;
    if (r.vendor && r.vendor !== base.vendor) changes.vendor = r.vendor;
    if (r.notes && r.notes !== base.notes) changes.notes = r.notes;
    if (r.active !== null && r.active !== base.active) changes.active = r.active;
    const rules = union(base.matchRules, r.matchRules);
    if (!sameList(rules, cur.matchRules)) changes.matchRules = rules;
    const states = union(base.statesToCheck, r.statesToCheck);
    if (!sameList(states, cur.statesToCheck)) changes.statesToCheck = states;
    if (Object.keys(changes).length) updates.set(cur.id, { id: cur.id, name: cur.name, version: cur.version, changes });
  }

  return {
    create: [...creates.values()],
    update: [...updates.values()],
    unchanged: [...touched].filter((id) => !updates.has(id)).length,
    skipped: [...skipped],
  };
}
