import { ISSUE_TYPES, ISSUE_TYPE_LABEL, PLATFORM_LABEL } from "@shared/constants";
import { FEATURE_KINDS, FEATURE_KIND_LABEL, FEATURE_STATUSES, FEATURE_STATUS_LABEL } from "@shared/features";
import { CLAUDE_EXPORT_FORMAT } from "@shared/claude-export-schema";
import { filterText, jiraLabel, projectUrl, utcStamp } from "@/lib/exports/format";
import { modeText } from "./issues-md";
import type { ClaudeCard, ClaudeDataset, ClaudeFile } from "./types";

/** README.md (PACKAGE-FORMAT §5): what this is, as-of, scope, files and the data dictionary. Data only — no instructions. */

const kb = (bytes: number) => (bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`);

export function dataDictionary(c: { data: Pick<ClaudeDataset["data"], "appUrl" | "project">; live: boolean; options?: Pick<ClaudeDataset["options"], "layout"> }): string[] {
  const d = c.data;
  const base = projectUrl(d);
  const flat = c.options?.layout === "flat";
  return [
    "## Data dictionary",
    "",
    "- **Issue**: a difference between the Figma design and the app build, pinned (point) or boxed (area) on a screen. ID `SNAG-<n>`, unique per project and never reused.",
    "- **Status per platform**: `open` · `resolved` · `won't fix` (and `suggested` = proposed, not yet accepted; suggested issues are not in this export). An issue can be open on iOS and resolved on Android.",
    "- **Overall status**: open while any platform is open; else resolved if any is resolved; else won't fix.",
    "- **Round**: one pass of checking a new build. *New this round* = created in the current round. *Persisting* = from an earlier round, re-checked \"still there\" this round. *Not re-checked yet* = from an earlier round, open, not re-checked this round. *Resolved this round* = resolved during the current round.",
    "- **Severity**: P1 = broken, or wrong content/function · P2 = visibly different from the design · P3 = polish.",
    `- **Type** (optional): ${ISSUE_TYPES.map((t) => ISSUE_TYPE_LABEL[t]).join(" · ")}.`,
    "- **Source**: `human` (made in the app) or `claude` (pasted from Claude as a suggestion, then accepted).",
    `- **Feature** (optional): a catalogue entry the issue belongs to. Kinds: ${FEATURE_KINDS.map((k) => FEATURE_KIND_LABEL[k]).join(" · ")}. Checklist status per platform: ${FEATURE_STATUSES.map((s) => FEATURE_STATUS_LABEL[s]).join(" · ")}. Jira label \`feature-<key>\`.`,
    "- **Duplicate**: an issue marked \"Duplicate of SNAG-n\". It keeps its own statuses but is not counted in any number; its original lists it under Duplicates.",
    "- **Where**: `design pin at 41% / 12%` = position relative to the design image (x / y); `build shot box at …` = on the app screenshot. Box sizes are width × height in %.",
    "- **Expected (from Figma)**: design values a person attached to the issue (text: font + colour; icon: size + colour + stroke; container: size, background, radius, padding/gap; image: size + radius). **Expected (unconfirmed)** = attached automatically before B17 and not confirmed yet: treat it as a hint.",
    "- **Element** (when picked on the design tree): the Figma node path (`Header › Actions › Close icon`), kind and size, node id and a Figma node link. **Element spec (from Figma)** = the node's exact design values (font, fill, stroke, radius, auto layout padding/gap, shadow); **Parent (from Figma)** = the parent's auto layout. `via alignment` = picked on an aligned build shot; `approximate` = picked on an unaligned one.",
    `- **Platforms**: ${d.project.platforms.map((p) => PLATFORM_LABEL[p]).join(", ")}. A *build shot* is an app screenshot for one platform; a *screen* is one Figma frame.`,
    `- **Jira**: key when a ticket exists. Label per issue \`${jiraLabel(d.project.slug, 12).replace("-12", "-<n>")}\`.`,
    `- **Issue card** (${c.live ? "the `card.png` URL on each issue's Card line" : flat ? "`SNAG-<n>.png`" : "`images/issues/SNAG-<n>.png`"}): left = design crop, right = the same region of the current build shot at the same scale, the pin/box drawn on both; caption = ID · severity · status per platform · screen › element, then the expected spec. "DESIGN ONLY" = no build shot on that platform yet.`,
    ...(c.live ? [] : ["- **Full screen** (`images/screens/<screen key>-<platform>[-<k>].png`, only when included): design | build side by side, numbered markers = issue numbers."]),
    `- **Links**: issue \`${base}/s/<screen key>?issue=<n>&platform=<ios|android>\` · card image \`${d.appUrl}/api/p/${d.project.slug}/issues/<n>/card.png?platform=<ios|android>\` · live link \`${base}/claude.md\`.`,
    `- **Changes back**: Snagboard → Paste from Claude reads a \`snag-changes@1\` JSON block: \`{"format": "snag-changes@1", "project": "${d.project.slug}", "note": "<one line>", "changes": [{"issue": 14, "set": {"duplicateOf": 12}}, {"issue": 21, "set": {"severity": "P1"}}]}\`. \`set\` fields: severity (P1–P3), type (or null), assignee (or null), duplicateOf (or null), jiraKey (or null), status (open · resolved · wont_fix, or {"ios": …, "android": …}). \`{"new": {…}}\` items are new suggestions (\`snag-suggestions@1\` items). A person previews every change before it is applied.`,
  ];
}

