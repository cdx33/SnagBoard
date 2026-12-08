/** Size and token estimate of an Export for Claude (SPEC §9.2, PACKAGE-FORMAT §5). Pure. */

export const CHARS_PER_TOKEN = 4;
export const TOKENS_PER_IMAGE = 1200;
/** Deflated text ÷ raw text, measured on the sample package. */
export const TEXT_ZIP_RATIO = 0.35;
/** Average issue card PNG: between design-only (≈ 8 KB) and photo-like build shots (≈ 530 KB) on the sample (PACKAGE-FORMAT §5). */
export const CARD_BYTES = 260 * 1024;
/** Average full-screen file (one ≤ 1600 px tile, two 600 px columns). */
export const SCREEN_FILE_BYTES = 700 * 1024;
export const WARN_BYTES = 25 * 1024 * 1024;
export const WARN_TOKENS = 150_000;

export interface EstimateInput {
  /** Characters of all text files. */
  textChars: number;
  /** UTF-8 bytes of all text files. */
  textBytes: number;
  cards: number;
  screenFiles: number;
}

export interface ClaudeEstimate {
  tokens: number;
  bytes: number;
  cards: number;
  screenFiles: number;
  /** Screens that have a full-screen file. */
  screens: number;
  issues: number;
  warnings: string[];
}

export function estimateTokens(e: Pick<EstimateInput, "textChars" | "cards" | "screenFiles">): number {
  return Math.ceil(e.textChars / CHARS_PER_TOKEN) + TOKENS_PER_IMAGE * (e.cards + e.screenFiles);
}

export function estimateBytes(e: Pick<EstimateInput, "textBytes" | "cards" | "screenFiles">): number {
  return Math.round(e.textBytes * TEXT_ZIP_RATIO) + e.cards * CARD_BYTES + e.screenFiles * SCREEN_FILE_BYTES;
}

export function estimateWarnings(tokens: number, bytes: number): string[] {
  const out: string[] = [];
  if (bytes > WARN_BYTES) out.push("Over 25 MB — try Compact, turn off full screens, or narrow the scope.");
  if (tokens > WARN_TOKENS) out.push("Over 150k tokens — Claude may not read it all. Try Compact or a narrower scope.");
  return out;
}

export function estimateClaude(e: EstimateInput & { screens: number; issues: number }): ClaudeEstimate {
  const tokens = estimateTokens(e);
  const bytes = estimateBytes(e);
  return { tokens, bytes, cards: e.cards, screenFiles: e.screenFiles, screens: e.screens, issues: e.issues, warnings: estimateWarnings(tokens, bytes) };
}

/** "≈ 38,000 tokens · 24 issue cards · 0 screens · ≈ 7 MB" */
export function estimateText(e: ClaudeEstimate): string {
  const tokens = e.tokens >= 1000 ? Math.round(e.tokens / 1000) * 1000 : e.tokens;
  const mb = e.bytes / (1024 * 1024);
  const size = mb >= 1 ? `≈ ${mb >= 10 ? Math.round(mb) : mb.toFixed(1)} MB` : `≈ ${Math.max(1, Math.round(e.bytes / 1024))} KB`;
  return `≈ ${tokens.toLocaleString("en-US")} tokens · ${e.cards} issue card${e.cards === 1 ? "" : "s"} · ${e.screens} screen${e.screens === 1 ? "" : "s"} · ${size}`;
}

export const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;
