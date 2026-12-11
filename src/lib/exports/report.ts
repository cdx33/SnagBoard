import { ISSUE_TYPE_LABEL, PLATFORM_LABEL } from "@shared/constants";
import { designNotesBlock, sharedComponentNotes, sharedNotesSection, sharedNotesUsed, type SharedNote } from "@shared/design-context";
import { elementMarkdown } from "@shared/element";
import { firstLine } from "@/lib/issues/rules";
import {
  hiddenScreensSection,
  elementOrName,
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
  expectedLabel,
} from "./format";
import type { ExportDataset, ExportIssue, ExportScreen } from "./types";

/** `export.md` — the "snag-report@10" format of docs/PACKAGE-FORMAT.md §2. Stable ordering; absolute URLs. */

export const REPORT_FORMAT = "snag-report@10";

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

/** `notesAt` = the first issue of this screen in the report that carries its design notes (null = this one). */
function issueBlock(d: ExportDataset, i: ExportIssue, screen: ExportScreen | undefined, notesAt: number | null, shared: readonly SharedNote[]): string[] {
  const id = snagId(i.number);
  const p = linkPlatform(d, i);
  const lines = [
    `### ${id} · ${i.severity} · ${issueTitle(screen, i)}`,
    `- **Snag ID:** ${id}`,
    `- **Status:** ${i.status} · Round created: ${i.roundCreated}`,
    `- **Platforms:** ${platformsText(i)}`,
    `- **Screen:** ${screen ? `${screen.displayName}${screen.stateLabel ? ` (state: ${screen.stateLabel})` : ""} · step ${screen.step}` : "Unknown screen"}`,
    ...(i.assignee ? [`- **Assignee:** ${i.assignee}`] : []),
    ...elementOrName(d, i, elementMarkdown),
    ...(i.type ? [`- **Type:** ${ISSUE_TYPE_LABEL[i.type]}`] : []),
    ...(i.feature ? [`- **Feature:** ${featureText(i.feature)}`] : []),
    `- **Where:** ${whereText(i)}`,
  ];
  if (i.expected) lines.push(`- **${expectedLabel(i)}:** ${i.expected}`);
  if (i.measured) lines.push(`- **Measured:** ${i.measured}`);
  if (screen?.designContext?.items.length) {
    lines.push(...(notesAt === null ? designNotesBlock(screen.designContext, { compact: true, shared }) : [`- **Design notes:** see ${snagId(notesAt)}`]));
  }
  lines.push("- **Description:**", quote(i.body));
  const links = [`[Open in Snagboard](${issueUrl(d, i.screenKey, i.number, p)})`];
  if (screen) links.push(`[Figma frame](${screen.figmaLink})`);
  links.push(`[Crop image](${cropUrl(d, i.number, p)})`);
  lines.push(`- **Links:** ${links.join(" · ")}`);
  if (i.duplicateOf !== null) lines.push(`- **Duplicate of:** ${snagId(i.duplicateOf)}`);
  if (i.duplicates.length > 0) lines.push(`- **Duplicates:** ${i.duplicates.map(snagId).join(", ")}`);
  lines.push(`- **Jira:** ${i.jiraKey ?? "—"}`);
  if (i.proposalUrl) lines.push(`- **Proposal:** ${i.proposalUrl}`);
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
  out.push(...hiddenScreensSection(d));
  const shared = sharedComponentNotes(d.screens);
  out.push(...sharedNotesSection(sharedNotesUsed(shared, d.issues.map((i) => i.screenKey)), { compact: true }));
  const groups = groupByCategory(d);
  if (groups.length === 0) out.push("No issues match this filter.", "");
  const notesShown = new Map<string, number>();
  for (const g of groups) {
    out.push(`## ${g.category.name}`, "");
    for (const i of g.issues) {
      const first = notesShown.get(i.screenKey) ?? null;
      if (first === null) notesShown.set(i.screenKey, i.number);
      out.push(...issueBlock(d, i, screenByKey.get(i.screenKey), first, shared), "");
    }
  }
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}