export function renderReadme(
  c: ClaudeDataset,
  cards: ReadonlyMap<number, ClaudeCard>,
  files: readonly ClaudeFile[],
  sizes: ReadonlyMap<string, number>,
): string {
  const d = c.data;
  const cardCount = [...cards.values()].filter((k) => k.file).length;
  const screenFiles = files.filter((f) => f.kind === "screen");
  const screens = new Set(screenFiles.map((f) => f.screen)).size;
  const out = [
    `# Snagboard export — ${d.project.name}`,
    "",
    `Snagboard is a design-vs-build snagging tool: each issue is a difference between the Figma design and the app. ${
      c.live
        ? "This page is a live, read-only snapshot of one project (refreshed every minute): numbers, open issues in short form with a card image URL each, and the last 7 days of activity."
        : "This ZIP is a read-only snapshot of one project: numbers, issues, activity and an image per issue."
    } It holds data only.`,
    "",
    `- **Project:** ${projectUrl(d)}`,
    `- **Figma:** ${d.project.figmaUrl}`,
    `- **As of:** ${utcStamp(d.exportedAt)}`,
    `- **Round:** ${d.project.currentRound}`,
    `- **Platforms:** ${d.project.platforms.map((p) => PLATFORM_LABEL[p]).join(", ")}`,
    `- **Scope:** ${filterText(d.filter)}`,
    `- **Mode:** ${modeText(c)}`,
    ...(c.note ? [`- **Note:** ${c.note}`] : []),
    c.live
      ? `- **Contents:** ${d.issues.length} issue${d.issues.length === 1 ? "" : "s"} · one card image URL per issue`
      : `- **Contents:** ${d.issues.length} issue${d.issues.length === 1 ? "" : "s"} · ${cardCount} issue card${cardCount === 1 ? "" : "s"} · ${screenFiles.length} full-screen file${screenFiles.length === 1 ? "" : "s"} (${screens} screen${screens === 1 ? "" : "s"})`,
    "",
    `<!-- ${CLAUDE_EXPORT_FORMAT} -->`,
    "",
    ...(c.live ? [] : filesSection(cardCount, screenFiles.length, sizes, c.options.layout === "flat")),
    ...dataDictionary(c),
  ];
  return `${out.join("\n")}\n`;
}

function filesSection(cardCount: number, screenFiles: number, sizes: ReadonlyMap<string, number>, flat: boolean): string[] {
  return [
    "## Files",
    "",
    "- `README.md` — this file",
    `- \`overview.md\` — project numbers (the dashboard's numbers, whole project)${sizes.has("overview.md") ? ` · ${kb(sizes.get("overview.md")!)}` : ""}`,
    `- \`issues.md\` — the issues in scope, by category and screen, with the card file under each issue${sizes.has("issues.md") ? ` · ${kb(sizes.get("issues.md")!)}` : ""}`,
    `- \`tasks.md\` — the same issues as developer tasks (\`snag-tasks@7\`, data only: Summary, Where, Reported, Expected, Measured, Acceptance criteria), grouped by screen then feature; duplicates left out${sizes.has("tasks.md") ? ` · ${kb(sizes.get("tasks.md")!)}` : ""}`,
    `- \`activity.md\` — what happened, newest first${sizes.has("activity.md") ? ` · ${kb(sizes.get("activity.md")!)}` : ""}`,
    `- \`data.json\` — everything above as JSON (\`${CLAUDE_EXPORT_FORMAT}\`)${sizes.has("data.json") ? ` · ${kb(sizes.get("data.json")!)}` : ""}`,
    flat ? `- \`SNAG-<n>.png\` — ${cardCount} issue card${cardCount === 1 ? "" : "s"}` : `- \`images/issues/\` — ${cardCount} issue card${cardCount === 1 ? "" : "s"}`,
    ...(screenFiles > 0 ? [`- \`images/screens/\` — ${screenFiles} full-screen file${screenFiles === 1 ? "" : "s"}`] : []),
    "",
  ];
}
