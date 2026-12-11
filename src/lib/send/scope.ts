import { LIMITS } from "@shared/constants";
import { DEFAULT_FILTERS, type DashboardFilters } from "@/lib/dashboard/filters";
import { exportSearch } from "@/lib/exports/links";
import type { SendDataKind, SendTemplateId } from "./types";

/** What a Send to… covers (SPEC §9.1): the dashboard's filters, a selection of the issue list, or one issue. */
export type SendScope =
  | { kind: "filters"; filters: DashboardFilters }
  | { kind: "selection"; numbers: readonly number[] }
  | { kind: "issue"; number: number }
  /** B17: the open issues of one screen (Fix with Venn proposal — this screen). */
  | { kind: "screen"; key: string };

/** Every status a send may contain (suggestions never are; the server drops them). */
const ANY_STATUS: DashboardFilters = { ...DEFAULT_FILTERS, status: "all" };

/** The export query of a scope: the filters, a screen's open issues, or `status=all&numbers=…` for a selection / one issue. */
export function scopeSearch(scope: SendScope, numbers?: readonly number[]): string {
  if (scope.kind === "filters") return exportSearch(scope.filters, numbers);
  if (scope.kind === "screen") return `${exportSearch(DEFAULT_FILTERS, numbers)}&screen=${encodeURIComponent(scope.key)}`;
  const list = numbers ?? (scope.kind === "issue" ? [scope.number] : scope.numbers);
  return exportSearch(ANY_STATUS, list);
}

/** `GET /api/p/<slug>/send` for the dialog's preview and Copy text. */
export function sendApiPath(slug: string, scope: SendScope, template: SendTemplateId, onlyNew: boolean, groupByFeature = false, venn = ""): string {
  return `/api/p/${slug}/send${scopeSearch(scope)}&template=${template}&onlyNew=${onlyNew}${groupByFeature ? "&groupByFeature=true" : ""}${venn}`;
}

/**
 * The issues a link should name: the exact list when the scope is a selection or only-new is on (so the link
 * keeps meaning the same issues), else none (the filters say it). Lists over the API limit fall back to the filters.
 */
export function linkNumbers(scope: SendScope, onlyNew: boolean, numbers: readonly number[]): number[] | undefined {
  if ((scope.kind === "filters" || scope.kind === "screen") && !onlyNew) return undefined;
  if (numbers.length === 0 || numbers.length > LIMITS.numbersPerRequest) return undefined;
  return [...numbers];
}

/** B19: Fix with Venn proposal → Download for several issues: `tasks.md` + the cards; `venn` = `vennSearch(options)`. */
export function vennZipPath(slug: string, numbers: readonly number[], venn = ""): string {
  return `/api/p/${slug}/venn.zip${exportSearch(ANY_STATUS, numbers)}${venn}`;
}

/** "Copy link": the filtered data-only export URL for the template's data (report and tasks → Markdown report; claude → the live link). */
export function sendLinkPath(slug: string, scope: SendScope, data: SendDataKind, onlyNew: boolean, numbers: readonly number[]): string {
  if (data === "features") return `/api/p/${slug}/features.md`;
  if (data === "claude") return `/p/${slug}/claude.md${scopeSearch(scope, linkNumbers(scope, onlyNew, numbers))}`;
  const file = data === "json" ? "export.json" : "export.md";
  return `/api/p/${slug}/${file}${scopeSearch(scope, linkNumbers(scope, onlyNew, numbers))}`;
}

/** Download csv / json: the data only, for exactly the issues in the preview. */
export function sendDownloadPath(slug: string, scope: SendScope, format: "csv" | "json", onlyNew: boolean, numbers: readonly number[]): string {
  return `/api/p/${slug}/export.${format}${scopeSearch(scope, linkNumbers(scope, onlyNew, numbers))}`;
}

/** Splits numbers into chunks the `/sends` API accepts. */
export function chunks<T>(list: readonly T[], size: number = LIMITS.numbersPerRequest): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
