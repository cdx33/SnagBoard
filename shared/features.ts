import { z } from "zod";
import type { Platform } from "./constants";

/** Features, integrations & states checklist (SPEC §1, §4, §8.1–§8.3). Shared by the app, the wizard and the tests. */

/** Order = UI order on the Features page (Features · Modules · Flows · Integrations). */
export const FEATURE_KINDS = ["feature", "module", "flow", "integration"] as const;
export type FeatureKind = (typeof FEATURE_KINDS)[number];
export const FEATURE_KIND_LABEL: Readonly<Record<FeatureKind, string>> = {
  feature: "Feature",
  module: "Module",
  flow: "Flow",
  integration: "Integration",
};
export const FEATURE_KIND_PLURAL: Readonly<Record<FeatureKind, string>> = {
  feature: "Features",
  module: "Modules",
  flow: "Flows",
  integration: "Integrations",
};
/** Tie-break when several feature boxes of the same size contain a point (SPEC §6.2): lower wins. */
export const KIND_PRIORITY: Readonly<Record<FeatureKind, number>> = { integration: 0, feature: 1, flow: 2, module: 3 };

export function isFeatureKind(v: unknown): v is FeatureKind {
  return typeof v === "string" && (FEATURE_KINDS as readonly string[]).includes(v);
}

/** Order = pill order. */
export const FEATURE_STATUSES = ["not_checked", "works", "has_issues", "not_in_build", "out_of_scope"] as const;
export type FeatureStatus = (typeof FEATURE_STATUSES)[number];
export const FEATURE_STATUS_LABEL: Readonly<Record<FeatureStatus, string>> = {
  not_checked: "Not checked",
  works: "Works",
  has_issues: "Has issues",
  not_in_build: "Not in this build",
  out_of_scope: "Out of scope",
};
/** Chip marks (SPEC §6.1): colour is never the only signal. */
export const FEATURE_STATUS_MARK: Readonly<Record<FeatureStatus, string>> = {
  not_checked: "○",
  works: "✓",
  has_issues: "!",
  not_in_build: "–",
  out_of_scope: "–",
};
/** Auto "Has issues" only replaces these (SPEC §8.1). */
export const AUTO_HAS_ISSUES_FROM: readonly FeatureStatus[] = ["not_checked", "works"];

export const FEATURE_SOURCES = ["auto", "manual"] as const;
export type FeatureSource = (typeof FEATURE_SOURCES)[number];

export const FEATURE_LIMITS = {
  name: { min: 2, max: 80 },
  vendor: { max: 80 },
  rule: { max: 200 },
  rules: 50,
  state: { max: 80 },
  states: 40,
  notes: { max: 2000 },
  catalogueSize: 1000,
  importRows: 1000,
  /** Unmapped components smaller than this (both sides, frame px) count as "small" (icons). */
  smallComponentPx: 32,
  /** Detection: components deeper than this aren't in the package (screen frame = depth 0). */
  componentDepth: 6,
} as const;

/** Kebab key of a name: "Sticky CTA (Add to basket)" → "sticky-cta-add-to-basket". Never empty. */
export function featureKey(name: string): string {
  const key = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return key || "feature";
}

/** Trim, collapse inner whitespace. */
export const cleanText = (s: string) => s.replace(/\s+/g, " ").trim();

/** Case-insensitive de-duplication that keeps the first spelling and order. */
export function uniqueList(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const v = raw.trim();
    if (!v) continue;
    const k = v.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(v);
  }
  return out;
}

const nameSchema = z.string().transform(cleanText).pipe(z.string().min(FEATURE_LIMITS.name.min).max(FEATURE_LIMITS.name.max));
const listSchema = (max: number, itemMax: number) =>
  z
    .array(z.string().max(itemMax))
    .max(max)
    .transform((l) => uniqueList(l));

/** Editable fields of a catalogue feature (create / update body; also one entry of `snag-catalogue@1`). */
export const catalogueFieldsSchema = z.object({
  name: nameSchema,
  kind: z.enum(FEATURE_KINDS),
  vendor: z
    .string()
    .max(FEATURE_LIMITS.vendor.max)
    .transform(cleanText)
    .nullable()
    .transform((v) => (v ? v : null)),
  matchRules: listSchema(FEATURE_LIMITS.rules, FEATURE_LIMITS.rule.max),
  statesToCheck: listSchema(FEATURE_LIMITS.states, FEATURE_LIMITS.state.max),
  notes: z
    .string()
    .max(FEATURE_LIMITS.notes.max)
    .nullable()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  active: z.boolean(),
});
export type CatalogueFields = z.infer<typeof catalogueFieldsSchema>;

export const CATALOGUE_FORMAT = "snag-catalogue@1";
export const catalogueEntrySchema = catalogueFieldsSchema.extend({ key: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/) });
export type CatalogueEntry = z.infer<typeof catalogueEntrySchema>;
export const catalogueFileSchema = z.object({
  format: z.literal(CATALOGUE_FORMAT),
  features: z.array(catalogueEntrySchema).max(FEATURE_LIMITS.catalogueSize),
});
export type CatalogueFile = z.infer<typeof catalogueFileSchema>;

/** A catalogue feature as the app sees it (API DTO). */
export type CatalogueFeature = CatalogueEntry & { id: string; version: number; updatedAt: string };

// ---------- per-project state (project_features.platformState) ----------

export const stampSchema = z.object({ by: z.string(), at: z.string() });
export type Stamp = z.infer<typeof stampSchema>;
export const featurePlatformStateSchema = z.object({
  status: z.enum(FEATURE_STATUSES).optional(),
  by: z.string().optional(),
  at: z.string().optional(),
  states: z.record(z.string(), stampSchema).optional(),
});
export type FeaturePlatformState = z.infer<typeof featurePlatformStateSchema>;
export type FeaturePlatformStates = Partial<Record<Platform, FeaturePlatformState>>;

export function statusOn(state: FeaturePlatformStates | null | undefined, p: Platform): FeatureStatus {
  return state?.[p]?.status ?? "not_checked";
}

/** States of `statesToCheck` ticked on a platform (ticks for states no longer in the list don't count). */
export function statesChecked(statesToCheck: readonly string[], state: FeaturePlatformStates | null | undefined, p: Platform) {
  return checkedStates(statesToCheck, state, p).length;
}

/** The ticked states of `statesToCheck` on a platform, in list order. */
export function checkedStates(statesToCheck: readonly string[], state: FeaturePlatformStates | null | undefined, p: Platform): string[] {
  const ticks = state?.[p]?.states ?? {};
  return statesToCheck.filter((s) => ticks[s]);
}

/** Display order everywhere (SPEC §8.1): Features, Modules, Flows, Integrations, then name. */
export function compareFeatures(a: { kind: FeatureKind; name: string }, b: { kind: FeatureKind; name: string }): number {
  return FEATURE_KINDS.indexOf(a.kind) - FEATURE_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name, "en", { sensitivity: "base" });
}

