import { elementLabel, elementMarkdown } from "@shared/element";
import { ISSUE_TYPE_LABEL, PLATFORM_LABEL } from "@shared/constants";
import { designNotesBlock, sharedComponentNotes, sharedNotesSection, sharedNotesUsed } from "@shared/design-context";
import { FEATURE_KIND_LABEL } from "@shared/features";
import { firstLine } from "@/lib/issues/rules";
import { elementOrName, expectedLabel, filterText, groupByCategory, issueUrl, linkPlatform, platformsText, snagId, STATUS_WORD, utcStamp, whereText } from "@/lib/exports/format";
import type { ExportIssue, ExportScreen } from "@/lib/exports/types";
import { cardText } from "./files";
import { CLAUDE_MODE_LABEL } from "./options";
import type { ClaudeCard, ClaudeDataset } from "./types";

/** issues.md (PACKAGE-FORMAT §5): category → screen → issue, the Card line right under each heading. Pure. */

export const ISSUES_FORMAT = "snag-claude-issues@1";
export const COMPACT_BODY_CHARS = 300;

function quote(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => (line.trim() === "" ? "  >" : `  > ${line}`))
    .join("\n");
}

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** "Changes since 2026-12-01 09:00 UTC" / "Full" … */
export function modeText(c: Pick<ClaudeDataset, "options" | "since" | "live">): string {
  if (c.live) return "Live link (Compact)";
  if ((c.options.mode === "since" || c.options.mode === "since_last") && c.since) return `Changes since ${c.since.label}`;
  return CLAUDE_MODE_LABEL[c.options.mode];
}

export function screenHeading(s: ExportScreen | undefined, key: string): string {
  if (!s) return `### Unknown screen · screen ${key}`;
  return `### ${s.displayName}${s.stateLabel ? ` (state: ${s.stateLabel})` : ""} · screen ${s.key} · step ${s.step}`;
}

export const issueHeading = (i: Pick<ExportIssue, "number" | "severity" | "elementName" | "body">) =>
  `#### ${snagId(i.number)} · ${i.severity} · ${i.elementName} — ${firstLine(i.body, 80)}`;

function latestReply(i: ExportIssue): string | null {
  const r = i.replies[i.replies.length - 1];
  if (!r) return null;
  return `"${firstLine(r.body, 120)}" — ${r.authorName} · ${i.replies.length} repl${i.replies.length === 1 ? "y" : "ies"}`;
}

export function fullBlock(c: Pick<ClaudeDataset, "data" | "live">, i: ExportIssue, card: ClaudeCard | undefined): string[] {
  const d = c.data;
  const lines = [
    issueHeading(i),
    `- **Card:** ${cardText(card, c.live)}`,
    `- **Status:** ${STATUS_WORD[i.status]} · Round created: ${i.roundCreated} · Source: ${i.source}`,
    `- **Platforms:** ${platformsText(i)}`,
    ...elementOrName(d, i, elementMarkdown),
  ];
  if (i.type) lines.push(`- **Type:** ${ISSUE_TYPE_LABEL[i.type]}`);
  if (i.feature) lines.push(`- **Feature:** ${i.feature.name} (${FEATURE_KIND_LABEL[i.feature.kind].toLowerCase()})`);
  lines.push(`- **Where:** ${whereText(i)}`);
  if (i.expected) lines.push(`- **${expectedLabel(i)}:** ${i.expected}`);
  if (i.measured) lines.push(`- **Measured:** ${i.measured}`);
  if (i.assignee) lines.push(`- **Assignee:** ${i.assignee}`);
  if (i.duplicateOf !== null) lines.push(`- **Duplicate of:** ${snagId(i.duplicateOf)}`);
  if (i.duplicates.length > 0) lines.push(`- **Duplicates:** ${i.duplicates.map(snagId).join(", ")}`);
  if (i.jiraKey) lines.push(`- **Jira:** ${i.jiraKey}`);
  if (i.proposalUrl) lines.push(`- **Proposal:** ${i.proposalUrl}`);
  lines.push("- **Description:**", quote(i.body));
  const reply = latestReply(i);
  if (reply) lines.push(`- **Latest reply:** ${reply}`);
  lines.push(`- **Link:** ${issueUrl(d, i.screenKey, i.number, linkPlatform(d, i))}`);
  return lines;
}

