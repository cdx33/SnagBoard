import { PLATFORM_LABEL, type Platform } from "@shared/constants";
import { utcStamp } from "@/lib/exports/format";

/** Claude hub `snag-hub@1` (PACKAGE-FORMAT §7): header, JSON envelope, absolute URLs, paging. Pure. */

export const HUB_FORMAT = "snag-hub@1";
/** One page of issues.md / activity.md: ~8k tokens (tokens ≈ characters ÷ 4). */
export const HUB_PAGE_CHARS = 32_000;
/** index.md stays under ~10k tokens. */
export const HUB_INDEX_MAX_CHARS = 40_000;

export interface HubBase {
  appUrl: string;
  key: string;
  project: { name: string; slug: string; round: number; platforms: Platform[]; figmaUrl: string };
  asOf: Date;
}

export type HubPageId =
  | "index"
  | "overview"
  | "issues"
  | "issue"
  | "tasks"
  | "task"
  | "screen"
  | "notes"
  | "activity"
  | "features"
  | "rounds"
  | "guide/rules"
  | "guide/glossary"
  | "guide/formats"
  | "guide/catalogue"
  | "data";

export const hubRoot = (b: Pick<HubBase, "appUrl" | "key">) => `${b.appUrl}/c/${b.key}`;

/** Absolute URL of a hub page (`issues` → `…/c/<key>/issues.md?…`). Params with empty values are dropped. */
export function hubUrl(b: Pick<HubBase, "appUrl" | "key">, path: string, params?: Record<string, string | number | null | undefined>, ext: "md" | "json" = "md"): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) if (v !== null && v !== undefined && v !== "") q.set(k, String(v));
  const s = q.toString();
  return `${hubRoot(b)}/${path}.${ext}${s ? `?${s.replace(/%2C/g, ",")}` : ""}`;
}

export function hubHeader(b: HubBase, page: HubPageId, title: string, extra: string[] = []): string[] {
  return [
    `# ${title} — ${b.project.name}`,
    `Project: ${b.project.name} · Round ${b.project.round} · Platforms: ${b.project.platforms.map((p) => PLATFORM_LABEL[p]).join(", ")} · As of ${utcStamp(b.asOf)} · Format: ${HUB_FORMAT}`,
    ...extra,
    `<!-- ${HUB_FORMAT} page=${page} -->`,
    "",
  ];
}

export interface HubJson<T> {
  format: typeof HUB_FORMAT;
  page: HubPageId;
  project: { name: string; round: number; platforms: Platform[] };
  asOf: string;
  data: T;
}

export function hubJson<T>(b: HubBase, page: HubPageId, data: T): HubJson<T> {
  return { format: HUB_FORMAT, page, project: { name: b.project.name, round: b.project.round, platforms: b.project.platforms }, asOf: b.asOf.toISOString(), data };
}

/**
 * Greedy pages of at most `max` characters (a single longer block gets a page of its own). Blocks are kept whole.
 * Always at least one page.
 */
export function paginate(blocks: readonly string[], max: number = HUB_PAGE_CHARS): string[][] {
  const pages: string[][] = [[]];
  let size = 0;
  for (const block of blocks) {
    const len = block.length + 1;
    if (size + len > max && pages[pages.length - 1]!.length > 0) {
      pages.push([]);
      size = 0;
    }
    pages[pages.length - 1]!.push(block);
    size += len;
  }
  return pages;
}

/** "Page 2 of 3" footer with absolute previous / next URLs. */
export function pageFooter(page: number, pages: number, url: (page: number) => string): { lines: string[]; prev: string | null; next: string | null } {
  const prev = page > 1 ? url(page - 1) : null;
  const next = page < pages ? url(page + 1) : null;
  const lines = ["", `Page ${page} of ${pages}`];
  if (prev) lines.push(`Previous: ${prev}`);
  if (next) lines.push(`Next: ${next}`);
  return { lines, prev, next };
}

export const markdown = (lines: readonly string[]) => `${lines.join("\n").replace(/\n+$/, "")}\n`;

/**
 * Catalogue notes for Claude: values that look like secrets become `[redacted]` (keys, tokens, passwords, long
 * random strings, `key: value` pairs with a secret-sounding name).
 */
export function redactSecrets(text: string): string {
  return text
    .replace(/\b(api[ _-]?key|secret|token|password|passwd|pwd|client[ _-]?secret|access[ _-]?key|private[ _-]?key|auth)(\s*[:=]\s*)(\S+)/gi, "$1$2[redacted]")
    .replace(/\b(sk|pk|rk|ghp|gho|xox[abpr]|AKIA)[-_A-Za-z0-9]{12,}\b/g, "[redacted]")
    .replace(/\bBearer\s+[-._~+/A-Za-z0-9]+=*/g, "Bearer [redacted]")
    .replace(/\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{32,}\b/g, "[redacted]");
}
