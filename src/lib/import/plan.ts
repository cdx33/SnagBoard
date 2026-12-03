import type { VariantKind } from "@shared/constants";
import type { Manifest, ManifestScreen } from "@shared/package-schema";
import type { PlanCategory, PlanScreen } from "./schemas";

/**
 * Import choices → final screen list (SPEC §10 steps 3–5, B03 "Choices → final screen list").
 * Pure, so the wizard and the unit tests share it.
 */

export type GlobalChoice = "full" | "phone" | "both";
export type PairChoice = GlobalChoice | "separate";
export type DuplicateChoice = "keepFirst" | "keepAll";

export interface ImportChoices {
  /** Per variant group key. */
  pairs: Record<string, PairChoice>;
  /** Per duplicate group key. */
  duplicates: Record<string, DuplicateChoice>;
  /** Screen keys unticked on the Screens step. */
  excluded: string[];
  /** Category key → (possibly renamed) name. */
  categoryNames: Record<string, string>;
  /** Category keys in the chosen order. */
  categoryOrder: string[];
}

export function defaultChoices(manifest: Manifest, global: GlobalChoice = "full"): ImportChoices {
  const ordered = [...manifest.categories].sort((a, b) => a.order - b.order);
  return {
    pairs: Object.fromEntries(manifest.variantGroups.map((g) => [g.key, global])),
    duplicates: Object.fromEntries(manifest.duplicateGroups.map((g) => [g.key, "keepFirst" as const])),
    excluded: [],
    categoryNames: Object.fromEntries(ordered.map((c) => [c.key, c.name])),
    categoryOrder: ordered.map((c) => c.key),
  };
}

/** Apply a step-1 preset to every pair (step 2 then lets each pair differ). */
export function applyGlobalChoice(choices: ImportChoices, global: GlobalChoice): ImportChoices {
  return { ...choices, pairs: Object.fromEntries(Object.keys(choices.pairs).map((k) => [k, global])) };
}

export interface CandidateScreen {
  screen: ManifestScreen;
  variantGroupKey: string | null;
  variantKind: VariantKind | null;
}

/**
 * Screens left after the phone/full and duplicate choices, in manifest order (before the Screens step).
 * Pairs first, then duplicates among what is left ("keep first" = first remaining in manifest order).
 */
export function candidateScreens(manifest: Manifest, choices: ImportChoices): CandidateScreen[] {
  const dropped = new Set<string>();
  const variant = new Map<string, { group: string; kind: VariantKind }>();

  for (const g of manifest.variantGroups) {
    const choice = choices.pairs[g.key] ?? "full";
    if (choice === "full") dropped.add(g.phoneKey);
    else if (choice === "phone") dropped.add(g.fullKey);
    else if (choice === "both") {
      variant.set(g.phoneKey, { group: g.key, kind: "phone" });
      variant.set(g.fullKey, { group: g.key, kind: "full" });
    }
  }

  const orderOf = new Map(manifest.screens.map((s) => [s.key, s.order]));
  for (const g of manifest.duplicateGroups) {
    if ((choices.duplicates[g.key] ?? "keepFirst") === "keepAll") continue;
    const remaining = g.screenKeys.filter((k) => !dropped.has(k)).sort((a, b) => orderOf.get(a)! - orderOf.get(b)!);
    remaining.slice(1).forEach((k) => dropped.add(k));
  }

  return [...manifest.screens]
    .sort((a, b) => a.order - b.order)
    .filter((s) => !dropped.has(s.key))
    .map((screen) => {
      const v = variant.get(screen.key);
      return { screen, variantGroupKey: v?.group ?? null, variantKind: v?.kind ?? null };
    });
}

export interface ResolvedPlan {
  categories: PlanCategory[];
  screens: PlanScreen[];
}

/**
 * Final plan: candidates minus excluded screens; positions follow the chosen category order, then
 * the original order. Categories without screens are dropped. A "Both" pair whose partner was
 * excluded loses its variant fields (it is a normal screen then).
 */
export function resolvePlan(manifest: Manifest, choices: ImportChoices): ResolvedPlan {
  const excluded = new Set(choices.excluded);
  const kept = candidateScreens(manifest, choices).filter((c) => !excluded.has(c.screen.key));

  const groupCount = new Map<string, number>();
  for (const c of kept) if (c.variantGroupKey) groupCount.set(c.variantGroupKey, (groupCount.get(c.variantGroupKey) ?? 0) + 1);

  const categoryRank = new Map(choices.categoryOrder.map((k, i) => [k, i]));
  const rank = (key: string) => categoryRank.get(key) ?? Number.MAX_SAFE_INTEGER;
  kept.sort((a, b) => rank(a.screen.categoryKey) - rank(b.screen.categoryKey) || a.screen.order - b.screen.order);

  const screens: PlanScreen[] = kept.map((c, i) => {
    const paired = c.variantGroupKey !== null && groupCount.get(c.variantGroupKey) === 2;
    return {
      key: c.screen.key,
      categoryKey: c.screen.categoryKey,
      position: i + 1,
      variantGroupKey: paired ? c.variantGroupKey : null,
      variantKind: paired ? c.variantKind : null,
    };
  });

  const used = new Set(screens.map((s) => s.categoryKey));
  const fallbackName = new Map(manifest.categories.map((c) => [c.key, c.name]));
  const ordered = [...manifest.categories].sort((a, b) => rank(a.key) - rank(b.key) || a.order - b.order);
  const categories: PlanCategory[] = ordered
    .filter((c) => used.has(c.key))
    .map((c, i) => ({
      key: c.key,
      name: (choices.categoryNames[c.key] ?? fallbackName.get(c.key) ?? c.key).trim(),
      position: i + 1,
    }));

  return { categories, screens };
}