/** Compact: heading, Card, one facts line, the description cut to 300 characters. */
export function compactBlock(c: Pick<ClaudeDataset, "data" | "live">, i: ExportIssue, card: ClaudeCard | undefined): string[] {
  const facts = [
    i.platforms.map((p) => `${PLATFORM_LABEL[p.platform]} ${STATUS_WORD[p.status]}`).join(" · "),
    i.type ? ISSUE_TYPE_LABEL[i.type] : null,
    i.feature ? i.feature.name : null,
    i.element?.nodeId ? `Element: ${elementLabel(i.element)} · node ${i.element.nodeId}` : null,
    i.expected ? `${expectedLabel(i)}: ${i.expected}` : null,
    i.assignee ? `@${i.assignee}` : null,
    i.duplicateOf !== null ? `duplicate of ${snagId(i.duplicateOf)}` : null,
    i.duplicates.length > 0 ? `duplicates: ${i.duplicates.map(snagId).join(", ")}` : null,
    i.jiraKey ? `Jira ${i.jiraKey}` : null,
    i.proposalUrl ? `Proposal ${i.proposalUrl}` : null,
    i.replies.length > 0 ? `${i.replies.length} repl${i.replies.length === 1 ? "y" : "ies"}` : null,
  ].filter((v): v is string => Boolean(v));
  const lines = [issueHeading(i), `- **Card:** ${cardText(card, c.live)}`, `- ${facts.join(" · ")}`];
  if (c.live) lines.push(`- ${issueUrl(c.data, i.screenKey, i.number, linkPlatform(c.data, i))}`);
  lines.push(quote(cut(i.body.trim(), COMPACT_BODY_CHARS)));
  return lines;
}

export function renderIssues(
  c: Pick<ClaudeDataset, "data" | "options" | "since" | "live">,
  cards: ReadonlyMap<number, ClaudeCard>,
  opts: { heading?: boolean; compact?: boolean } = {},
): string {
  const d = c.data;
  const compact = opts.compact ?? (c.live || c.options.mode === "compact");
  const withCard = [...cards.values()].filter((k) => k.file !== null).length;
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  const out: string[] = [];
  if (opts.heading !== false) {
    out.push(
      `# Issues — ${d.project.name}`,
      `- As of: ${utcStamp(d.exportedAt)} · Round ${d.project.currentRound} · Scope: ${filterText(d.filter)} · Mode: ${modeText(c)}`,
      `- Issues: ${d.issues.length}${c.live ? " · Cards: one URL per issue" : ` · Cards: ${withCard}`}`,
      "",
      `<!-- ${ISSUES_FORMAT} -->`,
      "",
    );
  }
  const shared = sharedComponentNotes(d.screens);
  out.push(...sharedNotesSection(sharedNotesUsed(shared, d.issues.map((i) => i.screenKey)), { compact }));
  const groups = groupByCategory(d);
  if (groups.length === 0) out.push("No issues in this scope.", "");
  for (const g of groups) {
    out.push(`## ${g.category.name}`, "");
    let screen = "";
    for (const i of g.issues) {
      if (i.screenKey !== screen) {
        screen = i.screenKey;
        out.push(screenHeading(screenByKey.get(screen), screen), "");
        const notes = designNotesBlock(screenByKey.get(screen)?.designContext, { compact, place: true, shared });
        if (notes.length) out.push(...notes, "");
      }
      out.push(...(compact ? compactBlock(c, i, cards.get(i.number)) : fullBlock(c, i, cards.get(i.number))), "");
    }
  }
  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}
