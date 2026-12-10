import type { IssueElement } from "@shared/element";
import { PLATFORM_LABEL, SEVERITIES, type IssueStatus, type Platform } from "@shared/constants";
import { statusOn } from "@/lib/issues/platforms";
import { firstLine } from "@/lib/issues/rules";
import type { ExportDataset, ExportFeatureRef, ExportFilter, ExportIssue, ExportScreen } from "./types";

/** Small text helpers shared by the Markdown, CSV and brief renderers. */

export const snagId = (n: number) => `SNAG-${n}`;
export const jiraLabel = (slug: string, n: number) => `snag-${slug}-${n}`;

export const projectUrl = (d: Pick<ExportDataset, "appUrl" | "project">) => `${d.appUrl}/p/${d.project.slug}`;
export const stepUrl = (d: Pick<ExportDataset, "appUrl" | "project">, screenKey: string) => `${projectUrl(d)}/s/${screenKey}`;
type Base = Pick<ExportDataset, "appUrl" | "project">;
/** `platform` is added only when the project checks more than one. */
const withPlatform = (d: Base, p: Platform | null | undefined, sep: "?" | "&") =>
  p && d.project.platforms.length > 1 ? `${sep}platform=${p}` : "";
export const issueUrl = (d: Base, screenKey: string, n: number, p?: Platform | null) =>
  `${stepUrl(d, screenKey)}?issue=${n}${withPlatform(d, p, "&")}`;
export const cropUrl = (d: Base, n: number, p?: Platform | null) => `${d.appUrl}/api/p/${d.project.slug}/issues/${n}/crop.png${withPlatform(d, p, "?")}`;
export const compareUrl = (d: Base, screenKey: string, tile: number, p?: Platform | null) =>
  `${d.appUrl}/api/p/${d.project.slug}/s/${screenKey}/compare.png?tile=${tile}${withPlatform(d, p, "&")}`;

/** The platform an issue's links point at: the filter's platform if the issue is on it, else its first one. */
export function linkPlatform(d: Pick<ExportDataset, "filter">, i: Pick<ExportIssue, "platforms">): Platform | null {
  if (d.filter.platform && i.platforms.some((p) => p.platform === d.filter.platform)) return d.filter.platform;
  return i.platforms[0]?.platform ?? null;
}

/** "iOS open · Android resolved" (+ ", last confirmed in round 2" per platform when set). */
export function platformsText(i: Pick<ExportIssue, "platforms">): string {
  return i.platforms
    .map((p) => `${PLATFORM_LABEL[p.platform]} ${STATUS_WORD[p.status]}${p.lastConfirmedRound ? ` (last confirmed: round ${p.lastConfirmedRound})` : ""}`)
    .join(" · ");
}

/** The issue's status as the filter sees it: that platform's status when a platform filter is set. */
export function filteredStatus(d: Pick<ExportDataset, "filter">, i: Pick<ExportIssue, "status" | "platforms">): IssueStatus {
  return (d.filter.platform ? statusOn(i, d.filter.platform) : null) ?? i.status;
}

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

export const STATUS_WORD: Record<IssueStatus, string> = { suggested: "suggested", open: "open", resolved: "resolved", wont_fix: "won't fix" };
const STATUS_ORDER: IssueStatus[] = ["open", "resolved", "wont_fix", "suggested"];

/** "31 open (P1 4 · P2 19 · P3 8)"; several statuses: "31 open · 5 resolved (P1 …)". */
export function countsLine(all: readonly Pick<ExportIssue, "status" | "severity" | "duplicateOf">[]): string {
  const list = all.filter((i) => i.duplicateOf === null); // SPEC §5: duplicates don't count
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
  if (f.type?.length) parts.push(`type=${f.type.join(",")}`);
  if (f.category) parts.push(`category=${f.category}`);
  if (f.round) parts.push(`round=${f.round}`);
  if (f.source) parts.push(`source=${f.source}`);
  if (f.hasJira !== null) parts.push(`hasJira=${f.hasJira}`);
  if (f.platform) parts.push(`platform=${f.platform}`);
  if (f.assignee) parts.push(`assignee=${f.assignee}`);
  if (f.feature?.length) parts.push(`feature=${f.feature.join(",")}`);
  if (f.numbers?.length) parts.push(`numbers=${f.numbers.join(",")}`);
  return parts.join(" · ");
}

/** Jira label of a feature (SPEC §9): `feature-<key>`. */
export const featureLabel = (key: string) => `feature-${key}`;

/** "GWP (feature) · label feature-gwp" — the Feature line of the report and tasks (PACKAGE-FORMAT §2). */
export function featureText(f: ExportFeatureRef): string {
  return `${f.name} (${f.kind}) · label ${featureLabel(f.key)}`;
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

/** The Element bullets: the picked node's path, node id, Figma node link and spec (B16), else the typed name. */
export function elementOrName(
  d: Pick<ExportDataset, "project">,
  i: Pick<ExportIssue, "element" | "elementName">,
  render: (e: IssueElement | null | undefined, fileKey: string | null, typed?: string) => string[],
): string[] {
  const lines = render(i.element, d.project.figmaFileKey, i.elementName);
  return lines.length ? lines : [`- **Element:** ${i.elementName}`];
}

/** B17 (SPEC §9): "Expected (from Figma)" when a person attached it, "Expected (unconfirmed)" for auto data. */
export function expectedLabel(i: Pick<ExportIssue, "expectedConfirmed">): string {
  return i.expectedConfirmed ? "Expected (from Figma)" : "Expected (unconfirmed)";
}

/** B17 (SPEC §6.3 / §9): the "Hidden duplicate screens" section of export.md, overview.md and the hub index ([] when none). */
export function hiddenScreensSection(d: Pick<ExportDataset, "appUrl" | "project" | "hiddenScreens">, heading = "##"): string[] {
  const list = d.hiddenScreens ?? [];
  if (list.length === 0) return [];
  return [
    `${heading} Hidden duplicate screens`,
    "",
    "Left out of every number and list here; their issues are not included.",
    "",
    ...list.map(
      (h) =>
        `- ${h.displayName}${h.stateLabel ? ` (state: ${h.stateLabel})` : ""} → duplicate of ${h.duplicateOfName} · ${stepUrl(d, h.key)}${h.note ? ` · Note: ${firstLine(h.note, 120)}` : ""}`,
    ),
    "",
  ];
}
