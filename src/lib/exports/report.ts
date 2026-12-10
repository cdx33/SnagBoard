import { ISSUE_TYPE_LABEL, PLATFORM_LABEL } from "@shared/constants";
import { firstLine } from "@/lib/issues/rules";
import {
  featureText,
  countsLine,
  cropUrl,
  filteredStatus,
  filterText,
  groupByCategory,
  issueTitle,
  issueUrl,
  linkPlatform,
  platformsText,
  projectUrl,
  snagId,
  utcStamp,
  whereText,
} from "./format";
import type { ExportDataset, ExportIssue, ExportScreen } from "./types";

/** `export.md` — the "snag-report@6" format of docs/PACKAGE-FORMAT.md §2. Stable ordering; absolute URLs. */

export const REPORT_FORMAT = "snag-report@6";

function quote(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => (line.trim() === "" ? "  >" : `  > ${line}`))
    .join("\n");
}

function repliesLine(i: ExportIssue): string {
  const latest = i.replies[i.replies.length - 1];
  if (!latest) return "0";
  return `${i.replies.length} (latest: "${firstLine(latest.body, 80)}" — ${latest.authorName})`;
}

function issueBlock(d: ExportDataset, i: ExportIssue, screen: ExportScreen | undefined): string[] {
  const id = snagId(i.number);
  const p = linkPlatform(d, i);
  const lines = [
    `### ${id} · ${i.severity} · ${issueTitle(screen, i)}`,
    `- **Snag ID:** ${id}`,
    `- **Status:** ${i.status} · Round created: ${i.roundCreated}`,
    `- **Platforms:** ${platformsText(i)}`,
    `- **Screen:** ${screen ? `${screen.displayName}${screen.stateLabel ? ` (state: ${screen.stateLabel})` : ""} · step ${screen.step}` : "Unknown screen"}`,
    ...(i.assignee ? [`- **Assignee:** ${i.assignee}`] : []),
    `- **Element:** ${i.elementName}`,
    ...(i.type ? [`- **Type:** ${ISSUE_TYPE_LABEL[i.type]}`] : []),
    ...(i.feature ? [`- **Feature:** ${featureText(i.feature)}`] : []),
    `- **Where:** ${whereText(i)}`,
  ];
  if (i.expected) lines.push(`- **Expected (design specs):** ${i.expected}`);
  if (i.measured) lines.push(`- **Measured:** ${i.measured}`);
  lines.push("- **Description:**", quote(i.body));
  const links = [`[Open in Snagboard](${issueUrl(d, i.screenKey, i.number, p)})`];
  if (screen) links.push(`[Figma frame](${screen.figmaLink})`);
  links.push(`[Crop image](${cropUrl(d, i.number, p)})`);
  lines.push(`- **Links:** ${links.join(" · ")}`);
  if (i.duplicateOf !== null) lines.push(`- **Duplicate of:** ${snagId(i.duplicateOf)}`);
  if (i.duplicates.length > 0) lines.push(`- **Duplicates:** ${i.duplicates.map(snagId).join(", ")}`);
  lines.push(`- **Jira:** ${i.jiraKey ?? "—"}`);
  lines.push(`- **Replies:** ${repliesLine(i)}`);
  return lines;
}

export function renderReport(d: ExportDataset): string {
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  const out: string[] = [
    `# Snag report — ${d.project.name}`,
    `- Project: ${projectUrl(d)}`,
    `- Figma: ${d.project.figmaUrl}`,
    `- Exported: ${utcStamp(d.exportedAt)} · Round ${d.project.currentRound} · Filter: ${filterText(d.filter)}`,
    `- Platforms: ${d.project.platforms.map((p) => PLATFORM_LABEL[p]).join(", ")}`,
    `- Counts: ${countsLine(d.issues.map((i) => ({ ...i, status: filteredStatus(d, i) })))}`,
    "",
    `<!-- ${REPORT_FORMAT} -->`,
    "",
  ];
  const groups = groupByCategory(d);
  if (groups.length === 0) out.push("No issues match this filter.", "");
  for (const g of groups) {
    out.push(`## ${g.category.name}`, "");
    for (const i of g.issues) out.push(...issueBlock(d, i, screenByKey.get(i.screenKey)), "");
  }
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}
