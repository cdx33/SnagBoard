import type { Platform } from "@shared/constants";
import { compareLayout } from "@/lib/exports/compare";
import { snagId } from "@/lib/exports/format";
import type { ExportDataset, ExportIssue } from "@/lib/exports/types";
import { cardFileName, screenFileNames } from "./card-layout";
import { wantsCard } from "./options";
import type { ClaudeCard, ClaudeDataset, ClaudeFile } from "./types";

/** Which image files an Export for Claude has (SPEC §9.2): one card per issue, full screens on request. Pure. */

export const TEXT_FILES = ["README.md", "overview.md", "issues.md", "tasks.md", "activity.md", "data.json"] as const;

/** The platform a card shows: the scope's platform if the issue is on it, else the first where it is open, else its first. */
export function cardPlatform(d: Pick<ExportDataset, "filter">, i: Pick<ExportIssue, "platforms">): Platform | null {
  if (d.filter.platform && i.platforms.some((p) => p.platform === d.filter.platform)) return d.filter.platform;
  return (i.platforms.find((p) => p.status === "open") ?? i.platforms[0])?.platform ?? null;
}

export function cardUrl(d: Pick<ExportDataset, "appUrl" | "project">, n: number, p: Platform | null): string {
  const q = p && d.project.platforms.length > 1 ? `?platform=${p}` : "";
  return `${d.appUrl}/api/p/${d.project.slug}/issues/${n}/card.png${q}`;
}

export function planCards(c: Pick<ClaudeDataset, "data" | "options" | "live">): Map<number, ClaudeCard> {
  const out = new Map<number, ClaudeCard>();
  for (const i of c.data.issues) {
    const p = cardPlatform(c.data, i);
    const url = cardUrl(c.data, i.number, p);
    if (c.live) {
      out.set(i.number, { issue: i.number, platform: p, file: null, url, none: null });
      continue;
    }
    const want = wantsCard(c.options, i.severity);
    out.set(i.number, {
      issue: i.number,
      platform: p,
      file: want ? cardFileName(i.number, c.options.layout) : null,
      url,
      none: want ? null : c.options.cards ? `compact: ${i.severity}` : "cards off",
    });
  }
  return out;
}

/** Full-screen files: screens with issues in scope, per platform that has one of them (only the scope's platform). */
export function planScreenFiles(c: Pick<ClaudeDataset, "data" | "options" | "live">): ClaudeFile[] {
  if (c.live || !c.options.screens || c.options.mode === "compact" || c.options.layout === "flat") return [];
  const d = c.data;
  const files: ClaudeFile[] = [];
  for (const s of d.screens) {
    const mine = d.issues.filter((i) => i.screenKey === s.key);
    if (mine.length === 0) continue;
    for (const p of d.project.platforms) {
      if (d.filter.platform && d.filter.platform !== p) continue;
      if (!mine.some((i) => i.platforms.some((x) => x.platform === p))) continue;
      const { tileCount } = compareLayout({ w: s.imageW, h: s.imageH }, s.buildShots[p]);
      screenFileNames(s.key, p, tileCount).forEach((path, n) => files.push({ path, kind: "screen", screen: s.key, platform: p, tile: n + 1 }));
    }
  }
  return files;
}

/** Every file of the ZIP in writing order: text first, then cards, then screens. Each path once. */
export function planFiles(c: Pick<ClaudeDataset, "data" | "options" | "live">, cards = planCards(c)): ClaudeFile[] {
  const files: ClaudeFile[] = TEXT_FILES.map((path) => ({ path, kind: "text" as const }));
  for (const card of cards.values()) if (card.file) files.push({ path: card.file, kind: "card", issue: card.issue, ...(card.platform ? { platform: card.platform } : {}) });
  files.push(...planScreenFiles(c));
  const seen = new Set<string>();
  return files.filter((f) => (seen.has(f.path) ? false : (seen.add(f.path), true)));
}

/** "SNAG-12" → its card line value. */
export function cardText(card: ClaudeCard | undefined, live: boolean): string {
  if (!card) return "none";
  if (live) return card.url;
  return card.file ?? `none (${card.none ?? "cards off"})`;
}

export { snagId };
