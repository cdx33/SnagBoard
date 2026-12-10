import type { IssueType } from "./constants";

/**
 * Issue type detected from the description (SPEC §6.2, B17). Rules are tried in this order; the first that matches
 * wins. Keywords are case-insensitive and match whole words; a draft shows the result as a faint chip the reviewer
 * can change or clear.
 */
export const TYPE_RULES: readonly { type: IssueType; keywords: readonly string[]; patterns?: readonly RegExp[] }[] = [
  { type: "missing", keywords: ["missing", "absent", "not shown"] },
  { type: "colour", keywords: ["colour", "color"], patterns: [/(^|[^\w#])#(?:[0-9a-f]{3}|[0-9a-f]{6})(?![0-9a-z])/i] },
  { type: "font", keywords: ["font", "weight", "typeface"] },
  { type: "spacing", keywords: ["px", "spacing", "padding", "margin", "gap", "align"], patterns: [/\d\s*px\b/i] },
  { type: "copy", keywords: ["text", "copy", "wording", "typo"] },
  { type: "behaviour", keywords: ["tap", "click", "doesn't", "doesn’t", "should open", "behaviour", "behavior"] },
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+");
const COMPILED = TYPE_RULES.map((r) => ({
  type: r.type,
  re: [new RegExp(`(?<![\\p{L}\\p{N}_])(?:${r.keywords.map(escape).join("|")})(?![\\p{L}\\p{N}_])`, "iu"), ...(r.patterns ?? [])],
}));

/** The issue type the description suggests, or null. */
export function detectIssueType(text: string): IssueType | null {
  const t = text.trim();
  if (!t) return null;
  for (const r of COMPILED) if (r.re.some((re) => re.test(t))) return r.type;
  return null;
}
