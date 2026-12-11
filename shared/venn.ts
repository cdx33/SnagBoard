import { z } from "zod";
import { PLATFORMS, type IssueStatus, type Platform } from "./constants";

/**
 * B19 — Fix with Venn proposal (SPEC §9.1): the project's Venn store setting, the task's platform choice and the
 * write-back of proposal links (`SNAG-n → proposal <url>`, Paste from Claude). Shared by the app and its tests.
 */

/** A Venn store key, e.g. `sculpted-uat`: lowercase letters, digits, `-`, `_`; 2–64 characters. */
export const STORE_KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{1,63}$/;
export const COMPARE_STORES_MAX = 10;
export const PROPOSAL_URL_MAX = 500;

export const storeKeySchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(STORE_KEY_PATTERN, "Store key: lowercase letters, digits, - and _ (e.g. sculpted-uat).");

export const compareStoresSchema = z
  .array(storeKeySchema)
  .max(COMPARE_STORES_MAX, `At most ${COMPARE_STORES_MAX} comparison stores.`)
  .transform((list) => [...new Set(list)]);

/** "a, b\nc" → ["a", "b", "c"] (not validated). */
export function splitStoreList(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export const proposalUrlSchema = z
  .string()
  .trim()
  .max(PROPOSAL_URL_MAX, `The link can be at most ${PROPOSAL_URL_MAX} characters.`)
  .refine(isHttpsUrl, "Use the proposal's https review link.");

export function isHttpsUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.hostname.includes(".");
  } catch {
    return false;
  }
}

// ---------- platform choice (SPEC §9.1 dialog) ----------

/** A single task's platform: one platform or both. A batch adds `auto` = each issue's open platforms. */
export type VennPlatform = Platform | "both";
export type VennPlatformChoice = VennPlatform | "auto";
export const VENN_PLATFORM_CHOICES = ["auto", "ios", "android", "both"] as const satisfies readonly VennPlatformChoice[];

export function parseVennPlatform(value: string | null | undefined): VennPlatformChoice {
  return (VENN_PLATFORM_CHOICES as readonly string[]).includes(value ?? "") ? (value as VennPlatformChoice) : "auto";
}

/** Platforms of a choice ("both" = both, in UI order). */
export function platformsOf(choice: VennPlatform): Platform[] {
  return choice === "both" ? [...PLATFORMS] : [choice];
}

/** One or two platforms → the choice ("both" when both). */
export function choiceOf(platforms: readonly Platform[]): VennPlatform {
  if (platforms.length === 1) return platforms[0]!;
  return "both";
}

/**
 * The platform an issue's task is about by default (SPEC §9.1): opened from the step view = the platform shown there
 * (when the issue is on it); else the platform(s) where it is still open; none open = all its platforms. Limited to the
 * project's platforms.
 */
export function initialPlatform(
  issue: { platforms: readonly { platform: Platform; status: IssueStatus }[] },
  projectPlatforms: readonly Platform[],
  shown?: Platform | null,
): VennPlatform {
  const on = issue.platforms.filter((p) => projectPlatforms.includes(p.platform));
  const list = on.length ? on : issue.platforms;
  if (shown && list.some((p) => p.platform === shown)) return shown;
  const open = list.filter((p) => p.status === "open");
  const pick = (open.length ? open : list).map((p) => p.platform);
  return pick.length ? choiceOf(pick) : (projectPlatforms[0] ?? "ios");
}

// ---------- write-back: SNAG-n → proposal <url> ----------

export interface ProposalLink {
  number: number;
  url: string;
}

export interface ParsedProposalLinks {
  /** One per issue number (a later line wins), ascending. */
  links: ProposalLink[];
  /** Write-back lines that could not be used, with a reason. */
  errors: { line: string; message: string }[];
  /** Other non-empty lines of the paste (Claude's prose), ignored. */
  ignored: number;
}

/** `SNAG-12 → proposal https://…`, `#12, SNAG-14 -> proposal: https://…`, `12: proposal <https://…>` (bullets / bold ok). */
const LINE =
  /^[\s>*\-•]*\**\s*((?:(?:#|SNAG-)?\d{1,9}\s*(?:,|&|and)\s*)*(?:#|SNAG-)?\d{1,9})\s*\**\s*(?:→|->|=>|:|–|—|-)\s*\**\s*proposal\b\**\s*:?\s*<?(\[[^\]]*\]\(\S+?\)|\S+?)>?[\s.)]*$/i;
const NUMBERS = /(?:#|SNAG-)?(\d{1,9})/gi;

/** Finds the write-back lines anywhere in a pasted answer (SPEC §9 Paste from Claude). Not a line → counted as ignored. */
export function parseProposalLinks(text: string): ParsedProposalLinks {
  const byNumber = new Map<number, string>();
  const errors: ParsedProposalLinks["errors"] = [];
  let ignored = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "" || /^```/.test(line)) continue;
    const m = LINE.exec(line);
    if (!m) {
      ignored++;
      continue;
    }
    // Markdown link `[title](url)` → the url.
    const md = /^\[[^\]]*\]\((\S+?)\)$/.exec(m[2]!);
    const url = (md ? md[1]! : m[2]!).replace(/[)>.,;]+$/, "");
    const check = proposalUrlSchema.safeParse(url);
    if (!check.success) {
      errors.push({ line, message: check.error.issues[0]?.message ?? "Use the proposal's https review link." });
      continue;
    }
    for (const n of m[1]!.matchAll(NUMBERS)) byNumber.set(Number(n[1]), check.data);
  }
  const links = [...byNumber.entries()].map(([number, url]) => ({ number, url })).sort((a, b) => a.number - b.number);
  return { links, errors, ignored };
}

/** True when a paste holds at least one write-back line (Paste from Claude format detection). */
export function looksLikeProposalLinks(text: string): boolean {
  return text.split(/\r?\n/).some((l) => LINE.test(l.trim()));
}
