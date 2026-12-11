import { renderActivity } from "./activity";
import { buildClaudeJson } from "./data-json";
import { estimateClaude, utf8Bytes, type ClaudeEstimate } from "./estimate";
import { planCards, planFiles } from "./files";
import { renderIssues } from "./issues-md";
import { renderTasks } from "@/lib/exports/tasks";
import { renderOverview } from "./overview";
import { renderReadme } from "./readme";
import type { ClaudeCard, ClaudeDataset, ClaudeFile } from "./types";

/** The text side of an Export for Claude (PACKAGE-FORMAT §5) and the live link: every file rendered from one dataset. Pure. */

export interface ClaudeBundle {
  cards: Map<number, ClaudeCard>;
  files: ClaudeFile[];
  /** README.md, overview.md, issues.md, tasks.md, activity.md, data.json — in ZIP order. */
  texts: Map<string, string>;
}

export function claudeBundle(c: ClaudeDataset): ClaudeBundle {
  const cards = planCards(c);
  const files = planFiles(c, cards);
  const overview = renderOverview(c);
  const issues = renderIssues(c, cards);
  // B17/B19: the same issues as data-only Fix with Venn proposal tasks (snag-tasks@8, no Task; duplicates left out like every handoff).
  const tasks = renderTasks({ ...c.data, issues: c.data.issues.filter((i) => i.duplicateOf === null) });
  const activity = renderActivity(c);
  const json = `${JSON.stringify(buildClaudeJson(c, cards, files))}\n`;
  const sizes = new Map([
    ["overview.md", utf8Bytes(overview)],
    ["issues.md", utf8Bytes(issues)],
    ["tasks.md", utf8Bytes(tasks)],
    ["activity.md", utf8Bytes(activity)],
    ["data.json", utf8Bytes(json)],
  ]);
  const readme = renderReadme(c, cards, files, sizes);
  return {
    cards,
    files,
    texts: new Map([
      ["README.md", readme],
      ["overview.md", overview],
      ["issues.md", issues],
      ["tasks.md", tasks],
      ["activity.md", activity],
      ["data.json", json],
    ]),
  };
}

export function bundleEstimate(c: ClaudeDataset, b: ClaudeBundle = claudeBundle(c)): ClaudeEstimate {
  let chars = 0;
  let bytes = 0;
  for (const t of b.texts.values()) {
    chars += t.length;
    bytes += utf8Bytes(t);
  }
  const screenFiles = b.files.filter((f) => f.kind === "screen");
  return estimateClaude({
    textChars: chars,
    textBytes: bytes,
    cards: b.files.filter((f) => f.kind === "card").length,
    screenFiles: screenFiles.length,
    screens: new Set(screenFiles.map((f) => f.screen)).size,
    issues: c.data.issues.length,
  });
}

/** `claude.md`: README + overview + compact issues + recent activity, `---` between them; card URLs, no screen images. */
export function renderLiveMarkdown(c: ClaudeDataset): string {
  const b = claudeBundle({ ...c, live: true });
  const parts = [b.texts.get("README.md")!, b.texts.get("overview.md")!, b.texts.get("issues.md")!, b.texts.get("activity.md")!];
  return parts.map((p) => p.trimEnd()).join("\n\n---\n\n") + "\n";
}

/** `snagboard-<project>-<yyyymmdd-hhmm>.zip` (UTC). */
export function claudeZipName(projectName: string, at: Date, suffix?: string): string {
  const kebab =
    projectName
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "project";
  const iso = at.toISOString();
  return `snagboard-${kebab}${suffix ? `-${suffix}` : ""}-${iso.slice(0, 10).replace(/-/g, "")}-${iso.slice(11, 16).replace(":", "")}.zip`;
}
