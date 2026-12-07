import type { DashboardFilters } from "@/lib/dashboard/filters";

/**
 * Query string that applies the dashboard's filters to an export (SPEC §9: platform, status, severity, type, category,
 * round, source, hasJira, assignee, feature, numbers). Suggestions are never exported, so that status falls back to open.
 */
export function exportSearch(f: DashboardFilters, numbers?: readonly number[]): string {
  const p = new URLSearchParams();
  if (f.platform) p.set("platform", f.platform);
  p.set("status", f.status === "suggested" ? "open" : f.status === "all" ? "all" : f.status);
  if (f.severity) p.set("severity", f.severity);
  if (f.type) p.set("type", f.type);
  if (f.category) p.set("category", f.category);
  if (f.round) p.set("round", String(f.round));
  if (f.source) p.set("source", f.source);
  if (f.hasJira !== null) p.set("hasJira", String(f.hasJira));
  if (f.assignee) p.set("assignee", f.assignee);
  if (f.feature) p.set("feature", f.feature);
  if (numbers && numbers.length > 0) p.set("numbers", numbers.join(","));
  return `?${p.toString()}`;
}

export interface ExportLink {
  id: "report" | "csv" | "json" | "brief";
  label: string;
  hint: string;
  path: string;
  filename: string;
}

export function exportLinks(slug: string, f: DashboardFilters): ExportLink[] {
  const q = exportSearch(f);
  return [
    { id: "report", label: "Markdown report", hint: "For people, and for Cursor or Claude to make Jira tickets", path: `/api/p/${slug}/export.md${q}`, filename: `snag-report-${slug}.md` },
    { id: "csv", label: "Jira CSV", hint: "Import it with Jira's CSV importer", path: `/api/p/${slug}/export.csv${q}`, filename: `snag-issues-${slug}.csv` },
    { id: "json", label: "JSON export", hint: "Everything, for scripts", path: `/api/p/${slug}/export.json${q}`, filename: `snag-export-${slug}.json` },
    { id: "brief", label: "AI brief", hint: "Screens, links and issues as plain Markdown", path: `/p/${slug}/brief.md${q}`, filename: `snag-brief-${slug}.md` },
  ];
}
