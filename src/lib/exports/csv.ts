import { SEVERITY_TO_JIRA_PRIORITY } from "@shared/constants";
import { cropUrl, issueTitle, issueUrl, jiraLabel, snagId, whereText } from "./format";
import type { ExportDataset, ExportIssue, ExportScreen } from "./types";

/** `export.csv` — Jira CSV import (SPEC §9). UTF-8 with BOM, RFC 4180 quoting, CRLF line ends. */

export const CSV_COLUMNS = ["Summary", "Description", "Priority", "Labels", "Snag ID", "Screen", "Figma link", "Snag link", "Image link"] as const;
const SUMMARY_MAX = 255; // Jira's limit

/** Quote when needed; a leading = + - @ would be run as a formula by a spreadsheet, so it gets a `'`. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function summary(screen: ExportScreen | undefined, i: ExportIssue): string {
  const text = issueTitle(screen, i);
  return text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX - 1)}…` : text;
}

/** Plain text (Jira's CSV importer keeps it as written). Starts with a fixed label, never with user text. */
function description(d: ExportDataset, i: ExportIssue, screen: ExportScreen | undefined): string {
  const lines = [`Element: ${i.elementName}`, `Where: ${whereText(i)}`];
  if (i.expected) lines.push(`Expected (design specs): ${i.expected}`);
  lines.push(`Severity: ${i.severity} · Round created: ${i.roundCreated}`, "", i.body.trim(), "", `Snagboard: ${issueUrl(d, i.screenKey, i.number)}`);
  if (screen) lines.push(`Figma: ${screen.figmaLink}`);
  lines.push(`Image: ${cropUrl(d, i.number)}`);
  return lines.join("\n");
}

export function renderCsv(d: ExportDataset): string {
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  const rows = d.issues.map((i) => {
    const screen = screenByKey.get(i.screenKey);
    return [
      summary(screen, i),
      description(d, i, screen),
      SEVERITY_TO_JIRA_PRIORITY[i.severity],
      jiraLabel(d.project.slug, i.number),
      snagId(i.number),
      screen ? `${screen.displayName}${screen.stateLabel ? ` (${screen.stateLabel})` : ""}` : "",
      screen?.figmaLink ?? "",
      issueUrl(d, i.screenKey, i.number),
      cropUrl(d, i.number),
    ];
  });
  const lines = [CSV_COLUMNS as readonly string[], ...rows].map((r) => r.map(csvCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}
