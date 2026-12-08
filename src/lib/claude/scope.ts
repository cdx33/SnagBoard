import type { Platform } from "@shared/constants";
import { DEFAULT_FILTERS, type DashboardFilters } from "@/lib/dashboard/filters";
import { exportSearch } from "@/lib/exports/links";
import { claudeOptionsParams, type ClaudeOptions } from "./options";

/** The scope picker of Export for Claude (SPEC §9.2) → the export filters. Pure. */

export type ClaudeScope =
  | { kind: "all" }
  | { kind: "filters" }
  | { kind: "platform"; platform: Platform }
  | { kind: "category"; key: string }
  | { kind: "feature"; key: string }
  | { kind: "round"; round: number }
  | { kind: "mine"; name: string };

/** Filters for a scope; "Current filters" keeps their own status, the others take `status`. */
export function scopeFilters(scope: ClaudeScope, status: "open" | "all", current: DashboardFilters | null): DashboardFilters {
  const base: DashboardFilters = { ...DEFAULT_FILTERS, status };
  switch (scope.kind) {
    case "all":
      return base;
    case "filters":
      return current ? { ...current, group: null, q: "" } : base;
    case "platform":
      return { ...base, platform: scope.platform };
    case "category":
      return { ...base, category: scope.key };
    case "feature":
      return { ...base, feature: scope.key };
    case "round":
      return { ...base, round: scope.round };
    case "mine":
      return { ...base, assignee: scope.name };
  }
}

/** Query string of claude.zip / claude/estimate / claude.md for filters + options. */
export function claudeExportSearch(f: DashboardFilters, o: ClaudeOptions): string {
  const p = new URLSearchParams(exportSearch(f).slice(1));
  for (const [k, v] of claudeOptionsParams(o)) p.set(k, v);
  return `?${p.toString()}`;
}

/** The live link keeps only the filters (it is always Compact, last 7 days). */
export function claudeLiveSearch(f: DashboardFilters): string {
  return exportSearch(f);
}
