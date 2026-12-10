import { ISSUE_TYPE_LABEL, PLATFORM_LABEL } from "@shared/constants";
import { designNotesBlock, sharedComponentNotes, sharedNotesSection, sharedNotesUsed, type SharedNote } from "@shared/design-context";
import { elementMarkdown } from "@shared/element";
import { cropUrl, elementOrName, featureText, filterText, issueUrl, linkPlatform, projectUrl, snagId, STATUS_WORD, utcStamp, whereText } from "./format";
import type { ExportDataset, ExportIssue, ExportScreen } from "./types";

/**
 * Developer tasks (`snag-tasks@6`, SPEC §9.1 fix-in-cursor): one task per issue with screen, platform, element (path, node id, Figma
 * node link and spec "from Figma" when picked on the tree), type,
 * description, expected specs, the screen's design notes, Figma frame, crop image and issue link. Data only; the instructions are in the template.
 */

export const TASKS_FORMAT = "snag-tasks@6";

function platformLine(d: ExportDataset, i: ExportIssue): string {
  const open = i.platforms.filter((p) => (d.filter.platform ? p.platform === d.filter.platform : true));
  const list = open.length ? open : i.platforms;
  return list.map((p) => `${PLATFORM_LABEL[p.platform]} (${STATUS_WORD[p.status]})`).join(", ");
}

function task(d: ExportDataset, i: ExportIssue, screen: ExportScreen | undefined, n: number, shared: readonly SharedNote[]): string[] {
  const p = linkPlatform(d, i);
  const lines = [
    `## Task ${n} — ${snagId(i.number)} · ${i.severity} · ${screen?.displayName ?? "Unknown screen"} › ${i.elementName}`,
    `- **Screen:** ${screen ? `${screen.displayName}${screen.stateLabel ? ` (state: ${screen.stateLabel})` : ""} · step ${screen.step}` : "Unknown screen"}`,
    `- **Platform:** ${platformLine(d, i)}`,
    ...elementOrName(d, i, elementMarkdown),
    ...(i.type ? [`- **Type:** ${ISSUE_TYPE_LABEL[i.type]}`] : []),
    ...(i.feature ? [`- **Feature:** ${featureText(i.feature)}`] : []),
    `- **Where:** ${whereText(i)}`,
    `- **Expected (design specs):** ${i.expected ?? "— (see the Figma frame)"}`,
    ...(i.measured ? [`- **Measured:** ${i.measured}`] : []),
    ...designNotesBlock(screen?.designContext, { compact: true, shared }),
    "- **Problem:**",
    ...i.body.split(/\r?\n/).map((line) => (line.trim() === "" ? "  >" : `  > ${line}`)),
  ];
  if (screen) lines.push(`- **Figma frame:** ${screen.figmaLink}`);
  lines.push(`- **Crop image:** ${cropUrl(d, i.number, p)}`);
  lines.push(`- **Issue link:** ${issueUrl(d, i.screenKey, i.number, p)}`);
  if (i.assignee) lines.push(`- **Assignee:** ${i.assignee}`);
  const latest = i.replies[i.replies.length - 1];
  if (latest) lines.push(`- **Latest reply:** ${latest.body.replace(/\s+/g, " ").slice(0, 200)} — ${latest.authorName}`);
  return lines;
}

export function renderTasks(d: ExportDataset): string {
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  const out = [
    `# Developer tasks — ${d.project.name}`,
    `- Project: ${projectUrl(d)}`,
    `- Exported: ${utcStamp(d.exportedAt)} · Round ${d.project.currentRound} · Filter: ${filterText(d.filter)}`,
    `- Platforms: ${d.project.platforms.map((p) => PLATFORM_LABEL[p]).join(", ")}`,
    `- Tasks: ${d.issues.length}`,
    "",
    `<!-- ${TASKS_FORMAT} -->`,
    "",
  ];
  const shared = sharedComponentNotes(d.screens);
  out.push(...sharedNotesSection(sharedNotesUsed(shared, d.issues.map((i) => i.screenKey)), { compact: true }));
  if (d.issues.length === 0) out.push("No issues match this filter.", "");
  d.issues.forEach((i, n) => out.push(...task(d, i, screenByKey.get(i.screenKey), n + 1, shared), ""));
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}
