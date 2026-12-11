import { elementPlain } from "@shared/element";
import { ISSUE_TYPE_LABEL, PLATFORM_LABEL, SEVERITY_TO_JIRA_PRIORITY } from "@shared/constants";
import { isOnPlatform } from "@/lib/issues/platforms";
import { cropUrl, expectedLabel, featureLabel, featureText, issueTitle, issueUrl, jiraLabel, linkPlatform, platformsText, snagId, whereText } from "./format";
import type { ExportDataset, ExportIssue, ExportScreen } from "./types";

/** `export.csv` — Jira CSV import (SPEC §9). UTF-8 with BOM, RFC 4180 quoting, CRLF line ends. */

/**
 * Component = the issue type label (SPEC §9). Jira imports several labels from repeated "Labels" columns: `snag-<slug>-<n>`,
 * then `ios`, `android` (empty when not on it), then `feature-<key>` (empty without a feature).
 */
export const CSV_COLUMNS = [
  "Summary",
  "Description",
  "Priority",
  "Component",
  "Labels",
  "Labels",
  "Labels",
  "Labels",
  "Snag ID",
  "Platform",
  "Feature",
  "Screen",
  "Figma link",
  "Snag link",
  "Image link",
  "Proposal link",
] as const;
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
  const p = linkPlatform(d, i);
  const element = elementPlain(i.element, d.project.figmaFileKey, i.elementName);
  const lines = [...(element.length ? element : [`Element: ${i.elementName}`]), `Platforms: ${platformsText(i)}`, `Where: ${whereText(i)}`];
  if (i.assignee) lines.push(`Assignee: ${i.assignee}`);
  if (i.feature) lines.push(`Feature: ${featureText(i.feature)}`);
  if (i.expected) lines.push(`${expectedLabel(i)}: ${i.expected}`);
  if (i.measured) lines.push(`Measured: ${i.measured}`);
  lines.push(`Severity: ${i.severity} · Round created: ${i.roundCreated}`, "", i.body.trim(), "", `Snagboard: ${issueUrl(d, i.screenKey, i.number, p)}`);
  if (screen) lines.push(`Figma: ${screen.figmaLink}`);
  lines.push(`Image: ${cropUrl(d, i.number, p)}`);
  return lines.join("\n");
}

export function renderCsv(d: ExportDataset): string {
  const screenByKey = new Map(d.screens.map((s) => [s.key, s]));
  // One Jira ticket per real problem: duplicates are left out (SPEC §9).
  const rows = d.issues.filter((i) => i.duplicateOf === null).map((i) => {
    const screen = screenByKey.get(i.screenKey);
    const p = linkPlatform(d, i);
    return [
      summary(screen, i),
      description(d, i, screen),
      SEVERITY_TO_JIRA_PRIORITY[i.severity],
      i.type ? ISSUE_TYPE_LABEL[i.type] : "",
      jiraLabel(d.project.slug, i.number),
      isOnPlatform(i, "ios") ? "ios" : "",
      isOnPlatform(i, "android") ? "android" : "",
      i.feature ? featureLabel(i.feature.key) : "",
      snagId(i.number),
      i.platforms.map((x) => PLATFORM_LABEL[x.platform]).join(", "),
      i.feature?.name ?? "",
      screen ? `${screen.displayName}${screen.stateLabel ? ` (${screen.stateLabel})` : ""}` : "",
      screen?.figmaLink ?? "",
      issueUrl(d, i.screenKey, i.number, p),
      cropUrl(d, i.number, p),
      i.proposalUrl ?? "",
    ];
  });
  const lines = [CSV_COLUMNS as readonly string[], ...rows].map((r) => r.map(csvCell).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}
