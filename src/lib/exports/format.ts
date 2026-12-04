import { SEVERITIES, type IssueStatus } from "@shared/constants";
import { firstLine } from "@/lib/issues/rules";
import type { ExportDataset, ExportFilter, ExportIssue, ExportScreen } from "./types";

/** Small text helpers shared by the Markdown, CSV and brief renderers. */

export const snagId = (n: number) => `SNAG-${n}`;
export const jiraLabel = (slug: string, n: number) => `snag-${slug}-${n}`;

export const projectUrl = (d: Pick<ExportDataset, "appUrl" | "project">) => `${d.appUrl}/p/${d.project.slug}`;
export const stepUrl = (d: Pick<ExportDataset, "appUrl" | "project">, screenKey: string) => `${projectUrl(d)}/s/${screenKey}`;
export const issueUrl = (d: Pick<ExportDataset, "appUrl" | "project">, screenKey: string, n: number) => `${stepUrl(d, screenKey)}?issue=${n}`;
export const cropUrl = (d: Pick<ExportDataset, "appUrl" | "project">, n: number) => `${d.appUrl}/api/p/${d.project.slug}/issues/${n}/crop.png`;
export const compareUrl = (d: Pick<ExportDataset, "appUrl" | "project">, screenKey: string, tile: number) =>
  `${d.appUrl}/api/p/${d.project.slug}/s/${screenKey}/compare.png?tile=${tile}`;

/** `2026-12-03 14:20 UTC` */
export function utcStamp(d: Date): string {
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

/** "design pin at 41% / 12%", "build shot box at 5% / 14% (40% × 3%)". */
export function whereText(i: Pick<ExportIssue, "target" | "shape" | "x" | "y" | "w" | "h">): string {
  const on = i.target === "design" ? "design" : "build shot";
  const at = `${pct(i.x)} / ${pct(i.y)}`;
  if (i.shape === "box" && i.w !== null && i.h !== null) return `${on} box at ${at} (${pct(i.w)} × ${pct(i.h)})`;
  return `${on} pin at ${at}`;
}

/** `PDP - DEFAULT › Price — wrong colour`, the body part capped at 80 characters. */
export function issueTitle(screen: Pick<ExportScreen, "displayName"> | undefined, i: Pick<ExportIssue, "elementName" | "body">): string {
  return `${screen?.displayName ?? "Unknown screen"} › ${i.elementName} — ${firstLine(i.body, 80)}`;
}

const STATUS_WORD: Record<IssueStatus, string> = { suggested: "suggested", open: "open", resolved: "resolved", wont_fix: "won't fix" };
const STATUS_ORDER: IssueStatus[] = ["open", "resolved", "wont_fix", "suggested"];

/** "31 open (P1 4 · P2 19 · P3 8)"; several statuses: "31 open · 5 resolved (P1 …)". */
export function countsLine(list: readonly Pick<ExportIssue, "status" | "severity">[]): string {
  const parts = STATUS_ORDER.map((s) => [s, list.filter((i) => i.status === s).length] as const)
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${n} ${STATUS_WORD[s]}`);
  if (parts.length === 0) return "0 issues";
  const sev = SEVERITIES.map((s) => `${s} ${list.filter((i) => i.severity === s).length}`).join(" · ");
  return `${parts.join(" · ")} (${sev})`;
}

/** "status=open · severity=P1,P2" — only what is set; status is always shown. */
export function filterText(f: ExportFilter): string {
  const parts = [`status=${f.status.length ? f.status.join(",") : "none"}`];
  if (f.severity?.length) parts.push(`severity=${f.severity.join(",")}`);
  if (f.category) parts.push(`category=${f.category}`);
  if (f.round) parts.push(`round=${f.round}`);
  if (f.source) parts.push(`source=${f.source}`);
  if (f.hasJira !== null) parts.push(`hasJira=${f.hasJira}`);
  return parts.join(" · ");
}

/** Issues grouped by category (in category order), each group in screen order — the report's layout. */
export function groupByCategory(d: Pick<ExportDataset, "categories" | "screens" | "issues">) {
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  return d.categories
    .map((c) => ({
      category: c,
      issues: d.issues.filter((i) => screenByKey.get(i.screenKey)?.categoryKey === c.key),
    }))
    .filter((g) => g.issues.length > 0);
}

/** Stable export order (SPEC §9): category order, screen position, issue number. */
export function sortExportIssues<T extends Pick<ExportIssue, "screenKey" | "number">>(
  list: readonly T[],
  screens: readonly Pick<ExportScreen, "key" | "step" | "categoryKey">[],
  categories: readonly { key: string }[],
): T[] {
  const screenByKey = new Map(screens.map((s) => [s.key, s]));
  const categoryOrder = new Map(categories.map((c, i) => [c.key, i]));
  const rank = (i: T) => categoryOrder.get(screenByKey.get(i.screenKey)?.categoryKey ?? "") ?? Number.MAX_SAFE_INTEGER;
  return [...list].sort((a, b) => rank(a) - rank(b) || (screenByKey.get(a.screenKey)?.step ?? 0) - (screenByKey.get(b.screenKey)?.step ?? 0) || a.number - b.number);
}
