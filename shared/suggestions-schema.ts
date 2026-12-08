import { z } from "zod";
import { ISSUE_TYPES, LIMITS, SEVERITIES } from "./constants";
import { screenKeySchema } from "./package-schema";

/** Claude suggestions — `snag-suggestions@1` (docs/PACKAGE-FORMAT.md §3). */
export const SUGGESTIONS_FORMAT = "snag-suggestions@1";

const unit = z.number().min(0).max(1);

const common = {
  screenKey: screenKeySchema,
  target: z.enum(["design", "build"]),
  x: unit,
  y: unit,
  elementName: z.string().trim().min(LIMITS.elementName.min).max(LIMITS.elementName.max),
  body: z.string().trim().min(LIMITS.issueBody.min).max(LIMITS.issueBody.max),
  severity: z.enum(SEVERITIES).default("P2"),
  /** B09: which platform(s). Default: the project's only platform, else `both` for design targets. */
  platform: z.enum(["ios", "android", "both"]).optional(),
  /** B10: optional issue type. */
  type: z.enum(ISSUE_TYPES).optional(),
};

export const suggestionSchema = z.discriminatedUnion("shape", [
  z.object({ ...common, shape: z.literal("pin") }).strict(),
  z.object({ ...common, shape: z.literal("box"), w: unit, h: unit }).strict(),
]);

export const suggestionsSchema = z.object({
  format: z.literal(SUGGESTIONS_FORMAT, { error: `format must be "${SUGGESTIONS_FORMAT}"` }),
  project: z.string().min(1),
  suggestions: z
    .array(suggestionSchema)
    .min(1, "No suggestions in the list")
    .max(LIMITS.suggestionsPerPaste, `At most ${LIMITS.suggestionsPerPaste} suggestions per paste`),
});

export type Suggestion = z.infer<typeof suggestionSchema>;
export type SuggestionsPayload = z.infer<typeof suggestionsSchema>;

// ---------- lenient parsing for the paste dialog and the API (per-suggestion errors) ----------

export interface SuggestionRow {
  /** 0-based position in the pasted list. */
  index: number;
  suggestion: Suggestion | null;
  /** Why it can't be used (null when `suggestion` is set). */
  error: string | null;
}

export type ParsedSuggestions = { ok: false; error: string } | { ok: true; project: string; rows: SuggestionRow[] };

/** Every non-empty line starts with an issue number (`#12 …`, `SNAG-12 …`, `12 …`): Jira-key lines. */
const keyLines = (t: string) => t.trim() !== "" && t.split(/\r?\n/).every((l) => l.trim() === "" || /^\s*(#|SNAG-)?\d+\b/i.test(l));

/**
 * Pasted chat answers often come in a ```json fence: take what is inside it. A whole answer (prose + blocks) gives its
 * last JSON block that has a `format`, else its last block of Jira-key lines.
 */
export function stripCodeFence(text: string): string {
  const t = text.trim();
  const m = /^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```$/.exec(t);
  if (m && !m[1]!.includes("```")) return m[1]!.trim();
  if (t.startsWith("{") || keyLines(t)) return t;
  const blocks = [...t.matchAll(/```[a-zA-Z]*[^\S\n]*\n([\s\S]*?)\n?```/g)].map((b) => b[1]!.trim());
  return blocks.filter((b) => b.startsWith("{") && b.includes('"format"')).at(-1) ?? blocks.filter(keyLines).at(-1) ?? t;
}

function issueMessage(err: { issues: readonly { path: PropertyKey[]; message: string }[] }): string {
  const first = err.issues[0];
  if (!first) return "Invalid suggestion.";
  const where = first.path.length ? `${first.path.map(String).join(".")}: ` : "";
  return `${where}${first.message}`;
}

/**
 * Validates the envelope (format, project, 1–200 suggestions) and every suggestion on its own, so one
 * bad entry doesn't hide the good ones (SPEC §9: errors are listed and skipped, never guessed).
 */
export function parseSuggestions(input: unknown): ParsedSuggestions {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { ok: false, error: "Expected a JSON object with format, project and suggestions." };
  const o = input as Record<string, unknown>;
  if (o.format !== SUGGESTIONS_FORMAT) return { ok: false, error: `format must be "${SUGGESTIONS_FORMAT}".` };
  if (typeof o.project !== "string" || o.project === "") return { ok: false, error: "project: add the project's link code (the 12 characters after /p/)." };
  if (!Array.isArray(o.suggestions) || o.suggestions.length === 0) return { ok: false, error: "No suggestions in the list." };
  if (o.suggestions.length > LIMITS.suggestionsPerPaste) return { ok: false, error: `At most ${LIMITS.suggestionsPerPaste} suggestions per paste.` };
  const rows = o.suggestions.map((raw, index): SuggestionRow => {
    const r = suggestionSchema.safeParse(raw);
    return r.success ? { index, suggestion: r.data, error: null } : { index, suggestion: null, error: issueMessage(r.error) };
  });
  return { ok: true, project: o.project, rows };
}

/** Text from the paste box → parsed suggestions. */
export function parseSuggestionsText(text: string): ParsedSuggestions {
  const body = stripCodeFence(text);
  if (body === "") return { ok: false, error: "Paste the JSON first." };
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch (err) {
    return { ok: false, error: `That isn't valid JSON (${err instanceof Error ? err.message : "parse error"}).` };
  }
  return parseSuggestions(json);
}
